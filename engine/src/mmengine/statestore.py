"""InsideMarket keeps nothing on this machine's disk (owner's rule, 2026-11-22).

Everything the build produces lives in its own folder of the existing bucket
(owner, 2026-11-22: "make new folder in same db"), `eulerdata/insidemarket/`:

- `state/...` is the rolling state a build needs next time: the derived tables
  (cash prices, delivery, index history, FII/DII), the Screener copies, the
  results-timing history, the PIB store and the GDELT cache, and the landing
  indexes. It mirrors `data/` minus `public/`.
- `public/...` is what the site shows, served from memory.

A build runs in a temporary folder that is always deleted, even on error:
pull `state/` into it, build there (the engine's paths follow `MM_DATA_DIR`),
then push back only the files that changed, and the public files.

Settings, from the environment only (the owner puts them in `.env`):

    MM_STORE_KEY_ID, MM_STORE_APP_KEY   a read-write key for that folder; unset, the
                                         MM_B2_* key already in .env is used
    MM_STORE_BUCKET                      default eulerdata
    MM_STORE_PREFIX                      default insidemarket/
    MM_STORE_ENDPOINT                    default https://s3.us-west-004.backblazeb2.com

Writes and deletes are refused outside insidemarket/ whichever key is used.
"""

from __future__ import annotations

import argparse
import contextlib
import hashlib
import os
import shutil
import sys
import tempfile
from collections.abc import Iterator, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

STATE, PUBLIC = "state/", "public/"
ALLOWED_ROOT = "insidemarket/"  # the only part of the shared bucket this code may change


class ForbiddenKey(PermissionError):
    """A write or delete outside insidemarket/ (EulerLab's nse/ and everything else is off limits)."""


def guard(full_key: str) -> str:
    if not full_key.startswith(ALLOWED_ROOT) or ".." in full_key.split("/"):
        raise ForbiddenKey(f"refusing to change {full_key!r}: InsideMarket may only write under {ALLOWED_ROOT}")
    return full_key
STATE_DIRS = ("derived", "cache", "landing")  # under the data folder; `public` goes to PUBLIC
WARNING = ("WARNING: MM_STORE_* is not set, so InsideMarket still keeps its data on this Mac under data/. "
           "Create a Backblaze key limited to eulerdata/insidemarket/, add it to .env as MM_STORE_KEY_ID and MM_STORE_APP_KEY, then run ./run.sh --migrate.")


class Store(Protocol):
    def put(self, key: str, body: bytes) -> None: ...
    def get(self, key: str) -> bytes: ...
    def listing(self, prefix: str) -> dict[str, tuple[int, str]]: ...  # key -> (size, md5 hex)
    def delete(self, key: str) -> None: ...


@dataclass(frozen=True)
class StoreConfig:
    bucket: str
    endpoint_url: str
    prefix: str = "insidemarket/"


def _keys() -> tuple[str, str]:
    """MM_STORE_* if set; otherwise the bucket key already in .env (MM_B2_*), as the owner chose on
    2026-11-22. That key can write the whole bucket, so every write and delete goes through `guard`."""
    kid, app = os.environ.get("MM_STORE_KEY_ID", "").strip(), os.environ.get("MM_STORE_APP_KEY", "").strip()
    if kid and app:
        return kid, app
    return os.environ.get("MM_B2_KEY_ID", "").strip(), os.environ.get("MM_B2_APP_KEY", "").strip()


def configured() -> bool:
    return all(_keys())


def config_from_env() -> StoreConfig:
    prefix = os.environ.get("MM_STORE_PREFIX", "insidemarket/").strip().strip("/")
    return StoreConfig(
        bucket=os.environ.get("MM_STORE_BUCKET", "").strip() or "eulerdata",
        endpoint_url=os.environ.get("MM_STORE_ENDPOINT", "").strip() or os.environ.get("MM_B2_ENDPOINT", "").strip() or "https://s3.us-west-004.backblazeb2.com",
        prefix=prefix + "/" if prefix else "",
    )


class BucketStore:
    """The private InsideMarket bucket (S3 API). Keys never leave this object."""

    def __init__(self, config: StoreConfig | None = None, client: Any = None) -> None:
        self.config = config or config_from_env()
        guard(self.config.prefix + "x")  # the configured folder itself must be inside insidemarket/
        if client is not None:
            self._s3 = client
            return
        import boto3
        from botocore.config import Config

        self._s3 = boto3.client(
            "s3",
            endpoint_url=self.config.endpoint_url,
            aws_access_key_id=_keys()[0],
            aws_secret_access_key=_keys()[1],
            # fail fast and retry: this Mac's connection stalls now and then, and a 300 s wait per attempt
            # turned one stall into a 35-60 minute hang that killed the run (2026-11-28)
            config=Config(connect_timeout=10, read_timeout=60, retries={"max_attempts": 10, "mode": "adaptive"}),
        )

    # every key lives under the store's own folder, e.g. eulerdata/insidemarket/
    def put(self, key: str, body: bytes) -> None:
        self._s3.put_object(Bucket=self.config.bucket, Key=guard(self.config.prefix + key), Body=body)

    def get(self, key: str) -> bytes:
        return self._s3.get_object(Bucket=self.config.bucket, Key=self.config.prefix + key)["Body"].read()

    def listing(self, prefix: str) -> dict[str, tuple[int, str]]:
        out: dict[str, tuple[int, str]] = {}
        cut = len(self.config.prefix)
        for page in self._s3.get_paginator("list_objects_v2").paginate(Bucket=self.config.bucket, Prefix=self.config.prefix + prefix):
            for obj in page.get("Contents", []):
                out[obj["Key"][cut:]] = (int(obj["Size"]), str(obj.get("ETag", "")).strip('"'))
        return out

    def delete(self, key: str) -> None:
        self._s3.delete_object(Bucket=self.config.bucket, Key=guard(self.config.prefix + key))


class MemoryStore:
    """A bucket in a dict, for tests."""

    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}
        self.puts = 0

    def put(self, key: str, body: bytes) -> None:
        self.objects[key] = bytes(body)
        self.puts += 1

    def get(self, key: str) -> bytes:
        return self.objects[key]

    def listing(self, prefix: str) -> dict[str, tuple[int, str]]:
        return {k: (len(v), md5(v)) for k, v in self.objects.items() if k.startswith(prefix)}

    def delete(self, key: str) -> None:
        self.objects.pop(key, None)


def md5(body: bytes) -> str:
    return hashlib.md5(body, usedforsecurity=False).hexdigest()


def _key_for(rel: str) -> str:
    """data-folder relative path -> bucket key."""
    head, _, rest = rel.partition("/")
    return (PUBLIC + rest) if head == "public" else (STATE + rel)


def _local_files(root: Path) -> Iterator[tuple[str, Path]]:
    for top in (*STATE_DIRS, "public"):
        base = root / top
        if base.is_dir():
            for path in sorted(base.rglob("*")):
                if path.is_file() and not path.name.endswith(".part"):
                    yield path.relative_to(root).as_posix(), path


STATE_BUNDLE, PUBLIC_BUNDLE = STATE + "bundle.tar.gz", PUBLIC + "bundle.tar.gz"
"""Two objects instead of ~6,500: reading thousands of small files from the bucket
one by one took minutes, a single compressed bundle takes seconds."""


def _bundle(root: Path, tops: tuple[str, ...]) -> bytes:
    """A deterministic tar.gz of the files under `tops` (paths relative to `root`)."""
    import gzip
    import io
    import tarfile

    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w", format=tarfile.PAX_FORMAT) as tar:
        for rel, path in _local_files(root):
            if rel.split("/", 1)[0] not in tops:
                continue
            body = path.read_bytes()
            info = tarfile.TarInfo(rel)
            info.size, info.mtime, info.mode = len(body), 0, 0o644
            tar.addfile(info, io.BytesIO(body))
    return gzip.compress(raw.getvalue(), compresslevel=6, mtime=0)


def _unbundle(blob: bytes) -> dict[str, bytes]:
    """rel path -> bytes; refuses absolute paths and '..' (a bundle can never write outside the folder)."""
    import io
    import tarfile

    out = {}
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as tar:
        for m in tar.getmembers():
            if not m.isfile() or m.name.startswith("/") or ".." in m.name.split("/"):
                continue
            f = tar.extractfile(m)
            if f is not None:
                out[m.name] = f.read()
    return out


def _bundle_bytes_dropping(blob: bytes, rel: str) -> bytes:  # for tests: a bundle with one file missing
    import gzip
    import io
    import tarfile

    files = {k: v for k, v in _unbundle(blob).items() if k != rel}
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w") as tar:
        for name, body in files.items():
            info = tarfile.TarInfo(name)
            info.size = len(body)
            tar.addfile(info, io.BytesIO(body))
    return gzip.compress(raw.getvalue())


def _get_or_none(store: Store, key: str) -> bytes | None:
    """The object, or None only when it does not exist. A failed read raises (after retries):
    an empty answer must never be mistaken for "nothing there", or a build would start from
    scratch and the site would serve empty pages."""
    if key not in store.listing(key):
        return None
    last: Exception | None = None
    for attempt in range(4):
        try:
            return store.get(key)
        except Exception as exc:  # slow links time out on the bigger bundle
            last = exc
            import time
            time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"could not read {key} from the bucket: {type(last).__name__}")


def pull_state(store: Store, root: Path) -> int:
    """Unpack `state/bundle.tar.gz` (and the last public files, which some steps fall back on
    when a source fails, e.g. the news) into `root`, a temporary folder. Returns state files."""
    n = 0
    for key in (STATE_BUNDLE, PUBLIC_BUNDLE):
        blob = _get_or_none(store, key)
        if blob is None:
            continue
        files = _unbundle(blob)
        for rel, body in files.items():
            target = root / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(body)
        if key == STATE_BUNDLE:
            n = len(files)
    return n


def push(store: Store, root: Path) -> dict[str, int]:
    """Upload the state and public bundles if they changed."""
    held = {**store.listing(STATE_BUNDLE), **store.listing(PUBLIC_BUNDLE)}
    sent = same = 0
    for key, tops in ((STATE_BUNDLE, STATE_DIRS), (PUBLIC_BUNDLE, ("public",))):
        blob = _bundle(root, tops)
        if held.get(key, (None, None))[1] == md5(blob):
            same += 1
            continue
        store.put(key, blob)
        sent += 1
    return {"uploaded": sent, "unchanged": same}


def verify(store: Store, root: Path) -> list[str]:
    """Local files missing from, or different in, the bucket bundles (empty = all good)."""
    inside: dict[str, bytes] = {}
    for key in (STATE_BUNDLE, PUBLIC_BUNDLE):
        blob = _get_or_none(store, key)
        if blob is not None:
            inside.update(_unbundle(blob))
    return [rel for rel, path in _local_files(root) if md5(inside.get(rel, b"\0missing")) != md5(path.read_bytes())]


def load_public(store: Store) -> dict[str, bytes]:
    """Every public file, into memory: name (without public/ and .json) -> bytes."""
    blob = _get_or_none(store, PUBLIC_BUNDLE)
    files = _unbundle(blob) if blob else {}
    return {rel[len("public/"):-len(".json")]: body for rel, body in files.items() if rel.endswith(".json")}


@contextlib.contextmanager
def workspace() -> Iterator[Path]:
    """A temporary data folder for one build, always removed afterwards."""
    tmp = Path(tempfile.mkdtemp(prefix="insidemarket-build-"))
    old = os.environ.get("MM_DATA_DIR")
    os.environ["MM_DATA_DIR"] = str(tmp)
    try:
        yield tmp
    finally:
        if old is None:
            os.environ.pop("MM_DATA_DIR", None)
        else:
            os.environ["MM_DATA_DIR"] = old
        shutil.rmtree(tmp, ignore_errors=True)


def build_in_memory(store: Store, run_build: Any) -> dict[str, Any]:
    """Pull state, build in a temp folder, push changes back. `run_build(root)` does the work."""
    with workspace() as root:
        pulled = pull_state(store, root)
        run_build(root)
        kept = sum(1 for rel, _ in _local_files(root) if rel.split("/", 1)[0] in STATE_DIRS)
        if pulled and kept < 0.9 * pulled:
            # never replace good state with a gutted folder (e.g. the temp folder was removed mid-build)
            raise RuntimeError(f"build left {kept} state files of {pulled} pulled; not uploading")
        pushed = push(store, root)
    return {"pulled": pulled, **pushed}


def inventory(root: Path) -> list[tuple[str, int, int]]:
    """(folder, files, bytes) for each top-level folder the build writes."""
    rows = []
    for top in (*STATE_DIRS, "public"):
        files = [p for p in (root / top).rglob("*") if p.is_file()] if (root / top).is_dir() else []
        rows.append((top, len(files), sum(p.stat().st_size for p in files)))
    return rows


def migrate(store: Store, root: Path, *, delete_local: bool = False, out: Any = sys.stdout) -> int:
    """Upload today's local data, verify every file, and only then (if asked) delete the local copies."""
    for top, files, size in inventory(root):
        print(f"  {top:8} {files:6,} files {size / 1e6:8.1f} MB", file=out)
    result = push(store, root)
    print(f"uploaded {result['uploaded']:,}, already there {result['unchanged']:,}", file=out)
    bad = verify(store, root)
    if bad:
        print(f"NOT deleting anything: {len(bad)} files did not verify, e.g. {bad[:5]}", file=out)
        return 1
    print("all files verified in the bucket", file=out)
    if not delete_local:
        print("local data kept; rerun with --delete-local to remove it", file=out)
        return 0
    for rel, path in list(_local_files(root)):
        path.unlink()
    for top in (*STATE_DIRS, "public"):
        shutil.rmtree(root / top, ignore_errors=True)
    print("local data deleted", file=out)
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="InsideMarket's private bucket")
    sub = parser.add_subparsers(dest="cmd", required=True)
    m = sub.add_parser("migrate", help="upload data/ to the bucket and verify it")
    m.add_argument("--delete-local", action="store_true", help="after a full verify, delete data/ contents")
    sub.add_parser("inventory", help="what is on this disk now")
    args = parser.parse_args(argv)
    from mmengine.env import load_env
    from mmengine.paths import data_dir

    load_env()
    root = data_dir()
    if args.cmd == "inventory":
        for top, files, size in inventory(root):
            print(f"{top:8} {files:6,} files {size / 1e6:8.1f} MB")
        return 0
    if not configured():
        print(WARNING)
        return 2
    return migrate(BucketStore(), root, delete_local=args.delete_local)


if __name__ == "__main__":
    raise SystemExit(main())
