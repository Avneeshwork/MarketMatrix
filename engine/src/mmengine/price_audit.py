"""Price integrity audit: every stock's adjusted series, every build.

After bonuses, splits, rights and demergers are applied, a one-day move beyond
±20% should be rare and explainable. For each one the audit says why:

- "corporate action": NSE lists a non-dividend action within 3 days, yet the
  jump is still there, so the adjustment is missing or wrong (the build fixes
  bonus, split, rights and demerger; anything left here needs a look).
- "exchange re-based": NSE's previous close on that day differs from our prior
  close by more than 2%, i.e. NSE adjusted and we did not.
- "double adjustment": two opposite jumps within 3 days whose product is ~1.
- "genuine": no action, NSE's previous close matches ours. Results, news,
  circuits. Kept as they are, listed for review.

It also flags data problems without changing anything: zero or negative closes,
suspended stretches (same close with no volume for 5+ sessions) and gaps of
more than 10 sessions while listed.

A Nifty 500 stock with a "corporate action", "exchange re-based" or "double
adjustment" jump over 40% stops the build from publishing: a broken chart for
a large company is worse than yesterday's data.
"""

from __future__ import annotations

import math
from collections.abc import Iterable, Mapping, Sequence
from datetime import date
from typing import Any

JUMP = 0.20
BLOCKING_JUMP = 0.40
UNEXPLAINED = ("corporate action", "exchange re-based", "double adjustment")


def jumps(days: Sequence[date], closes: Sequence[float], threshold: float = JUMP) -> list[tuple[int, float]]:
    """(index, change) for each one-day move beyond the threshold, skipping missing days."""
    out, prev_i = [], None
    for i, c in enumerate(closes):
        if c is None or not math.isfinite(c) or c <= 0:
            continue
        if prev_i is not None:
            ch = c / closes[prev_i] - 1
            if abs(ch) > threshold:
                out.append((i, ch))
        prev_i = i
    return out


def classify(symbol: str, day: date, rebase: float | None, actions: Mapping[str, Sequence[tuple[date, str]]]) -> str:
    """`rebase` is NSE's previous close over our raw previous close on that day (1.0 when NSE did not re-base)."""
    for d, kind in actions.get(symbol, ()):
        if abs((d - day).days) <= 3 and kind != "dividend":
            return "corporate action"
    if rebase and abs(rebase - 1) > 0.02:
        return "exchange re-based"
    return "genuine"


def audit_series(symbol: str, days: Sequence[date], closes: Sequence[float], volumes: Sequence[float] | None,
                 prev_nse: Mapping[date, float], actions: Mapping[str, Sequence[tuple[date, str]]]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    found = jumps(days, closes)
    for n, (i, ch) in enumerate(found):
        kind = classify(symbol, days[i], prev_nse.get(days[i]), actions)
        if n + 1 < len(found):
            j, ch2 = found[n + 1]
            if (days[j] - days[i]).days <= 3 and ch * ch2 < 0 and abs((1 + ch) * (1 + ch2) - 1) < 0.05:
                kind = "double adjustment"
        rows.append({"symbol": symbol, "day": days[i].isoformat(), "change": round(ch * 100, 1), "issue": "one-day move", "class": kind})
    # data problems, reported only
    for i, c in enumerate(closes):
        if c is not None and math.isfinite(c) and c <= 0:
            rows.append({"symbol": symbol, "day": days[i].isoformat(), "issue": "zero or negative close", "class": "data"})
    if volumes is not None:
        run = 0
        for i in range(1, len(closes)):
            same = closes[i] is not None and closes[i] == closes[i - 1] and not volumes[i]
            run = run + 1 if same else 0
            if run == 5:
                rows.append({"symbol": symbol, "day": days[i].isoformat(), "issue": "suspended (no volume, same close)", "class": "data"})
    present = [i for i, c in enumerate(closes) if c is not None and math.isfinite(c)]
    for a, b in zip(present, present[1:]):
        if b - a > 10:
            rows.append({"symbol": symbol, "day": days[b].isoformat(), "issue": f"gap of {b - a - 1} sessions", "class": "data"})
    return rows


def run(grid: Any, volumes: Mapping[str, Mapping[date, float]], prev_nse: Mapping[str, Mapping[date, float]],
        actions: Mapping[str, Sequence[tuple[date, str]]], nifty500: Iterable[str], joined: Sequence[tuple[str, str]] = ()) -> dict[str, Any]:
    """Audit every column of the price grid. Returns the report and whether publishing is blocked."""
    report: list[dict[str, Any]] = []
    for j, symbol in enumerate(grid.symbols):
        col = [None if math.isnan(v) else float(v) for v in grid.close[:, j]]
        vol = volumes.get(symbol)
        report += audit_series(symbol, grid.days, col, [vol.get(d, 0.0) for d in grid.days] if vol else None,
                               prev_nse.get(symbol, {}), actions)
    big = set(nifty500)
    blocking = [r for r in report if r.get("class") in UNEXPLAINED and r["symbol"] in big and abs(r.get("change", 0)) > BLOCKING_JUMP * 100]
    counts: dict[str, int] = {}
    for r in report:
        counts[r["class"]] = counts.get(r["class"], 0) + 1
    return {"rows": report, "counts": counts, "blocking": blocking,
            "joined": [{"from": a, "to": b} for a, b in joined]}
