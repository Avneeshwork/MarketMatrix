"""HTML (pasted, saved web page, or a Google Docs export) to blocks."""

from __future__ import annotations

import base64
import html as htmllib
import re
import urllib.parse
from collections.abc import Callable
from html.parser import HTMLParser
from typing import Any

from ..blocks import clean_inline
from . import Imported, ImportFailed, PutMedia, callout_or_text, fetch, video_block

LoadImage = Callable[[str], "bytes | None"]


def _css_classes(css: str) -> dict[str, set[str]]:
    """Google Docs puts bold/italic in classes: ``.c3{font-weight:700}``."""
    out: dict[str, set[str]] = {}
    for sel, body in re.findall(r"\.([A-Za-z0-9_-]+)\s*\{([^}]*)\}", css):
        marks = _style_marks(body)
        if marks:
            out[sel] = marks
    return out


def _style_marks(style: str) -> set[str]:
    style = (style or "").lower().replace(" ", "")
    marks = set()
    if re.search(r"font-weight:(bold|[6-9]00)", style):
        marks.add("b")
    if "font-style:italic" in style:
        marks.add("i")
    if "monospace" in style or "couriernew" in style or "consolas" in style:
        marks.add("code")
    return marks


def unwrap_google_link(href: str) -> str:
    parts = urllib.parse.urlsplit(href)
    if parts.netloc.endswith("google.com") and parts.path == "/url":
        q = urllib.parse.parse_qs(parts.query).get("q")
        if q:
            return q[0]
    return href


def default_image_loader(src: str) -> bytes | None:
    if src.startswith("data:"):
        m = re.match(r"data:image/[a-z+.-]+;base64,(.*)$", src, re.S)
        return base64.b64decode(m.group(1)) if m else None
    if src.startswith("https://"):
        try:
            return fetch(src)
        except (ImportFailed, OSError):
            return None
    return None


class _Walker(HTMLParser):
    BLOCK_TAGS = {"p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "pre", "td", "th", "figcaption", "caption"}

    def __init__(self, put_media: PutMedia, load_image: LoadImage, classes: dict[str, set[str]]) -> None:
        super().__init__(convert_charrefs=True)
        self.put_media, self.load_image, self.classes = put_media, load_image, classes
        self.title = ""
        self.doc_title = ""
        self.blocks: list[dict[str, Any]] = []
        self.warnings: list[str] = []
        self.buf: list[str] = []
        self.mark_stack: list[list[str]] = []
        self.ctx: list[str] = []  # enclosing block tags
        self.lists: list[dict[str, Any]] = []
        self.table: list[list[str]] | None = None
        self.row: list[str] | None = None
        self.skip = 0
        self.in_title = False
        self.pending_images: list[dict[str, Any]] = []
        self.links_in_para: list[str] = []

    # helpers --------------------------------------------------------
    def _flush(self) -> str:
        frag = clean_inline("".join(self.buf))
        self.buf = []
        return frag

    def _emit_para(self, tag: str) -> None:
        frag = self._flush()
        links, self.links_in_para = self.links_in_para, []
        text = re.sub(r"<[^>]+>", "", frag).strip()
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6") and text:
            plain = htmllib.unescape(text)
            if tag == "h1" and not self.title and not self.blocks:
                self.title = plain
            else:
                self.blocks.append({"type": "heading", "level": 2 if tag in ("h1", "h2") else 3, "text": plain})
        elif tag == "blockquote" and text:
            self.blocks.append({"type": "quote", "html": frag})
        elif tag == "pre" and text:
            self.blocks.append({"type": "formula", "text": htmllib.unescape(text)})
        elif text:
            # a paragraph that is only a video link becomes a video block
            only = len(links) == 1 and htmllib.unescape(text).strip() in (links[0], links[0].rstrip("/"))
            video = video_block(links[0]) if links and (only or len(text) < 120) else None
            if video and only:
                self.blocks.append(video)
            else:
                self.blocks.append(callout_or_text(frag))
                if video:
                    self.blocks.append(video)
        self.blocks.extend(self.pending_images)
        self.pending_images = []

    def _image(self, attrs: dict[str, str | None]) -> None:
        src = attrs.get("src") or ""
        body = self.load_image(src) if src else None
        stored = self.put_media(body) if body else None
        if not stored:
            self.warnings.append("An image could not be copied and was left out.")
            return
        block = {"type": "image", "src": stored, "alt": attrs.get("alt") or attrs.get("title") or "", "caption": ""}
        if self.ctx or self.lists or self.table is not None:
            self.pending_images.append(block)
        else:
            self.blocks.append(block)

    # parser hooks ---------------------------------------------------
    def handle_starttag(self, tag: str, attrs_list: list[tuple[str, str | None]]) -> None:
        attrs = dict(attrs_list)
        if self.ctx and self.ctx[-1] == "#" and (tag in self.BLOCK_TAGS or tag in ("ul", "ol", "table", "hr", "img", "iframe")):
            self.ctx.pop()
            self._emit_para("p")
        if tag == "title":
            self.in_title = True
            return
        if tag in ("script", "style", "head", "noscript", "template", "svg"):
            self.skip += 1
            return
        if self.skip:
            return
        if tag in ("ul", "ol"):
            if self.lists and self.buf:
                self.lists[-1]["items"].append(self._flush())
            self.lists.append({"type": "list", "style": "number" if tag == "ol" else "bullet", "items": []})
            return
        if tag == "table":
            self.table = []
            return
        if tag == "tr" and self.table is not None:
            self.row = []
            return
        if tag == "hr":
            self.blocks.append({"type": "divider"})
            return
        if tag == "img":
            self._image(attrs)
            return
        if tag == "iframe":
            video = video_block(attrs.get("src") or "")
            if video:
                self.blocks.append(video)
            return
        if tag in self.BLOCK_TAGS:
            if tag in ("p", "div") and self.lists:
                return  # paragraphs inside list items stay in the item
            if tag in ("p", "div") and self.ctx and self.ctx[-1] in ("blockquote", "td", "th", "li"):
                if self.buf:
                    self.buf.append("<br>")
                return
            self.ctx.append(tag)
            return
        if tag == "br":
            self.buf.append("<br>")
            return
        marks: list[str] = []
        if tag in ("b", "strong", "i", "em", "u", "code", "sub", "sup"):
            marks.append(tag)
        if tag == "a":
            href = unwrap_google_link(attrs.get("href") or "")
            if href:
                self.links_in_para.append(href)
                self.buf.append(f'<a href="{htmllib.escape(href, quote=True)}">')
                marks.append("a")
        for cls in (attrs.get("class") or "").split():
            for m in self.classes.get(cls, ()):
                if m not in marks:
                    marks.append(m)
        for m in _style_marks(attrs.get("style") or ""):
            if m not in marks:
                marks.append(m)
        for m in marks:
            if m != "a":
                self.buf.append(f"<{m}>")
        self.mark_stack.append(marks if tag not in ("span",) or marks else [])
        if tag not in ("b", "strong", "i", "em", "u", "code", "sub", "sup", "a", "span", "font"):
            self.mark_stack.pop()  # tags we don't track (e.g. <label>)

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self.in_title = False
            return
        if tag in ("script", "style", "head", "noscript", "template", "svg"):
            self.skip = max(0, self.skip - 1)
            return
        if self.skip:
            return
        if tag in ("ul", "ol") and self.lists:
            if self.buf:
                item = self._flush()
                if item:
                    self.lists[-1]["items"].append(item)
            done = self.lists.pop()
            if self.lists:
                self.lists[-1]["items"].extend(done["items"])  # flatten nested lists
            elif done["items"]:
                self.blocks.append(done)
                self.blocks.extend(self.pending_images)
                self.pending_images = []
            return
        if tag == "li" and self.lists:
            item = self._flush()
            if item:
                self.lists[-1]["items"].append(item)
            if self.ctx and self.ctx[-1] == "li":
                self.ctx.pop()
            return
        if tag in ("td", "th") and self.row is not None:
            self.row.append(self._flush())
            if self.ctx and self.ctx[-1] in ("td", "th"):
                self.ctx.pop()
            return
        if tag == "tr" and self.table is not None and self.row is not None:
            self.table.append(self.row)
            self.row = None
            return
        if tag == "table" and self.table is not None:
            rows = [r for r in self.table if any(re.sub(r"<[^>]+>", "", c).strip() for c in r)]
            if len(rows) == 1 and len(rows[0]) == 1:
                self.blocks.append(callout_or_text(rows[0][0]))  # one-cell tables are boxes in Docs
            elif rows:
                self.blocks.append({"type": "table", "rows": rows, "header": True})
            self.table = None
            self.blocks.extend(self.pending_images)
            self.pending_images = []
            return
        if tag in self.BLOCK_TAGS:
            if tag in ("p", "div") and (self.lists or (self.ctx and self.ctx[-1] in ("blockquote", "td", "th", "li"))):
                return
            if self.ctx and self.ctx[-1] == tag:
                self.ctx.pop()
                if self.table is None and not self.lists:
                    self._emit_para(tag)
            return
        if tag in ("b", "strong", "i", "em", "u", "code", "sub", "sup", "a", "span", "font") and self.mark_stack:
            marks = self.mark_stack.pop()
            for m in reversed(marks):
                self.buf.append("</a>" if m == "a" else f"</{m}>")

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.doc_title += data
            return
        if self.skip:
            return
        if not self.ctx and not self.lists and self.table is None and data.strip():
            self.ctx.append("#")  # bare text at the top level
        self.buf.append(htmllib.escape(data, quote=False))

    def close(self) -> None:
        super().close()
        if self.buf:
            tag = self.ctx[-1] if self.ctx else "p"
            self._emit_para("p" if tag == "#" else tag)
        self.blocks.extend(self.pending_images)


def import_html(text: str, put_media: PutMedia, load_image: LoadImage | None = None) -> Imported:
    styles = " ".join(re.findall(r"<style[^>]*>(.*?)</style>", text, re.S | re.I))
    walker = _Walker(put_media, load_image or default_image_loader, _css_classes(styles))
    walker.feed(text)
    walker.close()
    title = walker.title or re.sub(r"\s+", " ", walker.doc_title).strip()
    # Google Docs: the first paragraph styled as "Title" comes through as a big paragraph
    blocks = walker.blocks
    if not title and blocks and blocks[0]["type"] == "heading":
        title = blocks.pop(0)["text"]
    return Imported(title=title, blocks=blocks, warnings=sorted(set(walker.warnings)))
