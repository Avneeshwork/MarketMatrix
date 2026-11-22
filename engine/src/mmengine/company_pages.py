"""Everything one company page shows beyond its price: results, balance sheet,
cash flow, ratios, shareholding, index membership, delivery and volume.

Inputs, all local and read-only:

- `data/cache/screener/<SYMBOL>.parquet`: EulerLab's latest Screener snapshot
  for the company, copied here by `tools/sync_fundamentals.py`. One table with
  columns section, row_label, period, value, raw.
- `data/derived/delivery.jsonl`: NSE delivery per session (traded quantity,
  delivered quantity, delivery %), already built for the market pages.

Output: one `fin/<SYMBOL>.json` per company. A company without a snapshot falls
back to the yearly lines in `companies.py`; a section with no rows is left out,
and the page hides it.
"""

from __future__ import annotations

import json
import math
from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import Any

from mmengine.paths import data_path

CACHE = data_path("cache/screener")
DELIVERY = data_path("derived/delivery.jsonl")
DELIVERY_DAYS = 60

# section -> (how many periods to keep, rows to drop)
SECTIONS: dict[str, tuple[int, set[str]]] = {
    "quarters": (12, {"Raw PDF"}),
    "profit-loss": (12, set()),
    "balance-sheet": (12, set()),
    "cash-flow": (12, set()),
    "ratios": (12, set()),
    "shareholding": (12, set()),
}
SHORT = {"CFO/EBITDA": "CFO / EBITDA", "EPS in Rs": "EPS (₹)", "Dividend Payout %": "Dividend payout %", "No. of Shareholders": "Shareholders (count)"}


def _num(value: Any) -> float | None:
    try:
        v = float(value)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(v) or math.isinf(v) else round(v, 2)


def _label(raw: str) -> str:
    text = " ".join(str(raw).split())
    for key, short in SHORT.items():
        if text.startswith(key):
            return short
    return text


def _top_number(raw: str) -> float | None:
    """'₹ 1.00' -> 1.0, '2.66 %' -> 2.66."""
    digits = "".join(ch for ch in str(raw).split("/")[0] if ch.isdigit() or ch in ".-")
    return _num(digits) if digits not in ("", ".", "-") else None


def from_snapshot(records: list[dict[str, Any]]) -> dict[str, Any]:
    """The page payload from one snapshot's rows (dicts with section, row_label, period, value, raw)."""
    by: dict[str, list[dict[str, Any]]] = {}
    for rec in records:
        by.setdefault(str(rec.get("section")), []).append(rec)
    out: dict[str, Any] = {}
    for section, (keep, drop) in SECTIONS.items():
        part = by.get(section, [])
        periods = sorted({str(r["period"]) for r in part if r.get("period")})[-keep:]
        if not periods:
            continue
        at = {p: i for i, p in enumerate(periods)}
        rows: dict[str, list[float | None]] = {}
        for rec in part:
            if rec.get("row_label") in drop or str(rec.get("period")) not in at:
                continue
            rows.setdefault(_label(rec["row_label"]), [None] * len(periods))[at[str(rec["period"])]] = _num(rec.get("value"))
        rows = {k: v for k, v in rows.items() if any(x is not None for x in v)}
        if rows:
            out[section] = {"periods": [p[:7] for p in periods], "rows": [[k, v] for k, v in rows.items()]}
    facts: dict[str, Any] = {}
    for rec in by.get("top_ratios", []):
        if rec.get("row_label") == "Face Value":
            facts["face_value"] = _top_number(rec.get("raw"))
        elif rec.get("row_label") == "Book Value":
            facts["book_value"] = _top_number(rec.get("raw"))
    facts = {k: v for k, v in facts.items() if v is not None}
    if facts:
        out["facts"] = facts
    if by.get("index_membership"):
        out["indices"] = list(dict.fromkeys(str(r.get("raw")) for r in by["index_membership"]))
    if by.get("sector"):
        out["classification"] = [str(r.get("raw")) for r in sorted(by["sector"], key=lambda r: str(r.get("row_label")))]
    return out


def delivery_by_symbol(path: Path = DELIVERY, days: int = DELIVERY_DAYS) -> dict[str, list[list[Any]]]:
    """symbol -> [[day, traded qty, delivered qty, delivery %], ...] over the last `days` sessions."""
    if not path.exists():
        return {}
    lines = path.read_text(encoding="utf-8").splitlines()[-days:]
    out: dict[str, list[list[Any]]] = {}
    for line in lines:
        try:
            rec = json.loads(line)
        except ValueError:
            continue
        day = rec.get("d")
        for sym, vals in (rec.get("stocks") or {}).items():
            if day and isinstance(vals, list) and len(vals) >= 3:
                out.setdefault(sym, []).append([day, vals[0], vals[1], vals[2]])
    return out


def build(symbols: Iterable[str], cache: Path = CACHE, delivery_path: Path = DELIVERY) -> dict[str, dict[str, Any]]:
    """symbol -> page payload, for every symbol with a snapshot or delivery history."""
    try:
        import pyarrow.parquet as pq
    except ImportError:  # pragma: no cover - the engine declares pyarrow
        pq = None
    delivery = delivery_by_symbol(delivery_path)
    pages: dict[str, dict[str, Any]] = {}
    for sym in symbols:
        page: dict[str, Any] = {}
        snap = cache / f"{sym}.parquet"
        if pq is not None and snap.exists():
            try:
                page.update(from_snapshot(pq.read_table(snap).to_pylist()))
            except Exception:  # a broken snapshot costs that company its sections, nothing more
                pass
        if sym in delivery:
            page["delivery"] = delivery[sym]
        if page:
            pages[sym] = page
    return pages


def merge(pages: Mapping[str, dict[str, Any]], yearly: Mapping[str, list[Any]]) -> dict[str, dict[str, Any]]:
    """Add the older yearly lines for companies whose snapshot has no P&L."""
    out = {k: dict(v) for k, v in pages.items()}
    for sym, lines in yearly.items():
        page = out.setdefault(sym, {})
        if "profit-loss" not in page:
            page["years"] = lines
    return out
