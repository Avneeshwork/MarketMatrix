"""Turn outside documents into lesson blocks.

Every importer returns an :class:`Imported` with a suggested title and a list
of raw blocks. Images found in the document are stored through ``put_media``
as they are met, so the blocks point at our own copies. The admin then reviews
the blocks in the editor; nothing is published by an import.

    from mmengine.learn.importers import import_file, import_google_doc
"""

from __future__ import annotations

import ipaddress
import re
import socket
import urllib.parse
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

PutMedia = Callable[[bytes], "str | None"]

MAX_FETCH = 15 * 1024 * 1024
YOUTUBE = re.compile(r"(?:youtube\.com/(?:watch\?(?:.*&)?v=|embed/|shorts/|live/)|youtu\.be/)([A-Za-z0-9_-]{11})")
VIMEO = re.compile(r"vimeo\.com/(?:video/)?([0-9]{6,12})")
CALLOUT = re.compile(r"^\s*(tip|note|warning|caution|important|key (?:point|takeaway)|remember)\s*[:\-–]\s*", re.I)
CALLOUT_TONE = {"tip": "tip", "note": "note", "remember": "note", "warning": "warning", "caution": "warning",
                "important": "key", "key point": "key", "key takeaway": "key"}


class ImportFailed(ValueError):
    """The document could not be read."""


@dataclass
class Imported:
    title: str = ""
    blocks: list[dict[str, Any]] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    source: str = ""


def video_block(url: str) -> dict[str, Any] | None:
    m = YOUTUBE.search(url or "")
    if m:
        return {"type": "video", "provider": "youtube", "video_id": m.group(1)}
    m = VIMEO.search(url or "")
    if m:
        return {"type": "video", "provider": "vimeo", "video_id": m.group(1)}
    return None


def callout_or_text(fragment: str) -> dict[str, Any]:
    """A paragraph that starts with "Tip:", "Note:", "Warning:" or "Key point:" becomes a callout."""
    plain = re.sub(r"<[^>]+>", "", fragment)
    m = CALLOUT.match(plain)
    if m:
        label = m.group(1).lower()
        # drop the label from the HTML too (it may be wrapped in <b>)
        body = re.sub(r"^\s*(<b>|<i>)*\s*" + re.escape(m.group(1)) + r"\s*[:\-–]?\s*(</b>|</i>)*\s*[:\-–]?\s*", "", fragment, flags=re.I)
        body = re.sub(r"^((?:<[^>]+>)*)([a-z])", lambda x: x.group(1) + x.group(2).upper(), body)
        return {"type": "callout", "tone": CALLOUT_TONE.get(label, "note"), "title": m.group(1).capitalize(), "html": body}
    return {"type": "text", "html": fragment}


def _public_host(host: str) -> bool:
    try:
        infos = socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP)
    except OSError:
        return False
    for info in infos:
        addr = ipaddress.ip_address(info[4][0])
        if addr.is_private or addr.is_loopback or addr.is_link_local or addr.is_reserved or addr.is_multicast:
            return False
    return True


def fetch(url: str, *, allow_hosts: tuple[str, ...] | None = None, limit: int = MAX_FETCH) -> bytes:
    """GET an https URL on a public host, at most ``limit`` bytes."""
    parts = urllib.parse.urlsplit(url)
    host = (parts.hostname or "").lower()
    if parts.scheme != "https" or not host:
        raise ImportFailed("Only https links can be imported.")
    if allow_hosts and not any(host == h or host.endswith("." + h) for h in allow_hosts):
        raise ImportFailed(f"Links to {host} can't be imported here.")
    if not _public_host(host):
        raise ImportFailed(f"{host} isn't a public address.")
    req = urllib.request.Request(url, headers={"User-Agent": "InsideMarket-lesson-import/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:  # noqa: S310 (https only, checked above)
        body = resp.read(limit + 1)
    if len(body) > limit:
        raise ImportFailed("That file is too large to import.")
    return body


def import_file(name: str, body: bytes, put_media: PutMedia, *, attach_original: bool = False) -> Imported:
    """Pick the importer from the file's name and first bytes."""
    lower = (name or "").lower()
    if body.startswith(b"%PDF-") or lower.endswith(".pdf"):
        from .pdf import import_pdf

        result = import_pdf(body, put_media)
        if attach_original:
            src = put_media(body)
            if src:
                result.blocks.append({"type": "file", "src": src, "name": name or "document.pdf", "size": len(body)})
        return result
    if body.startswith(b"PK"):
        if lower.endswith(".docx"):
            from .docx import import_docx

            return import_docx(body, put_media)
        from .gdocs import import_zip_html

        return import_zip_html(body, put_media)
    text = body.decode("utf-8", errors="replace")
    if lower.endswith((".html", ".htm")) or re.match(r"\s*(<!doctype|<html|<meta|<body|<p|<h[1-6])", text, re.I):
        from .html import import_html

        return import_html(text, put_media)
    from .markdown import import_markdown

    return import_markdown(text, put_media)


def import_google_doc(url: str, put_media: PutMedia) -> Imported:
    from .gdocs import import_google_doc as run

    return run(url, put_media)
