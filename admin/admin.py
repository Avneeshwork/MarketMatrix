#!/usr/bin/env python3
"""InsideMarket lesson admin: write lessons as blocks, import documents, publish.

    .venv/bin/python admin/admin.py --set-password   # once: store a password hash in .env
    ./admin.sh                                       # then open http://127.0.0.1:8081

It listens on this computer only (127.0.0.1) and is never part of the public
site. Lessons and media are saved to Backblaze B2 under insidemarket/learn/
with a key limited to that prefix (MM_LEARN_KEY_ID / MM_LEARN_APP_KEY in .env).

Security:
- password checked against an scrypt hash; 5 wrong tries lock sign-in for 10 minutes
- session cookie is HttpOnly and SameSite=Strict, and ends after 12 hours
- every change also needs the session's CSRF token and a same-origin request
- the page allows only its own hashed script and style (strict CSP)
"""

from __future__ import annotations

import argparse
import base64
import getpass
import hashlib
import hmac
import json
import os
import re
import secrets
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "engine" / "src"))

from mmengine.learn import blocks as B  # noqa: E402
from mmengine.learn.importers import ImportFailed, import_file, import_google_doc  # noqa: E402
from mmengine.learn.store import LessonStore  # noqa: E402

HASH_ENV = "MM_ADMIN_PASSWORD_HASH"
COOKIE = "im_admin"
SESSION_S = 12 * 3600
MAX_TRIES, LOCK_S = 5, 600
MAX_BODY = 210 * 1024 * 1024
MAX_JSON = 5 * 1024 * 1024

HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Robots-Tag": "noindex, nofollow",
    "Cache-Control": "no-store",
}


# ---------------------------------------------------------------- passwords

def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    n, r, p = 2**15, 8, 1
    digest = hashlib.scrypt(password.encode(), salt=salt, n=n, r=r, p=p, maxmem=64 * 1024 * 1024, dklen=32)
    return f"scrypt${n}${r}${p}${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def check_password(password: str, stored: str) -> bool:
    try:
        kind, n, r, p, salt, digest = stored.split("$")
        if kind != "scrypt":
            return False
        got = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt), n=int(n), r=int(r), p=int(p),
                             maxmem=64 * 1024 * 1024, dklen=32)
        return hmac.compare_digest(got, base64.b64decode(digest))
    except (ValueError, TypeError):
        return False


def set_password(env_file: Path) -> int:
    first = getpass.getpass("New admin password (at least 10 characters): ")
    if len(first) < 10:
        print("Too short. Use at least 10 characters.")
        return 1
    if getpass.getpass("Type it again: ") != first:
        print("The two didn't match.")
        return 1
    line = f"{HASH_ENV}='{hash_password(first)}'"
    lines = env_file.read_text().splitlines() if env_file.exists() else []
    lines = [x for x in lines if not x.startswith(HASH_ENV + "=")] + [line]
    env_file.write_text("\n".join(lines) + "\n")
    env_file.chmod(0o600)
    print(f"Saved the password hash to {env_file.name}. The password itself is not stored.")
    return 0


# ---------------------------------------------------------------- sessions

class Auth:
    def __init__(self, stored_hash: str) -> None:
        self.stored = stored_hash
        self.sessions: dict[str, tuple[float, str]] = {}
        self.fails = 0
        self.locked_until = 0.0
        self.lock = threading.Lock()

    def login(self, password: str) -> tuple[str, str] | str:
        with self.lock:
            now = time.time()
            if now < self.locked_until:
                return f"Too many wrong tries. Try again in {int((self.locked_until - now) // 60) + 1} minutes."
        ok = bool(self.stored) and check_password(password, self.stored)
        with self.lock:
            if not ok:
                self.fails += 1
                if self.fails >= MAX_TRIES:
                    self.locked_until, self.fails = time.time() + LOCK_S, 0
                    return "Too many wrong tries. Sign-in is locked for 10 minutes."
                return "That password is wrong."
            self.fails = 0
            token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(24)
            self.sessions = {k: v for k, v in self.sessions.items() if v[0] > time.time()}
            self.sessions[token] = (time.time() + SESSION_S, csrf)
            return token, csrf

    def check(self, token: str | None) -> str | None:
        """The session's CSRF token, or None when not signed in."""
        if not token:
            return None
        with self.lock:
            got = self.sessions.get(token)
            if not got or got[0] < time.time():
                self.sessions.pop(token, None)
                return None
            return got[1]

    def logout(self, token: str | None) -> None:
        with self.lock:
            self.sessions.pop(token or "", None)


# ---------------------------------------------------------------- page

def build_page() -> bytes:
    src = ROOT / "admin" / "src"
    shared = ROOT / "mockup" / "src" / "blocks.js"
    css = (src / "admin.css").read_text() + "\n" + (ROOT / "mockup" / "src" / "blocks.css").read_text()
    js = shared.read_text() + "\n" + (src / "admin.js").read_text()
    body = (src / "admin.html").read_text()

    def sha(s: str) -> str:
        return "sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()

    csp = (f"default-src 'none'; script-src '{sha(js)}'; style-src '{sha(css)}'; style-src-attr 'unsafe-inline'; "
           "img-src 'self' data: blob: https://i.ytimg.com; media-src 'self' blob:; "
           "frame-src https://www.youtube-nocookie.com https://player.vimeo.com; connect-src 'self'; "
           "base-uri 'none'; form-action 'none'")
    page = ('<!doctype html><html lang="en-IN"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width,initial-scale=1">'
            '<title>InsideMarket lessons admin</title><meta name="robots" content="noindex,nofollow">'
            f'<meta http-equiv="Content-Security-Policy" content="{csp}"><style>{css}</style></head>'
            f'<body>{body}<script>{js}</script></body></html>')
    return page.encode()


# ---------------------------------------------------------------- server

class App:
    def __init__(self, store: LessonStore, auth: Auth, page: bytes) -> None:
        self.store, self.auth, self.page = store, auth, page


def make_handler(app: App, *, dev_reload: bool = False) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        server_version = "InsideMarketAdmin"
        sys_version = ""

        def log_message(self, fmt: str, *args: object) -> None:
            sys.stderr.write(f"admin {self.command} {self.path.split('?')[0]} {fmt % args}\n")

        # helpers
        def _send(self, status: int, body: bytes, ctype: str = "application/json", extra: dict[str, str] | None = None) -> None:
            self.send_response(status)
            for k, v in HEADERS.items():
                self.send_header(k, v)
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def _json(self, status: int, value: Any, extra: dict[str, str] | None = None) -> None:
            self._send(status, json.dumps(value, ensure_ascii=False).encode(), "application/json; charset=utf-8", extra)

        def _error(self, status: int, message: str) -> None:
            self._json(status, {"error": message})

        def _token(self) -> str | None:
            for part in (self.headers.get("Cookie") or "").split(";"):
                k, _, v = part.strip().partition("=")
                if k == COOKIE:
                    return v
            return None

        def _body(self, limit: int) -> bytes | None:
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                return None
            if length < 0 or length > limit:
                return None
            return self.rfile.read(length)

        def _same_origin(self) -> bool:
            origin = self.headers.get("Origin")
            host = self.headers.get("Host") or ""
            return origin is None or origin in (f"http://{host}",)

        def _authed(self, *, write: bool) -> bool:
            csrf = app.auth.check(self._token())
            if csrf is None:
                self._error(401, "Please sign in.")
                return False
            if write and (not self._same_origin() or not hmac.compare_digest(self.headers.get("X-CSRF") or "", csrf)):
                self._error(403, "This request didn't come from the admin page.")
                return False
            return True

        # routes
        def do_HEAD(self) -> None:  # noqa: N802
            self.do_GET()

        def do_GET(self) -> None:  # noqa: N802
            path = self.path.split("?", 1)[0]
            if path in ("/", "/index.html"):
                page = build_page() if dev_reload else app.page
                return self._send(200, page, "text/html; charset=utf-8")
            if path == "/api/me":
                csrf = app.auth.check(self._token())
                return self._json(200, {"signed_in": csrf is not None, "csrf": csrf, "has_password": bool(app.auth.stored)})
            if not path.startswith(("/api/", "/media/")):
                return self._error(404, "Not found.")
            if not self._authed(write=False):
                return None
            if path == "/api/meta":
                return self._json(200, {"topics": B.TOPICS, "levels": B.LEVELS, "tones": B.CALLOUT_TONES})
            if path == "/api/lessons":
                lessons = [B.card(x) | {"status": x.get("status"), "blocks": len(x.get("blocks", []))} for x in app.store.all()]
                return self._json(200, {"lessons": lessons})
            m = re.fullmatch(r"/api/lessons/([a-z0-9]{12})", path)
            if m:
                lesson = app.store.get(m.group(1))
                return self._json(200, lesson) if lesson else self._error(404, "That lesson doesn't exist.")
            if path.startswith("/media/"):
                got = app.store.get_media(path[1:])
                if not got:
                    return self._error(404, "Not found.")
                return self._send(200, got[0], got[1], {"Cache-Control": "private, max-age=3600"})
            return self._error(404, "Not found.")

        def do_POST(self) -> None:  # noqa: N802
            path = self.path.split("?", 1)[0]
            if path == "/api/login":
                if not self._same_origin():
                    return self._error(403, "Sign in from the admin page.")
                raw = self._body(10_000)
                try:
                    password = json.loads(raw or b"{}").get("password", "")
                except ValueError:
                    password = ""
                if not app.auth.stored:
                    return self._error(400, "No admin password is set. Run: .venv/bin/python admin/admin.py --set-password")
                got = app.auth.login(str(password))
                if isinstance(got, str):
                    return self._error(401, got)
                token, csrf = got
                cookie = f"{COOKIE}={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={SESSION_S}"
                return self._json(200, {"signed_in": True, "csrf": csrf}, {"Set-Cookie": cookie})
            if path == "/api/logout":
                app.auth.logout(self._token())
                return self._json(200, {"signed_in": False}, {"Set-Cookie": f"{COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"})
            if not self._authed(write=True):
                return None
            try:
                if path == "/api/lessons":
                    raw = self._body(MAX_JSON)
                    if raw is None:
                        return self._error(413, "That lesson is too large.")
                    lesson = app.store.save(json.loads(raw))
                    return self._json(200, lesson)
                if path == "/api/media":
                    raw = self._body(MAX_BODY)
                    if not raw:
                        return self._error(413, "That file is empty or too large.")
                    return self._json(200, app.store.put_media(raw))
                if path == "/api/import/file":
                    raw = self._body(MAX_BODY)
                    if not raw:
                        return self._error(413, "That file is empty or too large.")
                    name = self.headers.get("X-Filename") or "upload"
                    attach = self.headers.get("X-Attach-Original") == "1"
                    result = import_file(name, raw, self._put_media, attach_original=attach)
                    return self._imported(result, name)
                if path == "/api/import/gdoc":
                    raw = self._body(10_000)
                    url = json.loads(raw or b"{}").get("url", "")
                    return self._imported(import_google_doc(str(url), self._put_media), "Google Doc")
            except (B.InvalidLesson, ImportFailed) as exc:
                return self._error(400, str(exc))
            except ValueError:
                return self._error(400, "That request wasn't valid JSON.")
            except Exception as exc:  # noqa: BLE001
                sys.stderr.write(f"admin error: {type(exc).__name__}: {exc}\n")
                return self._error(500, "Something went wrong saving to storage. Try again in a minute.")
            return self._error(404, "Not found.")

        def do_DELETE(self) -> None:  # noqa: N802
            m = re.fullmatch(r"/api/lessons/([a-z0-9]{12})", self.path.split("?", 1)[0])
            if not m:
                return self._error(404, "Not found.")
            if not self._authed(write=True):
                return None
            return self._json(200, {"deleted": app.store.delete(m.group(1))})

        def _put_media(self, body: bytes) -> str | None:
            try:
                return app.store.put_media(body)["src"]
            except B.InvalidLesson:
                return None

        def _imported(self, result: Any, name: str) -> None:
            blocks = B.clean_blocks(result.blocks)
            self._json(200, {"title": result.title, "blocks": blocks, "warnings": result.warnings,
                             "source": result.source or name, "count": len(blocks)})

    return Handler


def load_env(env_file: Path) -> None:
    """Read KEY=value lines from .env without printing anything."""
    if not env_file.exists():
        return
    for line in env_file.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        value = value.strip().strip("'\"")
        os.environ.setdefault(key.strip(), value)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--set-password", action="store_true", help="store a new admin password hash in .env")
    parser.add_argument("--port", type=int, default=8081)
    parser.add_argument("--dev", action="store_true", help="rebuild the page on every load (while editing the UI)")
    args = parser.parse_args()
    env_file = ROOT / ".env"
    if args.set_password:
        return set_password(env_file)
    load_env(env_file)
    try:
        store = LessonStore()
    except RuntimeError as exc:
        print(exc)
        return 1
    auth = Auth(os.environ.get(HASH_ENV, ""))
    if not auth.stored:
        print("No admin password yet. Run: .venv/bin/python admin/admin.py --set-password")
    app = App(store, auth, build_page())
    server = ThreadingHTTPServer(("127.0.0.1", args.port), make_handler(app, dev_reload=args.dev))
    print(f"Lessons admin on http://127.0.0.1:{args.port}  (this computer only; Ctrl+C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
