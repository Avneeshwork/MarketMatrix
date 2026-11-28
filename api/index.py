"""InsideMarket on Vercel: one Python function serves the whole site (owner, 2026-11-27, option A).

It answers every request with serve.respond(), the same routing serve.py uses on the Mac: the page
with today's data inside it, /v1/<name>.json, /v1/learn/*.json and /learn/media/*. It is a WSGI
app, so Vercel takes each response whole; the socket-style handler was slow on large pages.
What differs from serve.py on the Mac:

- the public files are read from the private bucket (eulerdata/insidemarket/public/bundle.tar.gz)
  on a cold start, and again when a newer build lands (checked at most every 5 minutes);
- headers and robots.txt are the production ones (search engines may index, AI crawlers may not);
- the rate limit counts the visitor's address from Vercel's x-forwarded-for, not the proxy's.

Keys come from Vercel's environment variables (MM_B2_KEY_ID / MM_B2_APP_KEY, or MM_STORE_*),
never from the repository. vercel.json routes every path here.
"""

from __future__ import annotations

import sys
import threading
import time
from collections.abc import Callable, Iterable
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "engine" / "src"))

import serve  # noqa: E402

RECHECK_S = 300
ROBOTS = (ROOT / "mockup" / "robots.txt").read_bytes()

# Production headers, as in mockup/_headers: indexable, but not for AI training.
HEADERS = {
    **serve.HEADERS,
    "X-Robots-Tag": "noai, noimageai",
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
    "Content-Security-Policy": "frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
}
REASONS = {200: "OK", 404: "Not Found", 405: "Method Not Allowed", 429: "Too Many Requests", 503: "Service Unavailable"}

_lock = threading.Lock()
_state: dict[str, Any] = {"checked": 0.0, "tag": None}


def fresh() -> None:
    """Load the public files on a cold start; reload when the bucket holds a newer build."""
    now = time.time()
    with _lock:
        if serve.MEM_VERSION[0] and now - _state["checked"] < RECHECK_S:
            return
        _state["checked"] = now
        try:
            from mmengine import statestore

            tag = statestore.BucketStore().listing(statestore.PUBLIC_BUNDLE).get(statestore.PUBLIC_BUNDLE)
            if tag is None:
                print("no public bundle in the bucket yet: the page shows sample numbers")
                return
            if tag != _state["tag"] or not serve.MEM_VERSION[0]:
                print(f"loaded {serve.reload_public():,} public files from the bucket")
                _state["tag"] = tag
        except Exception as exc:  # keep serving what is in memory
            print(f"bucket check failed: {type(exc).__name__}")


def real_path(path: str, query: str) -> str:
    """The visitor's path: vercel.json routes /<path> to /api/index.py?p=/<path>.

    Everything after "p=" is the path, taken as it is: Vercel hands it over decoded, so a symbol
    like M&M would otherwise split the query at its "&". serve.respond() decodes the rest."""
    if path.startswith("/api/"):
        p = query[2:] if query.startswith("p=") else "/"
        return p if p.startswith("/") else "/" + (p or "")
    return path or "/"


def app(environ: dict[str, Any], start_response: Callable[..., Any]) -> Iterable[bytes]:
    method = environ.get("REQUEST_METHOD", "GET")
    path = real_path(environ.get("PATH_INFO", "/"), environ.get("QUERY_STRING", ""))
    who = (environ.get("HTTP_X_FORWARDED_FOR") or environ.get("REMOTE_ADDR") or "").split(",")[0].strip()
    if path == "/robots.txt":
        status, body, ctype, gz, cache = 200, ROBOTS, "text/plain; charset=utf-8", None, "public, max-age=3600"
    else:
        fresh()
        status, body, ctype, gz, cache = serve.respond(method, path, who)
    use_gz = gz is not None and "gzip" in environ.get("HTTP_ACCEPT_ENCODING", "")
    payload = gz if use_gz else body
    headers = [*HEADERS.items(), ("Content-Type", ctype), ("Cache-Control", cache), ("Content-Length", str(len(payload)))]
    if use_gz:
        headers += [("Content-Encoding", "gzip"), ("Vary", "Accept-Encoding")]
    start_response(f"{int(status)} {REASONS.get(int(status), 'OK')}", headers)
    return [b"" if method == "HEAD" else payload]
