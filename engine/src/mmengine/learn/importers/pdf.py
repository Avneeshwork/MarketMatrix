"""PDF to blocks with pypdf.

PDFs have no real structure, so this works from the layout: text in a larger
font than the body becomes a heading, lines starting with a bullet or "1." are
lists, gaps between lines split paragraphs, and pictures are kept. Scanned
PDFs (pictures of text) have no text to read, and the importer says so. The
admin can also attach the original PDF as a download at the end.
"""

from __future__ import annotations

import html
import io
import math
import re
import statistics
from dataclasses import dataclass, field
from typing import Any

from . import Imported, ImportFailed, PutMedia, callout_or_text

BULLET = re.compile(r"^\s*([•●▪◦‣∙·\-–*]|\(?\d{1,2}[.)]|\(?[a-z][.)])\s+")
MAX_PAGES = 200
BULLET_GLYPHS = {"•", "●", "▪", "◦", "‣", "∙", "·", "■", "□", "➢", "►", "\uf0b7", "\uf0a7", "o"}
CONTROL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")


@dataclass
class _Line:
    y: float
    size: float
    page: int
    parts: list[tuple[float, str, bool]] = field(default_factory=list)  # (x, text, bold)

    @property
    def text(self) -> str:
        return re.sub(r"\s+", " ", "".join(p[1] for p in sorted(self.parts, key=lambda p: p[0]))).strip()

    @property
    def x(self) -> float:
        return min((p[0] for p in self.parts), default=0.0)

    @property
    def text_x(self) -> float:
        """Where the words start, after any bullet glyph."""
        return min((p[0] for p in self.parts if p[1].strip() not in ("•", "")), default=self.x)

    @property
    def html(self) -> str:
        out = []
        for _, text, bold in sorted(self.parts, key=lambda p: p[0]):
            esc = html.escape(text, quote=False)
            out.append(f"<b>{esc}</b>" if bold and esc.strip() else esc)
        return re.sub(r"\s+", " ", "".join(out)).replace("</b> <b>", " ").replace("</b><b>", "").strip()


def _lines(reader: Any) -> tuple[list[_Line], list[tuple[int, bytes]]]:
    lines: list[_Line] = []
    images: list[tuple[int, bytes]] = []
    for pno, page in enumerate(reader.pages[:MAX_PAGES]):
        page_lines: dict[int, _Line] = {}  # insertion-numbered

        def visit(text: str, cm: list[float], tm: list[float], font: Any, size: float, pno: int = pno,
                  page_lines: dict[int, _Line] = page_lines) -> None:
            if not text or not text.strip("\n"):
                return
            scale = math.hypot(tm[0], tm[1]) * math.hypot(cm[0], cm[1]) or 1
            eff = round(float(size) * scale, 1)
            y = tm[5] * cm[3] + tm[4] * cm[1] + cm[5]
            x = tm[4] * cm[0] + tm[5] * cm[2] + cm[4]
            base = ""
            try:
                base = str(font.get("/BaseFont", "")) if font else ""
            except Exception:  # noqa: BLE001
                base = ""
            bold = bool(re.search(r"bold|black|heavy|semibold", base, re.I))
            for i, chunk in enumerate(text.split("\n")):
                raw = chunk.strip()
                is_glyph = raw in BULLET_GLYPHS or (len(raw) == 1 and not raw.isalnum() and raw not in ".,;:!?)(\"'")
                chunk = CONTROL.sub("", chunk)
                if not chunk and not is_glyph:
                    continue
                if is_glyph:
                    chunk = "• "
                ly = y - i * eff * 1.2
                line = next((ln for ln in page_lines.values() if abs(ln.y - ly) <= max(2.0, eff * 0.4)), None)
                if line is None:
                    line = page_lines[len(page_lines)] = _Line(y=ly, size=eff, page=pno)
                if not is_glyph:
                    line.size = max(line.size, eff) if line.text.strip("• ") else eff
                line.parts.append((x, chunk, bold))

        try:
            page.extract_text(visitor_text=visit)
        except Exception:  # noqa: BLE001 (one bad page shouldn't stop the import)
            continue
        lines.extend(sorted(page_lines.values(), key=lambda ln: -ln.y))
        try:
            for img in page.images:
                data = img.data
                if len(data) > 4096:  # skip tiny logos and rules
                    images.append((len(lines), data))
        except Exception:  # noqa: BLE001
            pass
    return [ln for ln in lines if ln.text], images


def _to_png(data: bytes) -> bytes:
    if data.startswith((b"\x89PNG", b"\xff\xd8\xff")):
        return data
    try:
        from PIL import Image

        out = io.BytesIO()
        Image.open(io.BytesIO(data)).convert("RGB").save(out, "PNG")
        return out.getvalue()
    except Exception:  # noqa: BLE001
        return b""


def import_pdf(body: bytes, put_media: PutMedia) -> Imported:
    try:
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(body))
        if reader.is_encrypted:
            reader.decrypt("")
    except Exception as exc:  # noqa: BLE001
        raise ImportFailed("That PDF can't be opened. If it has a password, remove it first.") from exc
    result = Imported()
    meta_title = ""
    try:
        meta_title = (reader.metadata.title or "") if reader.metadata else ""
    except Exception:  # noqa: BLE001
        pass
    lines, images = _lines(reader)
    if not lines:
        result.warnings.append("This PDF has no readable text (it may be scanned). Its pictures were imported.")
    # drop page numbers and lines repeated on most pages (running headers/footers)
    pages = max((ln.page for ln in lines), default=0) + 1
    counts: dict[str, int] = {}
    for ln in lines:
        counts[ln.text] = counts.get(ln.text, 0) + 1
    lines = [ln for ln in lines if not re.fullmatch(r"(page\s*)?\d{1,4}(\s*(of|/)\s*\d{1,4})?", ln.text, re.I)
             and not (pages >= 3 and counts[ln.text] >= max(3, pages * 0.6) and len(ln.text) < 80)]
    body_size = statistics.median([ln.size for ln in lines]) if lines else 10
    blocks = result.blocks
    para: list[_Line] = []
    items: list[str] = []
    list_style = "bullet"
    img_at = sorted(images)
    img_i = 0

    def flush_para() -> None:
        if not para:
            return
        text = ""
        for ln in para:
            piece = ln.html
            if text.endswith("-") and piece[:1].islower():
                text = text[:-1] + piece
            else:
                text = (text + " " + piece).strip()
        blocks.append(callout_or_text(text))
        para.clear()

    def flush_list() -> None:
        nonlocal items
        if items:
            blocks.append({"type": "list", "style": list_style, "items": items})
        items = []

    def place_images(upto: int) -> None:
        nonlocal img_i
        while img_i < len(img_at) and img_at[img_i][0] <= upto:
            png = _to_png(img_at[img_i][1])
            src = put_media(png) if png else None
            if src:
                flush_para()
                flush_list()
                blocks.append({"type": "image", "src": src, "alt": "", "caption": ""})
            img_i += 1

    prev: _Line | None = None
    item_x = 0.0
    for idx, ln in enumerate(lines):
        place_images(idx)
        text = ln.text
        is_heading = ln.size >= body_size * 1.18 and len(text) < 120 and not text.endswith((".", ","))
        gap = (prev.y - ln.y) if prev and prev.page == ln.page else None
        new_para = prev is None or prev.page != ln.page or (gap is not None and gap > max(ln.size, prev.size) * 1.65)
        m = BULLET.match(text)
        if is_heading:
            flush_para()
            flush_list()
            if prev is not None and blocks and blocks[-1]["type"] == "heading" and gap is not None and gap < ln.size * 1.6:
                blocks[-1]["text"] += " " + text  # a heading wrapped over two lines
            elif not result.title and not blocks and ln.size >= body_size * 1.4:
                result.title = text
            else:
                level = 2 if ln.size >= body_size * 1.4 else 3
                blocks.append({"type": "heading", "level": level, "text": text})
        elif m:
            flush_para()
            style = "number" if re.match(r"\(?\d", m.group(1)) else "bullet"
            if items and style != list_style:
                flush_list()
            list_style = style
            item_x = ln.text_x if ln.text.startswith("•") else ln.x + 6
            items.append(BULLET.sub("", ln.html, count=1) if not ln.html.startswith("<b>") else BULLET.sub("", text, count=1))
        elif items and not new_para and ln.x >= item_x - 2:
            items[-1] += " " + ln.html  # wrapped bullet
        else:
            flush_list()
            if new_para:
                flush_para()
            para.append(ln)
        prev = ln
    flush_para()
    flush_list()
    place_images(10**9)
    if not result.title:
        result.title = meta_title.strip()
    return result
