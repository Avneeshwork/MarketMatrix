"""Where lessons and their media live.

Everything is in the Backblaze B2 bucket (nothing is kept on this computer),
under one prefix, by default ``insidemarket/learn/``:

    lessons/<id>.json             every lesson, drafts included (admin only)
    public/index.json             catalogue of published lessons (no blocks)
    public/lessons/<slug>.json    one published lesson, blocks in order
    media/<sha256>.<ext>          images, video files and PDFs, named by content

Lessons use the site's B2 key and live under ``insidemarket/learn/``: the admin
panel writes with the same key the builds use to upload to ``insidemarket/``
(``MM_STORE_KEY_ID`` / ``MM_STORE_APP_KEY``, else ``MM_B2_KEY_ID`` /
``MM_B2_APP_KEY``). ``MM_LEARN_KEY_ID`` / ``MM_LEARN_APP_KEY`` are optional, for
a separate key. The public site only ever reads ``public/`` and ``media/``.

``MM_LEARN_DIR`` swaps the bucket for a local folder, for tests only.
"""

from __future__ import annotations

import hashlib
import json
import os
import threading
import time
from pathlib import Path
from typing import Any, Protocol

from . import blocks as B

PREFIX_ENV = "MM_LEARN_PREFIX"
WRITE_KEY_ID_ENV = "MM_LEARN_KEY_ID"
WRITE_APP_KEY_ENV = "MM_LEARN_APP_KEY"
LOCAL_DIR_ENV = "MM_LEARN_DIR"

MEDIA_TYPES = {
    "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp",
    "video/mp4": "mp4", "video/webm": "webm", "application/pdf": "pdf",
}
EXT_TYPES = {v: k for k, v in MEDIA_TYPES.items()}
MAX_MEDIA_BYTES = {"image": 10 * 1024 * 1024, "video": 200 * 1024 * 1024, "application": 30 * 1024 * 1024}


class Backend(Protocol):
    def get(self, key: str) -> bytes | None: ...
    def put(self, key: str, body: bytes, content_type: str) -> None: ...
    def delete(self, key: str) -> None: ...
    def keys(self, prefix: str) -> list[str]: ...


class DirBackend:
    """A local folder that behaves like the bucket. Tests only."""

    def __init__(self, root: Path) -> None:
        self.root = root

    def _path(self, key: str) -> Path:
        path = (self.root / key).resolve()
        if self.root.resolve() not in path.parents:
            raise ValueError("key escapes the store")
        return path

    def get(self, key: str) -> bytes | None:
        try:
            return self._path(key).read_bytes()
        except OSError:
            return None

    def put(self, key: str, body: bytes, content_type: str) -> None:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_bytes(body)
        tmp.replace(path)

    def delete(self, key: str) -> None:
        try:
            self._path(key).unlink()
        except OSError:
            pass

    def keys(self, prefix: str) -> list[str]:
        base = self._path(prefix) if prefix else self.root
        if not base.exists():
            return []
        return sorted(str(p.relative_to(self.root)) for p in base.rglob("*") if p.is_file() and not p.name.endswith(".tmp"))


class B2Backend:
    """S3-compatible Backblaze B2 access with a given key pair."""

    def __init__(self, key_id: str, app_key: str) -> None:
        import boto3
        from botocore.config import Config as BotoConfig

        self._bucket = os.environ.get("MM_B2_BUCKET", "").strip() or "eulerdata"
        self._client = boto3.client(
            "s3",
            endpoint_url=os.environ.get("MM_B2_ENDPOINT", "").strip() or "https://s3.us-west-004.backblazeb2.com",
            aws_access_key_id=key_id,
            aws_secret_access_key=app_key,
            config=BotoConfig(connect_timeout=10, read_timeout=60, retries={"total_max_attempts": 3, "mode": "standard"}),
        )

    def get(self, key: str) -> bytes | None:
        try:
            return bytes(self._client.get_object(Bucket=self._bucket, Key=key)["Body"].read())
        except self._client.exceptions.NoSuchKey:
            return None
        except Exception as exc:  # botocore ClientError 404 on some endpoints
            if "404" in str(exc) or "NoSuchKey" in str(exc):
                return None
            raise

    def put(self, key: str, body: bytes, content_type: str) -> None:
        self._client.put_object(Bucket=self._bucket, Key=key, Body=body, ContentType=content_type)

    def delete(self, key: str) -> None:
        self._client.delete_object(Bucket=self._bucket, Key=key)

    def keys(self, prefix: str) -> list[str]:
        out: list[str] = []
        token = None
        while True:
            kwargs: dict[str, Any] = {"Bucket": self._bucket, "Prefix": prefix, "MaxKeys": 1000}
            if token:
                kwargs["ContinuationToken"] = token
            resp = self._client.list_objects_v2(**kwargs)
            out += [i["Key"] for i in resp.get("Contents", []) if isinstance(i.get("Key"), str)]
            if not resp.get("IsTruncated"):
                return out
            token = resp.get("NextContinuationToken")


def prefix() -> str:
    value = os.environ.get(PREFIX_ENV, "").strip() or "insidemarket/learn/"
    return value if value.endswith("/") else value + "/"


def _local() -> DirBackend | None:
    value = os.environ.get(LOCAL_DIR_ENV, "").strip()
    return DirBackend(Path(value).expanduser()) if value else None


def write_key() -> tuple[str, str]:
    """The key the admin writes with: MM_LEARN_* if set (optional, a separate key),
    else the site's own B2 key, the one the builds upload to insidemarket/ with
    (MM_STORE_*, else MM_B2_*)."""
    for kid_env, app_env in ((WRITE_KEY_ID_ENV, WRITE_APP_KEY_ENV),
                             ("MM_STORE_KEY_ID", "MM_STORE_APP_KEY"),
                             ("MM_B2_KEY_ID", "MM_B2_APP_KEY")):
        kid, app = os.environ.get(kid_env, "").strip(), os.environ.get(app_env, "").strip()
        if kid and app:
            return kid, app
    return "", ""


def write_backend() -> Backend:
    local = _local()
    if local:
        return local
    key_id, app_key = write_key()
    if not (key_id and app_key):
        raise RuntimeError("Set MM_B2_KEY_ID and MM_B2_APP_KEY (the site's B2 key) in .env; "
                           f"{WRITE_KEY_ID_ENV} / {WRITE_APP_KEY_ENV} are optional, for a separate key")
    return B2Backend(key_id, app_key)


def read_backend() -> Backend | None:
    """The public site's view: the site's read-only key, or nothing if unset."""
    local = _local()
    if local:
        return local
    key_id = os.environ.get("MM_B2_KEY_ID", "").strip()
    app_key = os.environ.get("MM_B2_APP_KEY", "").strip()
    if not (key_id and app_key):
        return None
    return B2Backend(key_id, app_key)


def _json(body: bytes | None) -> Any:
    if body is None:
        return None
    try:
        return json.loads(body)
    except ValueError:
        return None


def _dump(value: Any) -> bytes:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def sniff(body: bytes) -> str | None:
    """The media type from the file's first bytes; the name and header are not trusted."""
    if body.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if body.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if body[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    if body[:4] == b"RIFF" and body[8:12] == b"WEBP":
        return "image/webp"
    if body.startswith(b"%PDF-"):
        return "application/pdf"
    if body[4:8] == b"ftyp":
        return "video/mp4"
    if body.startswith(b"\x1a\x45\xdf\xa3"):
        return "video/webm"
    return None


class LessonStore:
    """Admin-side read and write of lessons and media."""

    def __init__(self, backend: Backend | None = None) -> None:
        self.b = backend or write_backend()
        self.p = prefix()
        self._lock = threading.Lock()

    # lessons -------------------------------------------------------------
    def all(self) -> list[dict[str, Any]]:
        lessons = []
        for key in self.b.keys(self.p + "lessons/"):
            if key.endswith(".json"):
                got = _json(self.b.get(key))
                if isinstance(got, dict):
                    lessons.append(got)
        return sorted(lessons, key=lambda x: x.get("updated_at") or "", reverse=True)

    def get(self, lesson_id: str) -> dict[str, Any] | None:
        if not B.ID_RE.match(lesson_id or ""):
            return None
        got = _json(self.b.get(f"{self.p}lessons/{lesson_id}.json"))
        return got if isinstance(got, dict) else None

    def save(self, raw: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            existing = self.get(raw.get("id", "")) if isinstance(raw.get("id"), str) else None
            lesson = B.clean_lesson(raw, existing=existing)
            others = [x for x in self.all() if x["id"] != lesson["id"]]
            taken = {x["slug"] for x in others}
            base, n = lesson["slug"], 2
            while lesson["slug"] in taken:
                lesson["slug"] = f"{base}-{n}"
                n += 1
            missing = [m for m in B.media_in(lesson) if self.b.get(self.p + m) is None]
            if missing:
                raise B.InvalidLesson(f"Some media is missing from storage: {', '.join(sorted(missing))}")
            self.b.put(f"{self.p}lessons/{lesson['id']}.json", _dump(lesson), "application/json")
            old_slug = existing.get("slug") if existing else None
            if old_slug and (old_slug != lesson["slug"] or lesson["status"] != "published"):
                self.b.delete(f"{self.p}public/lessons/{old_slug}.json")
            if lesson["status"] == "published":
                self.b.put(f"{self.p}public/lessons/{lesson['slug']}.json", _dump(lesson), "application/json")
            self._write_index(others + [lesson])
            return lesson

    def delete(self, lesson_id: str) -> bool:
        with self._lock:
            lesson = self.get(lesson_id)
            if not lesson:
                return False
            self.b.delete(f"{self.p}lessons/{lesson_id}.json")
            self.b.delete(f"{self.p}public/lessons/{lesson['slug']}.json")
            self._write_index([x for x in self.all() if x["id"] != lesson_id])
            return True

    def _write_index(self, lessons: list[dict[str, Any]]) -> None:
        published = [B.card(x) for x in lessons if x.get("status") == "published"]
        published.sort(key=lambda c: (c["topic"], list(B.LEVELS).index(c["level"]), c["order"], c["published_at"] or ""))
        index = {
            "updated_at": B.now_iso(),
            "topics": [{"k": k, "name": v} for k, v in B.TOPICS.items()],
            "levels": [{"k": k, "name": v} for k, v in B.LEVELS.items()],
            "lessons": published,
        }
        self.b.put(f"{self.p}public/index.json", _dump(index), "application/json")

    # media ---------------------------------------------------------------
    def put_media(self, body: bytes) -> dict[str, Any]:
        ctype = sniff(body)
        if not ctype:
            raise B.InvalidLesson("That file type isn't supported. Use PNG, JPEG, GIF, WebP, MP4, WebM or PDF.")
        limit = MAX_MEDIA_BYTES[ctype.split("/")[0]]
        if len(body) > limit:
            raise B.InvalidLesson(f"That file is over {limit // (1024 * 1024)} MB.")
        key = f"media/{hashlib.sha256(body).hexdigest()[:40]}.{MEDIA_TYPES[ctype]}"
        if self.b.get(self.p + key) is None:
            self.b.put(self.p + key, body, ctype)
        return {"src": key, "type": ctype, "size": len(body)}

    def get_media(self, key: str) -> tuple[bytes, str] | None:
        if not B.MEDIA_RE.match(key or ""):
            return None
        body = self.b.get(self.p + key)
        return (body, EXT_TYPES[key.rsplit(".", 1)[1]]) if body is not None else None


class PublicReader:
    """What the public site reads: published lessons and media, cached in memory."""

    def __init__(self, backend: Backend | None, ttl_s: float = 120, media_cache_bytes: int = 64 * 1024 * 1024) -> None:
        self.b = backend
        self.p = prefix()
        self.ttl = ttl_s
        self._cache: dict[str, tuple[float, Any]] = {}
        self._media: dict[str, tuple[bytes, str]] = {}
        self._media_bytes = 0
        self._media_cap = media_cache_bytes
        self._lock = threading.Lock()

    def _cached(self, key: str) -> Any:
        now = time.time()
        with self._lock:
            hit = self._cache.get(key)
            if hit and now - hit[0] < self.ttl:
                return hit[1]
        value = _json(self.b.get(self.p + key)) if self.b else None
        with self._lock:
            self._cache[key] = (now, value)
        return value

    def index(self) -> dict[str, Any] | None:
        got = self._cached("public/index.json")
        return got if isinstance(got, dict) else None

    def lesson(self, slug: str) -> dict[str, Any] | None:
        if not B.SLUG_RE.match(slug or ""):
            return None
        got = self._cached(f"public/lessons/{slug}.json")
        return got if isinstance(got, dict) and got.get("status") == "published" else None

    def media(self, key: str) -> tuple[bytes, str] | None:
        """Media by its content-hash name (40 hex characters, so names cannot be guessed)."""
        if not B.MEDIA_RE.match(key or "") or not self.b:
            return None
        with self._lock:
            if key in self._media:
                return self._media[key]
        body = self.b.get(self.p + key)
        if body is None:
            return None
        got = (body, EXT_TYPES[key.rsplit(".", 1)[1]])
        with self._lock:
            if len(body) < self._media_cap // 8 and self._media_bytes + len(body) <= self._media_cap:
                self._media[key] = got
                self._media_bytes += len(body)
        return got
