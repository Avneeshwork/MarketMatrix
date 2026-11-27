"""Learning module: block cleaning, the lesson store and every importer (offline)."""

from __future__ import annotations

import base64
import io
import json
import zipfile

import pytest

from mmengine.learn import blocks as B
from mmengine.learn.importers import import_file
from mmengine.learn.importers.gdocs import doc_id
from mmengine.learn.store import DirBackend, LessonStore, PublicReader

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")


@pytest.fixture
def store(tmp_path, monkeypatch):
    monkeypatch.setenv("MM_LEARN_PREFIX", "insidemarket/learn/")
    return LessonStore(DirBackend(tmp_path))


def fake_media(body: bytes) -> str | None:
    return "media/" + "a" * 40 + ".png" if body else None


# ------------------------------------------------------------ blocks

def test_clean_inline_keeps_allowlist_and_drops_the_rest():
    dirty = '<p>Hi <strong>there</strong> <script>alert(1)</script><a href="javascript:alert(1)">x</a>' \
            '<a href="https://nse.com" onclick="y">nse</a><img src=x onerror=z><em>it</em></p>'
    out = B.clean_inline(dirty)
    assert out == 'Hi <b>there</b> x<a href="https://nse.com">nse</a><i>it</i>'


def test_clean_inline_closes_unbalanced_tags():
    assert B.clean_inline("<b>bold <i>both</b> tail") == "<b>bold <i>both</i></b> tail"


def test_unknown_and_unsafe_blocks_are_dropped():
    raw = [
        {"type": "text", "html": "ok"},
        {"type": "html", "html": "<script>"},
        {"type": "image", "src": "https://evil.example/x.png"},
        {"type": "image", "src": "media/" + "b" * 40 + ".svg"},
        {"type": "video", "provider": "youtube", "video_id": "bad id"},
        {"type": "video", "provider": "youtube", "video_id": "dQw4w9WgXcQ"},
        {"type": "quiz", "question": "q", "options": ["only one"]},
    ]
    kinds = [b["type"] for b in B.clean_blocks(raw)]
    assert kinds == ["text", "video"]


def test_block_order_is_kept_and_ids_are_unique():
    raw = [{"type": "heading", "text": f"H{i}", "id": "aaaaaaaaaaaa"} for i in range(5)]
    out = B.clean_blocks(raw)
    assert [b["text"] for b in out] == ["H0", "H1", "H2", "H3", "H4"]
    assert len({b["id"] for b in out}) == 5


def test_publish_needs_blocks_and_title():
    with pytest.raises(B.InvalidLesson):
        B.clean_lesson({"title": "", "blocks": []})
    with pytest.raises(B.InvalidLesson):
        B.clean_lesson({"title": "T", "status": "published", "blocks": []})


def test_reading_minutes_counts_words_and_video():
    blocks = B.clean_blocks([{"type": "text", "html": "word " * 400}, {"type": "video", "provider": "youtube", "video_id": "dQw4w9WgXcQ"}])
    assert B.reading_minutes(blocks) == 5


# ------------------------------------------------------------ store

def test_save_publish_unpublish_and_index(store, monkeypatch, tmp_path):
    media = store.put_media(PNG)
    assert media["src"].startswith("media/") and media["type"] == "image/png"
    lesson = store.save({"title": "What is a stock?", "status": "published", "topic": "stocks", "cover": media["src"],
                         "blocks": [{"type": "text", "html": "A share."}, {"type": "image", "src": media["src"], "alt": "x"}]})
    assert lesson["slug"] == "what-is-a-stock" and lesson["published_at"]
    monkeypatch.setenv("MM_LEARN_DIR", str(tmp_path))
    reader = PublicReader(store.b, ttl_s=0)
    index = reader.index()
    assert [c["slug"] for c in index["lessons"]] == ["what-is-a-stock"]
    assert "blocks" not in index["lessons"][0]
    assert reader.lesson("what-is-a-stock")["blocks"][1]["type"] == "image"
    assert reader.media(media["src"])[1] == "image/png"

    lesson["status"] = "draft"
    store.save(lesson)
    assert reader.lesson("what-is-a-stock") is None
    assert reader.index()["lessons"] == []


def test_drafts_are_never_public(store):
    store.save({"title": "Secret draft", "blocks": [{"type": "text", "html": "x"}]})
    reader = PublicReader(store.b, ttl_s=0)
    assert reader.index()["lessons"] == []
    assert reader.lesson("secret-draft") is None


def test_slugs_stay_unique_and_rename_moves_the_public_copy(store):
    a = store.save({"title": "Same", "status": "published", "blocks": [{"type": "text", "html": "a"}]})
    b = store.save({"title": "Same", "status": "published", "blocks": [{"type": "text", "html": "b"}]})
    assert (a["slug"], b["slug"]) == ("same", "same-2")
    b["slug"] = "renamed"
    store.save(b)
    reader = PublicReader(store.b, ttl_s=0)
    assert reader.lesson("same-2") is None and reader.lesson("renamed")


def test_missing_media_is_refused(store):
    with pytest.raises(B.InvalidLesson):
        store.save({"title": "T", "blocks": [{"type": "image", "src": "media/" + "c" * 40 + ".png"}]})


def test_media_type_is_sniffed_not_trusted(store):
    with pytest.raises(B.InvalidLesson):
        store.put_media(b"<svg onload=alert(1)>")
    with pytest.raises(B.InvalidLesson):
        store.put_media(b"<html>")


def test_delete_removes_everything(store):
    lesson = store.save({"title": "Gone", "status": "published", "blocks": [{"type": "text", "html": "x"}]})
    assert store.delete(lesson["id"])
    reader = PublicReader(store.b, ttl_s=0)
    assert reader.lesson("gone") is None and store.get(lesson["id"]) is None


def test_store_keys_cannot_escape(tmp_path):
    with pytest.raises(ValueError):
        DirBackend(tmp_path).get("../../etc/passwd")
    assert PublicReader(DirBackend(tmp_path)).lesson("../x") is None


# ------------------------------------------------------------ importers

def test_markdown():
    md = "# Title\n\nIntro **bold** [nse](https://nse.com).\n\n## Part\n\n- a\n- b\n\n1. one\n\n> said\n\n" \
         "| A | B |\n|---|---|\n| 1 | 2 |\n\nhttps://youtu.be/dQw4w9WgXcQ\n\nTip: go slow\n\n---\n"
    r = import_file("a.md", md.encode(), fake_media)
    assert r.title == "Title"
    assert [b["type"] for b in r.blocks] == ["text", "heading", "list", "list", "quote", "table", "video", "callout", "divider"]
    assert r.blocks[0]["html"] == 'Intro <b>bold</b> <a href="https://nse.com">nse</a>.'
    assert r.blocks[7]["html"] == "Go slow"


def test_html_google_docs_style():
    page = ('<html><head><title>Doc</title><style>.c1{font-weight:700}.c2{font-style:italic}</style></head><body>'
            '<p class="c0"><span class="c1">Bold</span> and <span class="c2">italic</span> '
            '<a href="https://www.google.com/url?q=https://www.nseindia.com/&amp;sa=D">NSE</a></p>'
            '<h2>Sub</h2><ul><li>x</li><li>y</li></ul>'
            f'<p><img src="data:image/png;base64,{base64.b64encode(PNG).decode()}" alt="chart"></p>'
            '<table><tr><td>Key point: one cell box</td></tr></table></body></html>')
    r = import_file("doc.html", page.encode(), fake_media)
    assert r.title == "Doc"
    types = [b["type"] for b in r.blocks]
    assert types == ["text", "heading", "list", "image", "callout"]
    assert r.blocks[0]["html"].startswith("<b>Bold</b> and <i>italic</i>")
    assert 'href="https://www.nseindia.com/"' in r.blocks[0]["html"]
    assert r.blocks[3]["alt"] == "chart"


def test_google_docs_zip_download():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("Lesson.html", '<html><body><h1>From zip</h1><p>Hello</p><p><img src="images/image1.png"></p></body></html>')
        z.writestr("images/image1.png", PNG)
    r = import_file("Lesson.zip", buf.getvalue(), fake_media)
    assert r.title == "From zip"
    assert [b["type"] for b in r.blocks] == ["text", "image"]


def test_google_doc_link_parsing():
    assert doc_id("https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_-123/edit?usp=sharing") == "1AbCdEfGhIjKlMnOpQrStUvWxYz_-123"
    with pytest.raises(ValueError):
        doc_id("https://example.com/doc")


def test_docx():
    docx = pytest.importorskip("docx")
    d = docx.Document()
    d.add_heading("Options 101", 0)
    d.add_heading("Calls", 1)
    p = d.add_paragraph("A call gives the ")
    p.add_run("right").bold = True
    p.add_run(" to buy.")
    d.add_paragraph("First", style="List Bullet")
    d.add_paragraph("Second", style="List Bullet")
    d.add_paragraph("Step", style="List Number")
    t = d.add_table(rows=2, cols=2)
    t.cell(0, 0).text, t.cell(0, 1).text, t.cell(1, 0).text, t.cell(1, 1).text = "Strike", "Premium", "25000", "120"
    d.add_picture(io.BytesIO(PNG))
    d.add_paragraph("Warning: options can expire worthless.")
    out = io.BytesIO()
    d.save(out)
    r = import_file("o.docx", out.getvalue(), fake_media)
    assert r.title == "Options 101"
    assert [b["type"] for b in r.blocks] == ["heading", "text", "list", "list", "table", "image", "callout"]
    assert r.blocks[1]["html"] == "A call gives the <b>right</b> to buy."
    assert r.blocks[2]["items"] == ["First", "Second"] and r.blocks[3]["style"] == "number"


def test_pdf():
    pytest.importorskip("pypdf")
    rl = pytest.importorskip("reportlab")  # noqa: F841
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import ListFlowable, ListItem, Paragraph, SimpleDocTemplate

    ss = getSampleStyleSheet()
    out = io.BytesIO()
    SimpleDocTemplate(out, pagesize=A4).build([
        Paragraph("What is a stock?", ss["Title"]),
        Paragraph("A stock is a small piece of a company that you can own.", ss["BodyText"]),
        Paragraph("Why prices move", ss["Heading2"]),
        ListFlowable([ListItem(Paragraph("Earnings", ss["BodyText"])), ListItem(Paragraph("Rates", ss["BodyText"]))], bulletType="bullet"),
        Paragraph("Tip: start small.", ss["BodyText"]),
    ])
    r = import_file("s.pdf", out.getvalue(), fake_media, attach_original=True)
    assert r.title == "What is a stock?"
    assert [b["type"] for b in r.blocks] == ["text", "heading", "list", "callout", "file"]
    assert r.blocks[2]["items"] == ["Earnings", "Rates"]


def test_imported_blocks_survive_cleaning():
    r = import_file("a.md", b"# T\n\nHello <script>x</script> world\n", fake_media)
    cleaned = B.clean_blocks(r.blocks)
    assert "<script>" not in json.dumps(cleaned)


def test_slug_index_is_reserved_for_the_catalogue():
    lesson = B.clean_lesson({"title": "Index", "blocks": [{"type": "text", "html": "x"}]})
    assert lesson["slug"] == "index-lesson"


# ------------------------------------------------------------ write key
_KEYS = ("MM_LEARN_DIR", "MM_LEARN_KEY_ID", "MM_LEARN_APP_KEY", "MM_STORE_KEY_ID", "MM_STORE_APP_KEY", "MM_B2_KEY_ID", "MM_B2_APP_KEY")


def test_write_key_falls_back_to_the_sites_b2_key(monkeypatch):
    from mmengine.learn import store as S
    for k in _KEYS:
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("MM_B2_KEY_ID", "site-id")
    monkeypatch.setenv("MM_B2_APP_KEY", "site-app")
    assert S.write_key() == ("site-id", "site-app")
    seen = []
    monkeypatch.setattr(S, "B2Backend", lambda kid, app: seen.append((kid, app)) or "b2")
    assert S.write_backend() == "b2" and seen == [("site-id", "site-app")]
    monkeypatch.setenv("MM_STORE_KEY_ID", "store-id")
    monkeypatch.setenv("MM_STORE_APP_KEY", "store-app")
    assert S.write_key() == ("store-id", "store-app")
    monkeypatch.setenv("MM_LEARN_KEY_ID", "learn-id")
    monkeypatch.setenv("MM_LEARN_APP_KEY", "learn-app")
    assert S.write_key() == ("learn-id", "learn-app")


def test_write_backend_without_any_key_says_which_to_set(monkeypatch):
    from mmengine.learn import store as S
    for k in _KEYS:
        monkeypatch.delenv(k, raising=False)
    with pytest.raises(RuntimeError, match="MM_B2_KEY_ID"):
        S.write_backend()
