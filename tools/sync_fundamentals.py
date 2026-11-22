"""Copy EulerLab's latest Screener snapshot for every company into this repo.

Run with EulerLab's Python, which knows how to read its own bucket:

    ~/EulerLab/.venv/bin/python tools/sync_fundamentals.py

(`./run.sh` does this before each build when it finds EulerLab.)

It reads EulerLab's landing manifest and files (from disk, or from the bucket
when pruned, through EulerLab's own reader with its cache off), and writes
`data/cache/screener/<SYMBOL>.parquet` here. Nothing is written into EulerLab.
Snapshots already copied for the same fetch date are skipped, so a rerun is cheap.
The nightly site build reads these copies; companies without one simply show
fewer sections.
"""

from __future__ import annotations

import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get("MM_DATA_DIR", HERE / "data")) / "cache" / "screener"


def main() -> int:
    # EulerLab resolves its data folder from the working directory.
    os.chdir(Path(os.environ.get("MM_EULERLAB_HOME", Path.home() / "EulerLab")).expanduser())
    from eulerlab.fundamentals.annual import latest_snapshots
    from eulerlab.ingest import landing_reader

    OUT.mkdir(parents=True, exist_ok=True)
    stamp_file = OUT / "_fetched.json"
    stamps: dict[str, str] = json.loads(stamp_file.read_text()) if stamp_file.exists() else {}
    snaps = latest_snapshots()
    todo = [(s, m) for s, m in snaps.items() if stamps.get(s) != m.get("fetch_date") or not (OUT / f"{s}.parquet").exists()]
    print(f"{len(snaps)} companies, {len(todo)} to copy", flush=True)

    def one(item: tuple[str, dict]) -> tuple[str, str | None]:
        sym, meta = item
        try:
            body = landing_reader.read("fundamentals/" + meta["path"], cache=False)
        except Exception as exc:  # one missing file never stops the rest
            return sym, f"{type(exc).__name__}"
        tmp = OUT / f"{sym}.part"
        tmp.write_bytes(body)
        tmp.replace(OUT / f"{sym}.parquet")
        stamps[sym] = meta.get("fetch_date", "")
        return sym, None

    failed = 0
    with ThreadPoolExecutor(max_workers=8) as pool:
        for i, (sym, err) in enumerate(pool.map(one, todo), 1):
            if err:
                failed += 1
            if i % 200 == 0:
                print(f"  {i}/{len(todo)}", flush=True)
                stamp_file.write_text(json.dumps(stamps))
    stamp_file.write_text(json.dumps(stamps))
    print(f"done: {len(todo) - failed} copied, {failed} failed", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
