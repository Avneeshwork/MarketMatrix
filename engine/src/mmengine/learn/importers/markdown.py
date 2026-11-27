"""Markdown (and plain text) to blocks.

Supports # headings, paragraphs, - and 1. lists, > quotes, ``` code (shown as a
formula block), --- dividers, | tables |, ![alt](image) and video links on
their own line. Inline: **bold**, *italic*, `code` and [links](https://…).
"""

from __future__ import annotations

import html
import re

from ..blocks import clean_inline
from . import Imported, PutMedia, callout_or_text, video_block
from .html import default_image_loader

IMG = re.compile(r"^!\[([^\]]*)\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)\s*$")
LINK_LINE = re.compile(r"^<?(https?://\S+?)>?$")


def inline(text: str) -> str:
    out = html.escape(text, quote=False)
    codes: list[str] = []

    def keep(m: re.Match[str]) -> str:
        codes.append(m.group(1))
        return f"\x00{len(codes) - 1}\x00"

    out = re.sub(r"`([^`]+)`", keep, out)
    out = re.sub(r"\[([^\]]+)\]\((https?://[^)\s]+|mailto:[^)\s]+|#learn/[a-z0-9-]+)\)",
                 lambda m: f'<a href="{html.escape(html.unescape(m.group(2)), quote=True)}">{m.group(1)}</a>', out)
    out = re.sub(r"\*\*(.+?)\*\*|__(.+?)__", lambda m: f"<b>{m.group(1) or m.group(2)}</b>", out)
    out = re.sub(r"(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?!\*)|(?<![_\w])_(?!\s)(.+?)(?<!\s)_(?![_\w])",
                 lambda m: f"<i>{m.group(1) or m.group(2)}</i>", out)
    out = re.sub(r"\x00(\d+)\x00", lambda m: f"<code>{codes[int(m.group(1))]}</code>", out)
    return clean_inline(out)


def _table(lines: list[str]) -> dict:
    rows = []
    for line in lines:
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if all(re.match(r"^:?-{2,}:?$", c) for c in cells if c):
            continue
        rows.append([inline(c) for c in cells])
    return {"type": "table", "rows": rows, "header": True}


def import_markdown(text: str, put_media: PutMedia) -> Imported:
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    result = Imported()
    blocks = result.blocks
    para: list[str] = []
    i = 0

    def flush() -> None:
        if para:
            frag = inline(" ".join(s.strip() for s in para))
            if frag:
                blocks.append(callout_or_text(frag))
            para.clear()

    while i < len(lines):
        line = lines[i]
        stripped = line.strip()
        if not stripped:
            flush()
            i += 1
            continue
        if stripped.startswith("```"):
            flush()
            code = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                code.append(lines[i])
                i += 1
            blocks.append({"type": "formula", "text": " ".join(c.strip() for c in code if c.strip())})
            i += 1
            continue
        m = re.match(r"^(#{1,6})\s+(.*?)\s*#*\s*$", stripped)
        if m:
            flush()
            level = len(m.group(1))
            if level == 1 and not result.title and not blocks:
                result.title = m.group(2)
            else:
                blocks.append({"type": "heading", "level": 2 if level <= 2 else 3, "text": m.group(2)})
            i += 1
            continue
        if re.match(r"^(-{3,}|\*{3,}|_{3,})$", stripped):
            flush()
            blocks.append({"type": "divider"})
            i += 1
            continue
        m = IMG.match(stripped)
        if m:
            flush()
            body = default_image_loader(m.group(2))
            src = put_media(body) if body else None
            if src:
                blocks.append({"type": "image", "src": src, "alt": m.group(1), "caption": ""})
            else:
                result.warnings.append(f"The image {m.group(2)[:80]} could not be copied and was left out.")
            i += 1
            continue
        m = LINK_LINE.match(stripped)
        if m and video_block(m.group(1)):
            flush()
            blocks.append(video_block(m.group(1)))
            i += 1
            continue
        if stripped.startswith(">"):
            flush()
            quote = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                quote.append(lines[i].strip()[1:].strip())
                i += 1
            blocks.append({"type": "quote", "html": inline(" ".join(quote))})
            continue
        if stripped.startswith("|") and i + 1 < len(lines) and re.match(r"^\|?\s*:?-{2,}", lines[i + 1].strip()):
            flush()
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                rows.append(lines[i])
                i += 1
            blocks.append(_table(rows))
            continue
        lm = re.match(r"^\s*([-*+•]|\d+[.)])\s+(.*)$", line)
        if lm:
            flush()
            style = "number" if lm.group(1)[0].isdigit() else "bullet"
            items: list[str] = []
            while i < len(lines):
                lm = re.match(r"^\s*([-*+•]|\d+[.)])\s+(.*)$", lines[i])
                if lm:
                    items.append(lm.group(2))
                elif lines[i].strip() and items and lines[i].startswith((" ", "\t")):
                    items[-1] += " " + lines[i].strip()
                else:
                    break
                i += 1
            blocks.append({"type": "list", "style": style, "items": [inline(x) for x in items]})
            continue
        para.append(line)
        i += 1
    flush()
    result.warnings = sorted(set(result.warnings))
    return result
