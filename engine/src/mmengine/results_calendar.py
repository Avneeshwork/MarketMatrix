"""Estimated results dates, from when each company's past results appeared in our data.

No exchange calendar is used. `tools/first_seen.py` finds, for each company and
recent quarter, the two snapshot dates between which that quarter's numbers
first appeared in EulerLab's Screener copies. The gap from quarter end gives a
company's usual reporting lag; the next quarter's window is its quarter end
plus that lag. Without a dated quarter the window is the typical one, 30 to 45
days after quarter end (45 to 60 for the March quarter, which has a longer
SEBI deadline). Every row says which basis it used. Nothing here is a confirmed
date; the site labels it "Estimated from past reporting dates".
"""

from __future__ import annotations

import calendar
import json
from collections.abc import Mapping
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from mmengine.paths import data_path

FIRST_SEEN = data_path("cache/screener/_first_seen.json")
MIN_WIDTH = 5  # days; a window narrower than this is widened around its middle
NOTE = "Estimated from past reporting dates, not a confirmed date."
DUE_SPAN = 14  # days over which a company past its usual window is expected
STALE_DAYS = 3  # a copy older than this may predate the results


def quarter_after(q: date) -> date:
    """The quarter end three months after `q` (a quarter end)."""
    m = q.month + 3
    y = q.year + (m - 1) // 12
    m = (m - 1) % 12 + 1
    return date(y, m, calendar.monthrange(y, m)[1])


def last_quarter_end(today: date) -> date:
    """The most recent quarter end strictly before `today`."""
    q = date(today.year, ((today.month - 1) // 3) * 3 + 1, 1) - timedelta(days=1)
    return q


def deadline_days(q: date) -> int:
    return 60 if q.month == 3 else 45


def lags(seen: Mapping[str, list[str]]) -> list[tuple[int, int, bool]]:
    """[(earliest lag, latest lag, is March quarter)] in days after quarter end."""
    out = []
    for q, (before, first) in seen.items():
        qd = date.fromisoformat(q)
        lo = (date.fromisoformat(before) - qd).days + 1
        hi = (date.fromisoformat(first) - qd).days
        if 0 < hi <= 120 and lo <= hi:
            out.append((max(1, lo), hi, qd.month == 3))
    return out


def window(next_q: date, past: list[tuple[int, int, bool]]) -> tuple[date, date, str]:
    """Expected first and last day for `next_q`'s results, and the basis used."""
    march = next_q.month == 3
    same = [p for p in past if p[2] == march]
    use = same or past
    if use:
        lo = min(p[0] for p in use)
        hi = max(p[1] for p in use)
        if march and not same:  # a June/Sept/Dec habit, moved to the longer March deadline
            lo, hi = lo + 15, hi + 15
        lo, hi = min(lo, deadline_days(next_q)), min(hi, deadline_days(next_q) + 10)
        basis = "past"
    else:
        lo, hi = (45, 60) if march else (30, 45)
        basis = "typical"
    if hi - lo < MIN_WIDTH:
        mid = (lo + hi) / 2
        lo, hi = round(mid - MIN_WIDTH / 2), round(mid + MIN_WIDTH / 2)
    return next_q + timedelta(days=lo), next_q + timedelta(days=hi), basis


def build(latest: Mapping[str, str], first_seen: Mapping[str, Mapping[str, list[str]]] | None = None, today: date | None = None,
          copy_dates: Mapping[str, str] | None = None) -> dict[str, Any]:
    """`latest`: symbol -> latest quarter end held (YYYY-MM-DD or YYYY-MM).
    `copy_dates`: symbol -> date of the Screener copy that `latest` came from.

    A company whose next quarter is past its deadline but missing from our copy
    is a straggler, not overdue: it is due any day, in the next two weeks. If
    our copy is more than a few days old it may simply have reported since, and
    the row says so."""
    today = today or date.today()
    if first_seen is None:
        try:
            first_seen = json.loads(FIRST_SEEN.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            first_seen = {}
    copy_dates = copy_dates or {}
    season = last_quarter_end(today)  # the quarter whose results are being (or were just) reported
    rows, skipped = [], 0
    for sym, last in latest.items():
        y, m = int(last[:4]), int(last[5:7])
        last_q = date(y, m, calendar.monthrange(y, m)[1])
        next_q = quarter_after(last_q)
        if next_q < season:
            skipped += 1  # two or more quarters missing: a gap in our data, not a late filer
            continue
        lo, hi, basis = window(next_q, lags(first_seen.get(sym, {})))
        row: dict[str, Any] = {"s": sym, "q": next_q.isoformat()[:7], "basis": basis}
        if hi < today:
            # past its usual window and not in our copy: due now, spread over the coming fortnight
            copied = copy_dates.get(sym)
            stale = bool(copied) and (today - date.fromisoformat(copied)).days > STALE_DAYS
            row.update({"from": (today + timedelta(days=1)).isoformat(), "to": (today + timedelta(days=DUE_SPAN)).isoformat(), "due": True,
                        **({"stale": True, "copied": copied} if stale else {})})
        else:
            row.update({"from": max(lo, today).isoformat(), "to": hi.isoformat()})
        rows.append(row)
    rows.sort(key=lambda r: (r["from"], r["s"]))
    return {
        "available": bool(rows),
        "rows": rows,
        "dated": sum(1 for r in rows if r["basis"] == "past"),
        "due": sum(1 for r in rows if r.get("due")),
        "skipped_old_data": skipped,
        "note": NOTE,
    }


def latest_quarters(pages: Mapping[str, Mapping[str, Any]]) -> dict[str, str]:
    """symbol -> latest quarter end, from the company page payloads."""
    out = {}
    for sym, page in pages.items():
        periods = (page.get("quarters") or {}).get("periods") or []
        if periods:
            out[sym] = periods[-1]
    return out


def load_first_seen(path: Path = FIRST_SEEN) -> dict[str, Any]:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def copy_dates(path: Path = data_path("cache/screener/_fetched.json")) -> dict[str, str]:
    """symbol -> fetch date of the Screener copy we hold (written by tools/sync_fundamentals.py)."""
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
