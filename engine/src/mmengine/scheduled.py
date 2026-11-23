"""Scheduled runs for InsideMarket (launchd calls this; see tools/launchd/).

    python -m mmengine.scheduled news   # news only: NewsData.io, PIB, GDELT (~36 NewsData credits)
    python -m mmengine.scheduled full   # the whole build, after NSE's end-of-day files

Every run builds in a temporary folder and uploads to eulerdata/insidemarket/
(statestore); nothing stays on this Mac. Output goes to stdout only.

Two runs never overlap: a run takes a lock object in the bucket
(insidemarket/state/run.lock) and skips if another run holds one younger than
LOCK_STALE_S. A lock older than that is treated as left behind by a crash.
"""

from __future__ import annotations

import json
import subprocess
import sys
import time
import uuid
from pathlib import Path
from typing import Any

from mmengine import statestore

LOCK = "state/run.lock"
LOCK_STALE_S = 3 * 3600
ROOT = Path(__file__).resolve().parents[3]  # the InsideMarket folder


def _read_lock(store: statestore.Store) -> dict[str, Any] | None:
    try:
        return json.loads(store.get(LOCK))
    except Exception:
        return None


def take_lock(store: statestore.Store, kind: str, now: float | None = None) -> str | None:
    """A token if this run now holds the lock, None if another live run does."""
    now = time.time() if now is None else now
    held = _read_lock(store)
    if held and now - float(held.get("t", 0)) < LOCK_STALE_S:
        return None
    token = uuid.uuid4().hex
    store.put(LOCK, json.dumps({"token": token, "kind": kind, "t": now}).encode())
    time.sleep(0 if isinstance(store, statestore.MemoryStore) else 3)
    mine = _read_lock(store)
    return token if mine and mine.get("token") == token else None  # lost a race: the other run goes ahead


def release_lock(store: statestore.Store, token: str) -> None:
    held = _read_lock(store)
    if held and held.get("token") == token:
        store.delete(LOCK)


def run(kind: str, store: statestore.Store | None = None) -> int:
    store = store or statestore.BucketStore()
    token = take_lock(store, kind)
    if token is None:
        print(f"InsideMarket {kind}: another run holds the lock; skipping")
        return 0
    try:
        if kind == "news":
            def work(root: Path) -> None:
                import os
                env = {**os.environ, "MM_DATA_DIR": str(root)}
                subprocess.run([sys.executable, "-m", "mmengine.build_site", "--news-only"], check=True, cwd=ROOT, env=env)
        else:
            sys.path.insert(0, str(ROOT))
            import serve  # the same build ./run.sh does

            work = serve.run_build
        result = statestore.build_in_memory(store, work)
        print(f"InsideMarket {kind}: done {result}")
        return 0
    finally:
        release_lock(store, token)


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if args not in (["news"], ["full"]):
        print(__doc__)
        return 2
    from mmengine.env import load_env

    load_env()
    return run(args[0])


if __name__ == "__main__":
    sys.exit(main())
