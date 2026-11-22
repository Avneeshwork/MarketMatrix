#!/usr/bin/env python3
"""Run InsideMarket locally: the UI on real data.

    python3 serve.py            # serve what data/public holds
    python3 serve.py --build    # first rebuild the data from Backblaze, then serve

Open http://127.0.0.1:8080. Listens on this machine only.

The page gets today's numbers inside its own HTML (a JSON block the browser
never executes), so it paints in one request with no loading state. Per-stock
charts and full option chains come from /v1/<name>.json, limited to 120
requests a minute and 2,000 a day per visitor, the same rules the public site
will apply.
"""

from __future__ import annotations

import argparse
import gzip
import json
import re
import subprocess
import sys
import threading
import time
from collections import defaultdict, deque
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MOCKUP = ROOT / "mockup"
SAFE = re.compile(r"^/v1/([A-Za-z0-9_&-]+(?:/[A-Za-z0-9_&-]+)?)\.json$")
PER_MINUTE, PER_DAY = 120, 2000
SERIES_IN_PAGE = 200  # price histories sent with the page: the most traded names

HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Frame-Options": "DENY",
    "X-Robots-Tag": "noindex, nofollow, noai, noimageai",
}


def data_dir() -> Path:
    import os

    value = os.environ.get("MM_DATA_DIR", "").strip()
    return (Path(value).expanduser() if value else ROOT / "data") / "public"


def _load(name: str) -> dict | None:
    path = data_dir() / f"{name}.json"
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def bootstrap() -> dict | None:
    """Everything the first paint needs, from the built files."""
    meta = _load("meta")
    if not meta:
        return None
    stocks = _load("stocks") or {"rows": []}
    series = {}
    for row in stocks.get("rows", [])[:SERIES_IN_PAGE]:
        got = _load(f"px/{row['s']}")
        if got:
            series[row["s"]] = got["points"]
    return {
        "meta": meta,
        "context": _load("context"),
        "indices": _load("indices"),
        "stocks": stocks,
        "series": series,
        "flows": _load("flows"),
        "news": _load("news"),
        "options": {u: _load(f"options/{u}") for u in ("NIFTY", "BANKNIFTY")},
        "optionHistory": {u: _load(f"options/{u}-history") for u in ("NIFTY", "BANKNIFTY")},
    }


class Page:
    """index.html with the data block, rebuilt when the data or page changes."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._key: tuple = ()
        self._body = b""
        self._gz = b""

    def get(self) -> tuple[bytes, bytes]:
        html = MOCKUP / "index.html"
        meta = data_dir() / "meta.json"
        key = (html.stat().st_mtime_ns, meta.stat().st_mtime_ns if meta.exists() else 0)
        with self._lock:
            if key != self._key:
                page = html.read_text(encoding="utf-8")
                data = bootstrap()
                if data is not None:
                    # `</` cannot appear inside the block, so it cannot close the tag early.
                    blob = json.dumps(data, separators=(",", ":")).replace("</", "<\\/")
                    page = page.replace("<script>", f'<script type="application/json" id="mm-data">{blob}</script><script>', 1)
                self._body = page.encode("utf-8")
                self._gz = gzip.compress(self._body, 6)
                self._key = key
            return self._body, self._gz


class Limiter:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._minute: dict[str, deque[float]] = defaultdict(deque)
        self._day: dict[tuple[str, int], int] = defaultdict(int)

    def allow(self, who: str) -> bool:
        now = time.time()
        with self._lock:
            q = self._minute[who]
            while q and now - q[0] > 60:
                q.popleft()
            day = int(now // 86400)
            if len(q) >= PER_MINUTE or self._day[(who, day)] >= PER_DAY:
                return False
            q.append(now)
            self._day[(who, day)] += 1
            return True


PAGE = Page()
LIMIT = Limiter()


class Handler(BaseHTTPRequestHandler):
    server_version = "InsideMarket"
    sys_version = ""

    def log_message(self, fmt: str, *args: object) -> None:
        sys.stderr.write(f"{self.address_string()} {fmt % args}\n")

    def _send(self, status: int, body: bytes, ctype: str, *, gz: bytes | None = None, cache: str = "no-cache") -> None:
        use_gz = gz is not None and "gzip" in (self.headers.get("Accept-Encoding") or "")
        payload = gz if use_gz else body
        self.send_response(status)
        for k, v in HEADERS.items():
            self.send_header(k, v)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", cache)
        if use_gz:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(payload)

    def do_HEAD(self) -> None:  # noqa: N802
        self.do_GET()

    def do_GET(self) -> None:  # noqa: N802
        path = self.path.split("?", 1)[0]
        if path in ("/", "/index.html"):
            body, gz = PAGE.get()
            return self._send(200, body, "text/html; charset=utf-8", gz=gz)
        if path == "/robots.txt":
            return self._send(200, b"User-agent: *\nDisallow: /\n", "text/plain; charset=utf-8")
        match = SAFE.match(path)
        if not match:
            return self._send(404, b'{"error":"not found"}', "application/json")
        if not LIMIT.allow(self.client_address[0]):
            return self._send(
                HTTPStatus.TOO_MANY_REQUESTS, b'{"error":"Too many requests. Please wait a minute."}', "application/json"
            )
        file = data_dir() / f"{match.group(1)}.json"
        try:
            body = file.read_bytes()
        except OSError:
            return self._send(404, b'{"error":"not found"}', "application/json")
        return self._send(200, body, "application/json", gz=gzip.compress(body, 6), cache="private, max-age=60")

    def do_POST(self) -> None:  # noqa: N802
        self._send(405, b'{"error":"read only"}', "application/json")

    do_PUT = do_DELETE = do_PATCH = do_POST  # noqa: N815


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--build", action="store_true", help="rebuild the data from Backblaze first")
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--host", default="127.0.0.1", help="keep 127.0.0.1 unless you mean to share it")
    args = parser.parse_args()
    if args.build:
        subprocess.run([sys.executable, "-m", "mmengine.build_site"], check=True, cwd=ROOT)
    if not (MOCKUP / "index.html").exists():
        subprocess.run([sys.executable, str(MOCKUP / "build.py")], check=True)
    if bootstrap() is None:
        print("No built data yet: the page shows sample numbers. Run with --build to load real data.")
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"InsideMarket on http://{args.host}:{args.port}  (Ctrl+C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
