"""Lesson and block schema.

A lesson is metadata plus an ordered list of blocks. The site shows the blocks
in exactly the order they are stored. Every block is checked here before it is
saved, so the site can trust what it reads from the bucket:

- unknown block types and unknown fields are dropped,
- rich text is reduced to a small inline allowlist (bold, italic, underline,
  code, links, line breaks) with ``http(s)`` and ``mailto`` links only,
- images, video files and attachments must point at media we stored ourselves
  (``media/<hash>.<ext>``); video embeds are YouTube or Vimeo ids only.
"""

from __future__ import annotations

import html
import re
import secrets
import unicodedata
from datetime import UTC, datetime
from html.parser import HTMLParser
from typing import Any

TOPICS: dict[str, str] = {
    "basics": "Market basics",
    "stocks": "Stocks and companies",
    "charts": "Reading charts",
    "fundamentals": "Fundamentals",
    "options": "Futures and options",
    "funds": "Mutual funds and ETFs",
    "macro": "Economy and markets",
    "personal": "Personal finance",
}
LEVELS: dict[str, str] = {"beginner": "Beginner", "intermediate": "Intermediate", "advanced": "Advanced"}
STATUSES = ("draft", "published")

BLOCK_TYPES = (
    "heading", "text", "list", "image", "video", "callout", "quote",
    "table", "formula", "file", "divider", "quiz",
)
CALLOUT_TONES = ("tip", "note", "warning", "key")

MEDIA_RE = re.compile(r"^media/[0-9a-f]{20,64}\.(png|jpg|gif|webp|mp4|webm|pdf)$")
YOUTUBE_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
VIMEO_RE = re.compile(r"^[0-9]{6,12}$")
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
ID_RE = re.compile(r"^[a-z0-9]{12}$")

MAX_TEXT = 20_000
MAX_BLOCKS = 400
WORDS_PER_MINUTE = 200


class InvalidLesson(ValueError):
    """The lesson cannot be saved as it is."""


def now_iso() -> str:
    return datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def new_id() -> str:
    alphabet = "abcdefghijklmnopqrstuvwxyz0123456789"
    return "".join(secrets.choice(alphabet) for _ in range(12))


def slugify(title: str) -> str:
    text = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode()
    text = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return text[:80].strip("-") or "lesson"


# ---------------------------------------------------------------- rich text

_INLINE = {"b", "strong", "i", "em", "u", "code", "a", "br", "sub", "sup"}
_RENAME = {"strong": "b", "em": "i"}
_SKIP_CONTENT = {"script", "style", "head", "title", "noscript", "template", "iframe", "object"}


def safe_href(href: str) -> str | None:
    href = (href or "").strip()
    if re.match(r"^(https?://|mailto:)", href, re.I) and not re.search(r"[\s\"'<>]", href):
        return href
    if re.match(r"^#learn/[a-z0-9-]+$", href):  # link to another lesson
        return href
    return None


class _Sanitiser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.out: list[str] = []
        self.open: list[str] = []
        self.skip = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in _SKIP_CONTENT:
            self.skip += 1
            return
        if self.skip:
            return
        if tag in ("p", "div") and self.out:
            self._br()
            return
        if tag not in _INLINE:
            return
        tag = _RENAME.get(tag, tag)
        if tag == "br":
            self._br()
            return
        if tag == "a":
            href = safe_href(dict(attrs).get("href") or "")
            if not href:
                self.open.append("")  # keep the text, drop the link
                return
            self.out.append(f'<a href="{html.escape(href, quote=True)}">')
        else:
            self.out.append(f"<{tag}>")
        self.open.append(tag)

    def handle_endtag(self, tag: str) -> None:
        if tag in _SKIP_CONTENT:
            self.skip = max(0, self.skip - 1)
            return
        if self.skip or tag not in _INLINE or tag == "br":
            return
        tag = _RENAME.get(tag, tag)
        # close back to the matching tag so output is always well nested
        if tag in self.open or (tag == "a" and "" in self.open):
            while self.open:
                top = self.open.pop()
                if top:
                    self.out.append(f"</{top}>")
                if top == tag or (tag == "a" and top == ""):
                    break

    def handle_data(self, data: str) -> None:
        if not self.skip:
            self.out.append(html.escape(data, quote=False))

    def _br(self) -> None:
        if self.out and self.out[-1] != "<br>":
            self.out.append("<br>")

    def result(self) -> str:
        while self.open:
            top = self.open.pop()
            if top:
                self.out.append(f"</{top}>")
        text = "".join(self.out)
        text = re.sub(r"^(<br>)+|(<br>)+$", "", text)
        return re.sub(r"(<br>){3,}", "<br><br>", text)


def clean_inline(value: Any) -> str:
    """Reduce any HTML to the inline allowlist. Plain text passes through escaped."""
    if not isinstance(value, str):
        return ""
    parser = _Sanitiser()
    parser.feed(value[:MAX_TEXT])
    parser.close()
    return parser.result().strip()


def plain(value: Any, limit: int = 500) -> str:
    if not isinstance(value, str):
        return ""
    return re.sub(r"\s+", " ", value).strip()[:limit]


def text_of(fragment: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", " ", fragment or ""))


# ---------------------------------------------------------------- blocks

def _media(value: Any) -> str | None:
    return value if isinstance(value, str) and MEDIA_RE.match(value) else None


def clean_block(raw: Any) -> dict[str, Any] | None:
    """One block in, one safe block out (or None to drop it)."""
    if not isinstance(raw, dict) or raw.get("type") not in BLOCK_TYPES:
        return None
    kind = raw["type"]
    bid = raw.get("id") if isinstance(raw.get("id"), str) and ID_RE.match(raw["id"]) else new_id()
    out: dict[str, Any] = {"id": bid, "type": kind}

    if kind == "heading":
        out["level"] = 3 if raw.get("level") == 3 else 2
        out["text"] = plain(raw.get("text"), 200)
        return out if out["text"] else None
    if kind == "text":
        out["html"] = clean_inline(raw.get("html"))
        return out if out["html"] else None
    if kind == "list":
        out["style"] = "number" if raw.get("style") == "number" else "bullet"
        items = raw.get("items") if isinstance(raw.get("items"), list) else []
        out["items"] = [x for x in (clean_inline(i) for i in items[:100]) if x]
        return out if out["items"] else None
    if kind == "image":
        src = _media(raw.get("src"))
        if not src:
            return None
        out.update(src=src, alt=plain(raw.get("alt"), 300), caption=clean_inline(raw.get("caption")))
        out["wide"] = bool(raw.get("wide"))
        return out
    if kind == "video":
        provider = raw.get("provider")
        vid = raw.get("video_id") if isinstance(raw.get("video_id"), str) else ""
        if provider == "youtube" and YOUTUBE_RE.match(vid):
            out.update(provider="youtube", video_id=vid)
        elif provider == "vimeo" and VIMEO_RE.match(vid):
            out.update(provider="vimeo", video_id=vid)
        elif provider == "file" and _media(raw.get("src")) and raw["src"].endswith((".mp4", ".webm")):
            out.update(provider="file", src=raw["src"])
        else:
            return None
        out["caption"] = clean_inline(raw.get("caption"))
        out["title"] = plain(raw.get("title"), 200)
        return out
    if kind == "callout":
        out["tone"] = raw.get("tone") if raw.get("tone") in CALLOUT_TONES else "note"
        out["title"] = plain(raw.get("title"), 120)
        out["html"] = clean_inline(raw.get("html"))
        return out if out["html"] else None
    if kind == "quote":
        out["html"] = clean_inline(raw.get("html"))
        out["cite"] = plain(raw.get("cite"), 200)
        return out if out["html"] else None
    if kind == "table":
        rows = raw.get("rows") if isinstance(raw.get("rows"), list) else []
        clean_rows = []
        for row in rows[:60]:
            if isinstance(row, list):
                clean_rows.append([clean_inline(c) if isinstance(c, str) else "" for c in row[:12]])
        width = max((len(r) for r in clean_rows), default=0)
        clean_rows = [r + [""] * (width - len(r)) for r in clean_rows if any(r)]
        if not clean_rows:
            return None
        out.update(rows=clean_rows, header=bool(raw.get("header", True)), caption=clean_inline(raw.get("caption")))
        return out
    if kind == "formula":
        out["text"] = plain(raw.get("text"), 500)
        out["caption"] = clean_inline(raw.get("caption"))
        return out if out["text"] else None
    if kind == "file":
        src = _media(raw.get("src"))
        if not src:
            return None
        out.update(src=src, name=plain(raw.get("name"), 160) or "Download", size=int(raw.get("size") or 0))
        return out
    if kind == "divider":
        return out
    if kind == "quiz":
        options = [plain(o, 300) for o in (raw.get("options") or [])[:6] if isinstance(o, str) and o.strip()]
        try:
            answer = int(raw.get("answer", 0))
        except (TypeError, ValueError):
            answer = 0
        question = plain(raw.get("question"), 500)
        if not question or len(options) < 2:
            return None
        out.update(question=question, options=options, answer=min(max(answer, 0), len(options) - 1),
                   explain=clean_inline(raw.get("explain")))
        return out
    return None


def clean_blocks(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, list):
        return []
    blocks = [b for b in (clean_block(x) for x in raw[:MAX_BLOCKS]) if b]
    seen: set[str] = set()
    for b in blocks:  # ids must be unique for drag and drop
        if b["id"] in seen:
            b["id"] = new_id()
        seen.add(b["id"])
    return blocks


def reading_minutes(blocks: list[dict[str, Any]]) -> int:
    words = 0
    extra = 0.0
    for b in blocks:
        for key in ("text", "html", "caption", "question", "explain"):
            if isinstance(b.get(key), str):
                words += len(text_of(b[key]).split())
        for item in b.get("items", []) or []:
            words += len(text_of(item).split())
        for row in b.get("rows", []) or []:
            words += sum(len(text_of(c).split()) for c in row)
        if b["type"] == "image":
            extra += 0.2
        if b["type"] == "video":
            extra += 3
    return max(1, round(words / WORDS_PER_MINUTE + extra))


def clean_lesson(raw: Any, *, existing: dict[str, Any] | None = None) -> dict[str, Any]:
    """Validate a lesson from the admin panel. Raises InvalidLesson on a hard error."""
    if not isinstance(raw, dict):
        raise InvalidLesson("A lesson must be an object.")
    title = plain(raw.get("title"), 160)
    if not title:
        raise InvalidLesson("Give the lesson a title.")
    slug = plain(raw.get("slug"), 80).lower() or slugify(title)
    if not SLUG_RE.match(slug):
        slug = slugify(slug)
    if slug == "index":  # /v1/learn/index.json is the catalogue
        slug = "index-lesson"
    blocks = clean_blocks(raw.get("blocks"))
    status = raw.get("status") if raw.get("status") in STATUSES else "draft"
    if status == "published" and not blocks:
        raise InvalidLesson("Add at least one block before publishing.")
    cover = _media(raw.get("cover"))
    tags = []
    for t in raw.get("tags") or []:
        t = slugify(t) if isinstance(t, str) else ""
        if t and t not in tags:
            tags.append(t)
    try:
        order = int(raw.get("order") or 0)
    except (TypeError, ValueError):
        order = 0
    stamp = now_iso()
    lesson = {
        "id": existing["id"] if existing else (raw.get("id") if isinstance(raw.get("id"), str) and ID_RE.match(raw["id"]) else new_id()),
        "slug": slug,
        "title": title,
        "summary": plain(raw.get("summary"), 400),
        "topic": raw.get("topic") if raw.get("topic") in TOPICS else "basics",
        "level": raw.get("level") if raw.get("level") in LEVELS else "beginner",
        "tags": tags[:12],
        "cover": cover,
        "featured": bool(raw.get("featured")),
        "start_here": bool(raw.get("start_here")),
        "order": order,
        "status": status,
        "author": plain(raw.get("author"), 80) or "InsideMarket",
        "blocks": blocks,
        "minutes": reading_minutes(blocks),
        "created_at": (existing or {}).get("created_at") or stamp,
        "updated_at": stamp,
        "published_at": (existing or {}).get("published_at"),
        "source": plain(raw.get("source"), 200) or (existing or {}).get("source"),
    }
    if status == "published" and not lesson["published_at"]:
        lesson["published_at"] = stamp
    return lesson


def card(lesson: dict[str, Any]) -> dict[str, Any]:
    """The catalogue entry for a published lesson (no blocks)."""
    return {k: lesson.get(k) for k in (
        "id", "slug", "title", "summary", "topic", "level", "tags", "cover", "featured",
        "start_here", "order", "minutes", "author", "published_at", "updated_at",
    )}


def media_in(lesson: dict[str, Any]) -> set[str]:
    keys = {lesson["cover"]} if lesson.get("cover") else set()
    for b in lesson.get("blocks", []):
        if isinstance(b.get("src"), str):
            keys.add(b["src"])
    return keys
