"""Word (.docx) to blocks, with the standard library only.

Reads headings (Title, Heading 1–6), paragraphs with bold/italic/underline,
links, bullet and numbered lists, tables and pictures.
"""

from __future__ import annotations

import html
import re
import io
import posixpath
import zipfile
from typing import Any
from xml.etree import ElementTree as ET

from ..blocks import clean_inline
from . import Imported, ImportFailed, PutMedia, callout_or_text, video_block

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
V = "{urn:schemas-microsoft-com:vml}"
REL = "{http://schemas.openxmlformats.org/package/2006/relationships}"


def _on(el: ET.Element | None) -> bool:
    if el is None:
        return False
    return el.get(f"{W}val", "true") not in ("0", "false", "none")


class _Doc:
    def __init__(self, archive: zipfile.ZipFile, put_media: PutMedia) -> None:
        self.z = archive
        self.put_media = put_media
        self.rels: dict[str, tuple[str, str]] = {}
        try:
            root = ET.fromstring(archive.read("word/_rels/document.xml.rels"))
            for rel in root.iter(f"{REL}Relationship"):
                self.rels[rel.get("Id", "")] = (rel.get("Target", ""), rel.get("TargetMode", ""))
        except KeyError:
            pass
        self.styles: dict[str, str] = {}
        try:
            sroot = ET.fromstring(archive.read("word/styles.xml"))
            for st in sroot.iter(f"{W}style"):
                name = st.find(f"{W}name")
                self.styles[st.get(f"{W}styleId", "")] = (name.get(f"{W}val", "") if name is not None else "").lower()
        except KeyError:
            pass
        self.numbered: set[str] = set()
        try:
            nroot = ET.fromstring(archive.read("word/numbering.xml"))
            abstract_fmt: dict[str, str] = {}
            for ab in nroot.iter(f"{W}abstractNum"):
                lvl = ab.find(f"{W}lvl")
                fmt = lvl.find(f"{W}numFmt") if lvl is not None else None
                abstract_fmt[ab.get(f"{W}abstractNumId", "")] = fmt.get(f"{W}val", "") if fmt is not None else ""
            for num in nroot.iter(f"{W}num"):
                ref = num.find(f"{W}abstractNumId")
                if ref is not None and abstract_fmt.get(ref.get(f"{W}val", "")) not in ("bullet", "", "none"):
                    self.numbered.add(num.get(f"{W}numId", ""))
        except KeyError:
            pass
        self.warnings: list[str] = []

    def image(self, rid: str) -> str | None:
        target, mode = self.rels.get(rid, ("", ""))
        if not target or mode == "External":
            return None
        path = posixpath.normpath(posixpath.join("word", target)) if not target.startswith("/") else target.lstrip("/")
        try:
            body = self.z.read(path)
        except KeyError:
            return None
        src = self.put_media(body)
        if not src:
            self.warnings.append("A picture in an unsupported format (for example EMF) was left out.")
        return src

    def runs(self, p: ET.Element, images: list[str], links: list[str]) -> str:
        out: list[str] = []

        def run(r: ET.Element) -> None:
            rpr = r.find(f"{W}rPr")
            marks = []
            if rpr is not None:
                if _on(rpr.find(f"{W}b")):
                    marks.append("b")
                if _on(rpr.find(f"{W}i")):
                    marks.append("i")
                u = rpr.find(f"{W}u")
                if u is not None and u.get(f"{W}val", "single") != "none":
                    marks.append("u")
                va = rpr.find(f"{W}vertAlign")
                if va is not None and va.get(f"{W}val") in ("superscript", "subscript"):
                    marks.append("sup" if va.get(f"{W}val") == "superscript" else "sub")
            text = []
            for child in r:
                if child.tag == f"{W}t":
                    text.append(html.escape(child.text or "", quote=False))
                elif child.tag == f"{W}tab":
                    text.append(" ")
                elif child.tag in (f"{W}br", f"{W}cr"):
                    text.append("<br>")
                elif child.tag in (f"{W}drawing", f"{W}pict"):
                    for blip in child.iter(f"{A}blip"):
                        src = self.image(blip.get(f"{R}embed", ""))
                        if src:
                            images.append(src)
                    for im in child.iter(f"{V}imagedata"):
                        src = self.image(im.get(f"{R}id", ""))
                        if src:
                            images.append(src)
            body = "".join(text)
            if body:
                out.append("".join(f"<{m}>" for m in marks) + body + "".join(f"</{m}>" for m in reversed(marks)))

        for child in p:
            if child.tag == f"{W}r":
                run(child)
            elif child.tag == f"{W}hyperlink":
                target, _ = self.rels.get(child.get(f"{R}id", ""), ("", ""))
                inner_start = len(out)
                for r in child.iter(f"{W}r"):
                    run(r)
                if target:
                    links.append(target)
                    inner = "".join(out[inner_start:])
                    del out[inner_start:]
                    out.append(f'<a href="{html.escape(target, quote=True)}">{inner}</a>')
            elif child.tag in (f"{W}ins", f"{W}smartTag", f"{W}sdt"):
                for r in child.iter(f"{W}r"):
                    run(r)
        return "".join(out)

    def style(self, p: ET.Element) -> tuple[str, str | None]:
        ppr = p.find(f"{W}pPr")
        if ppr is None:
            return "", None
        ps = ppr.find(f"{W}pStyle")
        name = self.styles.get(ps.get(f"{W}val", ""), (ps.get(f"{W}val", "") or "").lower()) if ps is not None else ""
        num = ppr.find(f"{W}numPr")
        num_id = None
        if num is not None:
            nid = num.find(f"{W}numId")
            num_id = nid.get(f"{W}val", "") if nid is not None else ""
            if num_id == "0":
                num_id = None
        return name, num_id


def import_docx(body: bytes, put_media: PutMedia) -> Imported:
    try:
        archive = zipfile.ZipFile(io.BytesIO(body))
        root = ET.fromstring(archive.read("word/document.xml"))
    except (zipfile.BadZipFile, KeyError, ET.ParseError) as exc:
        raise ImportFailed("That Word file can't be opened. Save it as .docx and try again.") from exc
    doc = _Doc(archive, put_media)
    body_el = root.find(f"{W}body")
    result = Imported()
    blocks = result.blocks
    current_list: dict[str, Any] | None = None

    def end_list() -> None:
        nonlocal current_list
        if current_list and current_list["items"]:
            blocks.append(current_list)
        current_list = None

    for el in list(body_el) if body_el is not None else []:
        if el.tag == f"{W}tbl":
            end_list()
            rows = []
            for tr in el.iter(f"{W}tr"):
                cells = []
                for tc in tr.findall(f"{W}tc"):
                    parts = [doc.runs(p, [], []) for p in tc.iter(f"{W}p")]
                    cells.append(clean_inline("<br>".join(x for x in parts if x)))
                rows.append(cells)
            rows = [r for r in rows if any(r)]
            if len(rows) == 1 and len(rows[0]) == 1:
                blocks.append(callout_or_text(rows[0][0]))
            elif rows:
                blocks.append({"type": "table", "rows": rows, "header": True})
            continue
        if el.tag != f"{W}p":
            continue
        images: list[str] = []
        links: list[str] = []
        frag = clean_inline(doc.runs(el, images, links))
        name, num_id = doc.style(el)
        text = html.unescape(frag.replace("<br>", " "))
        text = re.sub(r"<[^>]+>", "", text).strip()
        if num_id is not None or name.startswith("list"):
            style = "number" if (num_id in doc.numbered or "number" in name) else "bullet"
            if current_list is None or current_list["style"] != style:
                end_list()
                current_list = {"type": "list", "style": style, "items": []}
            if frag:
                current_list["items"].append(frag)
        else:
            end_list()
            if name == "title" and text:
                if not result.title:
                    result.title = text
                else:
                    blocks.append({"type": "heading", "level": 2, "text": text})
            elif name.startswith("heading") and text:
                level = int(name[-1]) if name[-1].isdigit() else 2
                if level == 1 and not result.title and not blocks:
                    result.title = text
                else:
                    blocks.append({"type": "heading", "level": 2 if level <= 2 else 3, "text": text})
            elif name in ("quote", "intense quote") and text:
                blocks.append({"type": "quote", "html": frag})
            elif text:
                video = video_block(links[0]) if len(links) == 1 else None
                if video and text in (links[0], links[0].rstrip("/")):
                    blocks.append(video)
                else:
                    blocks.append(callout_or_text(frag))
        for src in images:
            blocks.append({"type": "image", "src": src, "alt": "", "caption": ""})
    end_list()
    result.warnings = sorted(set(doc.warnings))
    return result
