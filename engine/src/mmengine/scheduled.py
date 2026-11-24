"""Scheduled runs for InsideMarket (launchd calls this; see tools/launchd/).

    python -m mmengine.scheduled news   # news only: NewsData.io, PIB, GDELT (company searches at 20:00 only)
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
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from mmengine import statestore

LOCK = "state/run.lock"
LOCK_STALE_S = 3 * 3600
LOCK_WAIT_S = 75 * 60
# owner, 2026-11-24: news at 07, 09, 11, 13, 15, 17 and 20 IST; the full build at 19:30 on weekdays.
# Market headlines, PIB and GDELT every run (~6 NewsData credits); the 30 company searches only at 20:00.
NEWS_SLOTS = ((7, 0), (9, 0), (11, 0), (13, 0), (15, 0), (17, 0), (20, 0))
FULL_SLOT = (19, 30)
COMPANY_SLOT = (20, 0)
CATCH_UP_GAP = timedelta(minutes=30)


def slots(day: datetime) -> list[tuple[datetime, str]]:
    out = [(day.replace(hour=h, minute=m, second=0, microsecond=0), "news") for h, m in NEWS_SLOTS]
    if day.weekday() < 5:
        out.append((day.replace(hour=FULL_SLOT[0], minute=FULL_SLOT[1], second=0, microsecond=0), "full"))
    return sorted(out)


def plan(kind: str, now: datetime) -> tuple[bool, bool]:
    """(run?, company searches?) for a run starting at `now` (local time, IST).
    A run launchd starts late (the Mac was asleep) is skipped when the next run is under 30 minutes away."""
    everything = slots(now - timedelta(days=1)) + slots(now) + slots(now + timedelta(days=1))
    past = [t for t, k in everything if t <= now + timedelta(minutes=1) and k == kind]
    upcoming = [t for t, _ in everything if t > now + timedelta(minutes=1)]
    slot = max(past) if past else now
    late = now - slot > timedelta(minutes=10)
    if late and upcoming and min(upcoming) - now < CATCH_UP_GAP:
        return False, False
    return True, kind == "news" and (slot.hour, slot.minute) == COMPANY_SLOT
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


def run(kind: str, store: statestore.Store | None = None, now: datetime | None = None) -> int:
    import os

    go, companies = plan(kind, now or datetime.now())
    if not go:
        print(f"InsideMarket {kind}: started late and the next run is under 30 minutes away; skipping")
        return 0
    os.environ["MM_NEWS_COMPANIES"] = "1" if companies else "0"
    store = store or statestore.BucketStore()
    token = take_lock(store, kind)
    waited = 0
    while token is None and waited < LOCK_WAIT_S:  # e.g. 20:00 news while the 19:30 build is still going
        time.sleep(60)
        waited += 60
        token = take_lock(store, kind)
    if token is None:
        print(f"InsideMarket {kind}: another run still holds the lock after {waited // 60} minutes; skipping")
        return 0
    try:
        if kind == "news":
            def work(root: Path) -> None:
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
