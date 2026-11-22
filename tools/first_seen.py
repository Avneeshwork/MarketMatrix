"""When did each company's latest quarter first appear in EulerLab's Screener snapshots?

Run with EulerLab's Python (./run.sh does it after the snapshot copy):

    ~/EulerLab/.venv/bin/python tools/first_seen.py

EulerLab fetches each company's Screener page every few days and keeps every
copy. For each company and each recent quarter end, this finds, by binary
search over those copies, the first copy that holds the quarter and the copy
just before it. The results came out between those two dates. Read-only on
EulerLab; writes `data/cache/screener/_first_seen.json` here:

    {"RELIANCE": {"2026-09-30": ["2026-10-12", "2026-10-18"]}, ...}

A quarter already present in a company's oldest copy is skipped: its date is
unknown, not "the oldest copy's date". Answers never change, so reruns only
look at quarters not yet resolved.
"""

from __future__ import annotations

import io
import json
import os
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get("MM_DATA_DIR", HERE / "data")) / "cache" / "screener" / "_first_seen.json"
QUARTERS = ("2026-06-30", "2026-09-30", "2026-12-31", "2027-03-31", "2027-06-30", "2027-09-30")


def main() -> int:
    os.chdir(Path(os.environ.get("MM_EULERLAB_HOME", Path.home() / "EulerLab")).expanduser())
    import pyarrow.parquet as pq

    from eulerlab.ingest import landing_reader
    from eulerlab.paths import data_path

    snaps: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for line in data_path("landing/fundamentals/manifest.jsonl").read_text(encoding="utf-8").splitlines():
        try:
            m = json.loads(line)
        except ValueError:
            continue
        if m.get("symbol") and m.get("path") and m.get("fetch_date"):
            snaps[m["symbol"]].append((m["fetch_date"], m["path"]))
    known = json.loads(OUT.read_text()) if OUT.exists() else {}

    def quarters_in(path: str) -> set[str]:
        body = landing_reader.read("fundamentals/" + path, cache=False)
        rows = pq.read_table(io.BytesIO(body), columns=["section", "period"]).to_pylist()
        return {str(r["period"])[:10] for r in rows if r["section"] == "quarters" and r["period"]}

    def one(sym: str) -> tuple[str, dict[str, list[str]]]:
        copies = sorted(set(snaps[sym]))
        have = dict(known.get(sym, {}))
        try:
            latest = quarters_in(copies[-1][1])
            oldest = quarters_in(copies[0][1])
        except Exception:
            return sym, have
        for q in QUARTERS:
            if q in have or q not in latest or q in oldest:
                continue
            lo, hi = 0, len(copies) - 1  # copies[lo] lacks q, copies[hi] has it
            try:
                while hi - lo > 1:
                    mid = (lo + hi) // 2
                    if q in quarters_in(copies[mid][1]):
                        hi = mid
                    else:
                        lo = mid
            except Exception:
                continue
            have[q] = [copies[lo][0], copies[hi][0]]
        return sym, have

    todo = [s for s in snaps if len(snaps[s]) > 1]
    print(f"{len(todo)} companies with more than one copy", flush=True)
    with ThreadPoolExecutor(max_workers=8) as pool:
        for i, (sym, have) in enumerate(pool.map(one, todo), 1):
            if have:
                known[sym] = have
            if i % 200 == 0:
                print(f"  {i}/{len(todo)}", flush=True)
                OUT.write_text(json.dumps(known))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(known))
    print(f"done: {sum(1 for v in known.values() if v)} companies with at least one dated quarter", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
