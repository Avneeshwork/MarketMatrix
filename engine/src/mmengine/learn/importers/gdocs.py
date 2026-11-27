"""Google Docs: from a share link, or from a downloaded "Web page (.html, zipped)".

A share link works when the doc is shared as "Anyone with the link can view".
For a private doc, use File > Download > Web page (.html, zipped) in Google
Docs and upload the .zip instead; nothing needs to be shared.
"""

from __future__ import annotations

import io
import posixpath
import re
import urllib.parse
import zipfile

from . import Imported, ImportFailed, PutMedia, fetch
from .html import default_image_loader, import_html

DOC_ID = re.compile(r"docs\.google\.com/document/(?:u/\d+/)?d/([A-Za-z0-9_-]{20,})")
GOOGLE_HOSTS = ("docs.google.com", "googleusercontent.com")


def doc_id(url: str) -> str:
    m = DOC_ID.search(url or "")
    if not m:
        raise ImportFailed("That isn't a Google Docs link. It should look like https://docs.google.com/document/d/…")
    return m.group(1)


def import_google_doc(url: str, put_media: PutMedia) -> Imported:
    did = doc_id(url)
    export = f"https://docs.google.com/document/d/{did}/export?format=html"
    try:
        body = fetch(export, allow_hosts=GOOGLE_HOSTS)
    except ImportFailed:
        raise
    except OSError as exc:
        raise ImportFailed(
            "Google didn't share that doc. Set it to \"Anyone with the link can view\", "
            "or download it as Web page (.html, zipped) and upload the .zip."
        ) from exc
    text = body.decode("utf-8", errors="replace")
    if "accounts.google.com" in text[:5000] and "<title>Google Docs" not in text[:5000] and "ServiceLogin" in text:
        raise ImportFailed("That doc is private. Share it as \"Anyone with the link can view\", or upload the .zip download.")

    def load(src: str) -> bytes | None:
        if src.startswith("https://"):
            host = urllib.parse.urlsplit(src).hostname or ""
            if any(host == h or host.endswith("." + h) for h in GOOGLE_HOSTS):
                try:
                    return fetch(src, allow_hosts=GOOGLE_HOSTS)
                except (ImportFailed, OSError):
                    return None
            return None
        return default_image_loader(src)

    result = import_html(text, put_media, load)
    result.source = f"Google Doc {did}"
    return result


def import_zip_html(body: bytes, put_media: PutMedia) -> Imported:
    """A zipped web page: one .html file plus its images folder."""
    try:
        archive = zipfile.ZipFile(io.BytesIO(body))
    except zipfile.BadZipFile as exc:
        raise ImportFailed("That .zip file can't be opened.") from exc
    names = [n for n in archive.namelist() if not n.startswith("__MACOSX/")]
    pages = [n for n in names if n.lower().endswith((".html", ".htm"))]
    if not pages:
        raise ImportFailed("No .html page was found in that .zip.")
    if sum(i.file_size for i in archive.infolist()) > 200 * 1024 * 1024:
        raise ImportFailed("That .zip is too large.")
    page = pages[0]
    base = posixpath.dirname(page)
    text = archive.read(page).decode("utf-8", errors="replace")

    def load(src: str) -> bytes | None:
        if src.startswith(("data:", "https://")):
            return default_image_loader(src)
        path = posixpath.normpath(posixpath.join(base, urllib.parse.unquote(src)))
        if path in names:
            return archive.read(path)
        return None

    result = import_html(text, put_media, load)
    result.source = page
    return result
