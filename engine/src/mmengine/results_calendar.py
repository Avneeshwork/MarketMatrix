"""Results calendar from exchange announcements only (owner, 2026-11-22: no estimates).

Source: the board-meeting intimations NSE publishes, which EulerLab captures
every evening from NSE's board-meetings feed into `board_meetings.jsonl`
(read-only here, under MM_EULERLAB_DATA or ~/EulerLab/data/derived). Only
meetings whose purpose is financial results are kept. A company with no
announced meeting does not appear.

Status of each row:
- "upcoming": the meeting date is today or later.
- "reported": the meeting was in the last `recent_days` days and our copy of
  the company's results already holds the quarter it was meant to approve.
- "held": the meeting was in the last `recent_days` days, results not yet in
  our copy.

BSE intimations are not collected yet, so every row says NSE.
"""

from __future__ import annotations

import json
import os
import re
from collections.abc import Mapping
from datetime import date, timedelta
from pathlib import Path
from typing import Any

ENV_VAR = "MM_EULERLAB_DATA"
NOTE = "Board meetings announced on NSE to approve financial results."
_QUARTER = re.compile(r"(?:quarter|period|half year|year)\s+ended\s+([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})", re.I)
_MONTHS = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}


def source() -> Path:
    value = os.environ.get(ENV_VAR, "").strip()
    return (Path(value).expanduser() if value else Path.home() / "EulerLab" / "data" / "derived") / "board_meetings.jsonl"


def period_of(purpose: str) -> str | None:
    """'... for the quarter ended September 30, 2026' -> '2026-09'."""
    m = _QUARTER.search(purpose or "")
    if not m:
        return None
    month = _MONTHS.get(m.group(1)[:3].lower())
    return f"{m.group(3)}-{month:02d}" if month else None


def clean_purpose(purpose: str) -> str:
    text = re.split(r"\s*\|\s*Meeting Date", purpose or "")[0].strip()
    return text[:160] or "Financial results"


def build(latest: Mapping[str, str], path: Path | None = None, today: date | None = None,
          symbols: set[str] | None = None, recent_days: int = 7, ahead_days: int = 45) -> dict[str, Any]:
    """`latest`: symbol -> latest quarter held in our results copy (YYYY-MM)."""
    path = path or source()
    today = today or date.today()
    if not path.exists():
        return {"available": False, "reason": "no board-meeting file", "rows": [], "note": NOTE}
    start, end = (today - timedelta(days=recent_days)).isoformat(), (today + timedelta(days=ahead_days)).isoformat()
    best: dict[tuple[str, str], dict[str, Any]] = {}
    known = ""
    for line in path.read_text(encoding="utf-8").splitlines():
        try:
            r = json.loads(line)
        except ValueError:
            continue
        known = max(known, str(r.get("knowledge_time", ""))[:10])
        sym, day = str(r.get("symbol") or "").strip(), str(r.get("meeting") or "")[:10]
        if not sym or not r.get("results") or not (start <= day <= end) or (symbols is not None and sym not in symbols):
            continue
        announced = str(r.get("knowledge_time", ""))[:10]
        prev = best.get((sym, day))
        if prev is None or announced > prev["announced"]:
            purpose = str(r.get("purpose") or "")
            q = period_of(purpose)
            if day >= today.isoformat():
                status = "upcoming"
            else:
                held = latest.get(sym)
                status = "reported" if held and (q is None or held >= q) and held >= _quarter_before(day) else "held"
            best[(sym, day)] = {"s": sym, "day": day, "purpose": clean_purpose(purpose), "exchange": "NSE",
                                "announced": announced, "status": status, **({"q": q} if q else {})}
    rows = sorted(best.values(), key=lambda x: (x["day"], x["s"]))
    return {"available": bool(rows), "rows": rows, "known_until": known, "note": NOTE,
            "upcoming": sum(1 for x in rows if x["status"] == "upcoming"),
            "reported": sum(1 for x in rows if x["status"] == "reported")}


def _quarter_before(day: str) -> str:
    """The quarter a meeting on `day` most likely approves (the last quarter ended before it), as YYYY-MM."""
    d = date.fromisoformat(day)
    q_month = ((d.month - 1) // 3) * 3  # 0, 3, 6, 9
    y = d.year if q_month else d.year - 1
    return f"{y}-{(q_month or 12):02d}"


def latest_quarters(pages: Mapping[str, Mapping[str, Any]]) -> dict[str, str]:
    """symbol -> latest quarter end held, from the company page payloads."""
    out = {}
    for sym, page in pages.items():
        periods = (page.get("quarters") or {}).get("periods") or []
        if periods:
            out[sym] = periods[-1]
    return out
