"""InsideMarket on Vercel: one Python function serves the whole site (owner, 2026-11-27, option A).

It reuses serve.py's handler unchanged: the page with today's data inside it, /v1/<name>.json,
/v1/learn/*.json and /learn/media/*. What differs from serve.py on the Mac:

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
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "engine" / "src"))

import serve  # noqa: E402

RECHECK_S = 300
ROBOTS = (ROOT / "mockup" / "robots.txt").read_bytes()

# Production headers, as in mockup/_headers: indexable, but not for AI training.
serve.HEADERS.update(
    {
        "X-Robots-Tag": "noai, noimageai",
        "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
        "Content-Security-Policy": "frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
    }
)

_lock = threading.Lock()
_state: dict[str, object] = {"checked": 0.0, "tag": None}


def fresh() -> None:
    """Load the public files on a cold start; reload when the bucket holds a newer build."""
    now = time.time()
    with _lock:
        if serve.MEM_VERSION[0] and now - float(_state["checked"]) < RECHECK_S:  # type: ignore[arg-type]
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


def real_path(raw: str) -> str:
    """The visitor's path: vercel.json rewrites /<path> to /api/index?p=/<path>."""
    url = urlsplit(raw)
    if url.path.startswith("/api/"):
        p = parse_qs(url.query).get("p", ["/"])[0] or "/"
        return p if p.startswith("/") else "/" + p
    return url.path or "/"


class handler(serve.Handler):  # noqa: N801  (Vercel looks for a class named `handler`)
    def do_GET(self) -> None:  # noqa: N802
        self.path = real_path(self.path)
        fwd = (self.headers.get("x-forwarded-for") or "").split(",")[0].strip()
        if fwd:
            self.client_address = (fwd, 0)
        if self.path == "/robots.txt":
            return self._send(200, ROBOTS, "text/plain; charset=utf-8", cache="public, max-age=3600")
        fresh()
        return super().do_GET()
