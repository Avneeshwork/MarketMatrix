#!/usr/bin/env python3
"""Run InsideMarket locally: the UI on real data.

    python3 serve.py            # serve the latest build (from the private bucket, in memory)
    python3 serve.py --build    # first rebuild the data from Backblaze, then serve

With MM_STORE_* set, nothing is kept on disk: the build runs in a temporary
folder that is deleted afterwards, and the site is served from memory.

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
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent
MOCKUP = ROOT / "mockup"
SAFE = re.compile(r"^/v1/([A-Za-z0-9_&-]+(?:/[A-Za-z0-9_&-]+)?)\.json$")
LEARN_JSON = re.compile(r"^/v1/learn/([a-z0-9-]+)\.json$")
LEARN_MEDIA = "/learn/media/"
MEDIA_CACHE = "public, max-age=31536000, immutable"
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


# With the private bucket configured, the public files live only in memory here.
MEM: dict[str, bytes] = {}
MEM_VERSION = [0]
MEM_LOCK = threading.Lock()


def store_mode() -> bool:
    from mmengine import statestore

    return statestore.configured()


def bucket_ready() -> bool:
    """True once the bucket folder holds a published build (public/bundle.tar.gz)."""
    from mmengine import statestore

    try:
        return bool(statestore.BucketStore().listing(statestore.PUBLIC_BUNDLE))
    except Exception as exc:
        print(f"bucket check failed ({type(exc).__name__}); serving data/")
        return False


def reload_public() -> int:
    """Load every public file from the bucket into memory; returns how many."""
    from mmengine import statestore

    files = statestore.load_public(statestore.BucketStore())
    if not files:
        raise RuntimeError("the public bundle came back empty; keeping what is served now")
    with MEM_LOCK:
        MEM.clear()
        MEM.update(files)
        MEM_VERSION[0] += 1
    return len(files)


def _raw(name: str) -> bytes | None:
    if MEM_VERSION[0]:
        return MEM.get(name)
    try:
        return (data_dir() / f"{name}.json").read_bytes()
    except OSError:
        return None


def _load(name: str) -> dict | None:
    body = _raw(name)
    try:
        return json.loads(body) if body else None
    except ValueError:
        return None


# Lessons (written in the admin panel) are read from the bucket's learn/ prefix.
_READER: list = []


def learn_reader():
    """The shared PublicReader; it has no backend when no read key is set."""
    if not _READER:
        from mmengine.learn.store import PublicReader, read_backend

        try:
            backend = read_backend()
        except Exception as exc:
            print(f"lessons unavailable ({type(exc).__name__}); the Learn page shows its empty state")
            backend = None
        _READER.append(PublicReader(backend))
    return _READER[0]


def learn_index() -> dict | None:
    try:
        return learn_reader().index()
    except Exception as exc:  # a bucket hiccup must not take the page down
        print(f"lesson index failed: {type(exc).__name__}")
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
        "learn": learn_index(),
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
        idx = learn_index()
        key = (html.stat().st_mtime_ns, MEM_VERSION[0] or (meta.stat().st_mtime_ns if meta.exists() else 0), (idx or {}).get("updated_at"))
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


TOO_MANY = (HTTPStatus.TOO_MANY_REQUESTS, b'{"error":"Too many requests. Please wait a minute."}', "application/json", None, "no-cache")
NOT_FOUND = (404, b'{"error":"not found"}', "application/json", None, "no-cache")


def respond(method: str, path: str, who: str) -> tuple[int, bytes, str, bytes | None, str]:
    """One request -> (status, body, content type, gzipped body or None, Cache-Control).

    Shared by the local server below and the Vercel function (api/index.py)."""
    if method not in ("GET", "HEAD"):
        return 405, b'{"error":"read only"}', "application/json", None, "no-cache"
    path = unquote(path)  # symbols such as M&M arrive as M%26M; SAFE still allows only [A-Za-z0-9_&-]
    if path in ("/", "/index.html"):
        body, gz = PAGE.get()
        return 200, body, "text/html; charset=utf-8", gz, "no-cache"
    if path == "/robots.txt":
        return 200, b"User-agent: *\nDisallow: /\n", "text/plain; charset=utf-8", None, "no-cache"
    learn = LEARN_JSON.match(path)
    if learn or path.startswith(LEARN_MEDIA):
        return _learn(path, learn, who)
    match = SAFE.match(path)
    if not match:
        return NOT_FOUND
    if not LIMIT.allow(who):
        return TOO_MANY
    body = _raw(match.group(1))
    if body is None:
        return NOT_FOUND
    return 200, body, "application/json", gzip.compress(body, 6), "private, max-age=60"


def _learn(path: str, match: re.Match | None, who: str) -> tuple[int, bytes, str, bytes | None, str]:
    """Published lessons and their media, read-only, under the same limits as /v1."""
    if not LIMIT.allow(who):
        return TOO_MANY
    from mmengine.learn.blocks import MEDIA_RE

    reader = learn_reader()
    try:
        if match is None:
            key = "media/" + path[len(LEARN_MEDIA):]
            got = reader.media(key) if MEDIA_RE.match(key) else None
            if got is None:
                return 404, b"not found", "text/plain; charset=utf-8", None, "no-cache"
            return 200, got[0], got[1], None, MEDIA_CACHE
        name = match.group(1)
        doc = reader.index() if name == "index" else reader.lesson(name)
    except Exception as exc:
        print(f"lesson read failed: {type(exc).__name__}")
        return 503, b'{"error":"Lessons are unavailable right now."}', "application/json", None, "no-cache"
    if doc is None and name == "index":
        doc = {"lessons": [], "topics": [], "levels": []}  # nothing published yet: the empty state
    if doc is None:
        return NOT_FOUND
    body = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return 200, body, "application/json", gzip.compress(body, 6), "private, max-age=60"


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

    def _handle(self) -> None:
        status, body, ctype, gz, cache = respond(self.command, self.path.split("?", 1)[0], self.client_address[0])
        self._send(status, body, ctype, gz=gz, cache=cache)

    do_GET = do_HEAD = do_POST = do_PUT = do_DELETE = do_PATCH = _handle  # noqa: N815


def run_build(root: Path | None) -> None:
    """EulerLab's Screener copies and results-timing history (if EulerLab is here), then the site build.
    `root` is the temporary data folder in bucket mode; None means data/ (old mode)."""
    import os

    env = dict(os.environ)
    if root is not None:
        env["MM_DATA_DIR"] = str(root)
    el = Path(env.get("MM_EULERLAB_HOME", str(Path.home() / "EulerLab"))).expanduser() / ".venv" / "bin" / "python"
    if el.exists():
        for tool in ("sync_fundamentals.py",):
            done = subprocess.run([str(el), str(ROOT / "tools" / tool)], env=env, cwd=ROOT)
            if done.returncode:
                print(f"{tool} failed; building with the last copy")
    subprocess.run([sys.executable, "-m", "mmengine.build_site"], check=True, cwd=ROOT, env=env)


def watch_bucket(every_s: int = 600) -> None:
    """Reload the public files when a newer build lands in the bucket."""
    from mmengine import statestore

    last = None
    while True:
        time.sleep(every_s)
        try:
            tag = statestore.BucketStore().listing(statestore.PUBLIC_BUNDLE).get(statestore.PUBLIC_BUNDLE)
            if last is not None and tag != last:
                print(f"new build in the bucket: reloaded {reload_public():,} files")
            last = tag
        except Exception as exc:  # the site keeps serving what it has
            print(f"bucket check failed: {type(exc).__name__}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--build", action="store_true", help="rebuild the data from Backblaze first")
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--host", default="127.0.0.1", help="keep 127.0.0.1 unless you mean to share it")
    args = parser.parse_args()
    sys.path.insert(0, str(ROOT / "engine" / "src"))
    from mmengine.env import load_env

    load_env()
    if store_mode() and not bucket_ready():
        print("The private folder eulerdata/insidemarket/ is still empty: serving data/ on this Mac until ./run.sh --migrate has run.")
        if args.build:
            run_build(None)
    elif store_mode():
        if args.build:
            from mmengine import statestore

            got = statestore.build_in_memory(statestore.BucketStore(), run_build)
            print(f"build done in a temporary folder (deleted): {got}")
        print(f"loaded {reload_public():,} public files from the private bucket into memory")
        threading.Thread(target=watch_bucket, daemon=True).start()
    else:
        from mmengine import statestore

        if not store_mode():
            print(statestore.WARNING)
        if args.build:
            run_build(None)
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
