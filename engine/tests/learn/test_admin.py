"""Admin server: sign-in, CSRF, lockout and saving a lesson end to end (local store)."""

from __future__ import annotations

import http.client
import importlib.util
import json
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

ADMIN = Path(__file__).resolve().parents[3] / "admin" / "admin.py"


@pytest.fixture
def server(tmp_path, monkeypatch):
    if not ADMIN.exists():
        pytest.skip("admin/ not present")
    monkeypatch.setenv("MM_LEARN_DIR", str(tmp_path))
    spec = importlib.util.spec_from_file_location("im_admin", ADMIN)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    from mmengine.learn.store import LessonStore

    app = mod.App(LessonStore(), mod.Auth(mod.hash_password("correct horse 1")), b"<html></html>")
    srv = ThreadingHTTPServer(("127.0.0.1", 0), mod.make_handler(app))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield srv.server_address[1], mod
    srv.shutdown()


def call(port, method, path, body=None, headers=None):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    data = json.dumps(body).encode() if isinstance(body, dict) else body
    conn.request(method, path, body=data, headers=headers or {})
    resp = conn.getresponse()
    raw = resp.read()
    return resp.status, dict(resp.getheaders()), (json.loads(raw) if raw[:1] in (b"{", b"[") else raw)


def sign_in(port):
    status, headers, body = call(port, "POST", "/api/login", {"password": "correct horse 1"})
    assert status == 200
    cookie = headers["Set-Cookie"].split(";")[0]
    assert "HttpOnly" in headers["Set-Cookie"] and "SameSite=Strict" in headers["Set-Cookie"]
    return cookie, body["csrf"]


def test_everything_needs_a_session(server):
    port, _ = server
    assert call(port, "GET", "/api/lessons")[0] == 401
    assert call(port, "POST", "/api/lessons", {"title": "x"})[0] == 401


def test_writes_need_csrf_and_same_origin(server):
    port, _ = server
    cookie, csrf = sign_in(port)
    lesson = {"title": "Hello", "blocks": [{"type": "text", "html": "Hi"}]}
    assert call(port, "POST", "/api/lessons", lesson, {"Cookie": cookie})[0] == 403
    assert call(port, "POST", "/api/lessons", lesson, {"Cookie": cookie, "X-CSRF": csrf, "Origin": "https://evil.example"})[0] == 403
    status, _, saved = call(port, "POST", "/api/lessons", lesson, {"Cookie": cookie, "X-CSRF": csrf})
    assert status == 200 and saved["slug"] == "hello"
    status, _, got = call(port, "GET", "/api/lessons", None, {"Cookie": cookie})
    assert [x["title"] for x in got["lessons"]] == ["Hello"]


def test_lockout_after_five_wrong_passwords(server):
    port, _ = server
    for _ in range(5):
        assert call(port, "POST", "/api/login", {"password": "nope"})[0] == 401
    status, _, body = call(port, "POST", "/api/login", {"password": "correct horse 1"})
    assert status == 401 and ("locked" in body["error"].lower() or "Try again" in body["error"])


def test_import_markdown_through_the_api(server):
    port, _ = server
    cookie, csrf = sign_in(port)
    status, _, body = call(port, "POST", "/api/import/file", b"# Title\n\n- a\n- b\n",
                           {"Cookie": cookie, "X-CSRF": csrf, "X-Filename": "x.md"})
    assert status == 200 and body["title"] == "Title" and body["blocks"][0]["type"] == "list"


def test_password_hash_round_trip(server):
    _, mod = server
    stored = mod.hash_password("abc defg hij")
    assert mod.check_password("abc defg hij", stored) and not mod.check_password("abc", stored)
