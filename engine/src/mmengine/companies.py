"""Company names, sectors and yearly fundamentals for every listed stock.

The screener and company pages had real prices but sample names, sectors and
ratios. The owner asked for "real data we have" on 2026-11-21 and said not to
weigh the licensing side, so this reads what EulerLab already holds on the
same Mac:

- `nse_names.json`        symbol -> company name (NSE equity list)
- `sectors.json`          ISIN -> NSE sector / industry (NSE classification)
- `fundamentals_annual.jsonl`  yearly P&L and balance-sheet lines (Screener)
- `company_digest.json`   book value and dividend yield (Screener)

`MM_EULERLAB_DATA` names EulerLab's `data/derived` folder; unset, it is
`~/EulerLab/data/derived`. Missing files leave their fields blank: the build
never fails over them.

Ratios that need today's price (P/E, P/B, market cap, dividend yield) are left
to the page, which has the price. This file carries per-share and yearly
figures only, each from the latest financial year that is known by now
(`known_from` on or before the build date).
"""

from __future__ import annotations

import json
import os
from collections import defaultdict
from collections.abc import Mapping
from datetime import date
from pathlib import Path
from typing import Any

ENV_VAR = "MM_EULERLAB_DATA"
YEARS_SHOWN = 6

SOURCE = "Names: NSE. Sectors: NSE industry classification. Yearly financials: Screener.in, via EulerLab."


def source_dir() -> Path:
    value = os.environ.get(ENV_VAR, "").strip()
    return Path(value).expanduser() if value else Path.home() / "EulerLab" / "data" / "derived"


def _json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _name(raw: str) -> str:
    """'360 ONE WAM LIMITED' -> '360 ONE WAM Ltd'; mixed case is kept as NSE wrote it."""
    text = " ".join(raw.split())
    if text.isupper():
        words = []
        for w in text.split(" "):
            words.append(w if len(w) <= 3 or any(c.isdigit() for c in w) else w.capitalize())
        text = " ".join(words)
    for long, short in ((" Limited", " Ltd"), (" LIMITED", " Ltd")):
        if text.endswith(long):
            text = text[: -len(long)] + short
    return text


def _r(value: float | None, dp: int = 2) -> float | None:
    if value is None:
        return None
    try:
        v = float(value)
    except (TypeError, ValueError):
        return None
    if v != v or v in (float("inf"), float("-inf")):
        return None
    return round(v, dp)


def _cagr(first: float | None, last: float | None, years: int) -> float | None:
    if not first or not last or first <= 0 or last <= 0 or years <= 0:
        return None
    return ((last / first) ** (1 / years) - 1) * 100


def annual_by_symbol(path: Path, today: date) -> dict[str, list[dict[str, Any]]]:
    """Each symbol's yearly rows known by `today`, oldest first, one per year end."""
    out: dict[str, dict[str, dict[str, Any]]] = defaultdict(dict)
    try:
        handle = path.open(encoding="utf-8")
    except OSError:
        return {}
    with handle:
        for line in handle:
            try:
                row = json.loads(line)
            except ValueError:
                continue
            known = str(row.get("known_from") or "")
            if not known or known > today.isoformat():
                continue
            sym, fy = row.get("symbol"), row.get("fy_end")
            if not sym or not fy:
                continue
            prev = out[sym].get(fy)
            if prev is None or str(row.get("fetch_date", "")) >= str(prev.get("fetch_date", "")):
                out[sym][fy] = row
    return {s: [years[k] for k in sorted(years)] for s, years in out.items()}


def company_row(years: list[dict[str, Any]], digest: Mapping[str, Any] | None) -> dict[str, Any]:
    """The compact per-company record the site reads (keys kept short: 2,500 of them ship)."""
    row: dict[str, Any] = {}
    if years:
        v = years[-1].get("values", {})
        eps, np_, sales = v.get("eps"), v.get("net_profit"), v.get("sales")
        eq = (v.get("equity_capital") or 0) + (v.get("reserves") or 0)
        shares = np_ / eps if np_ and eps else None  # crore shares
        row.update(
            fy=years[-1]["fy_end"][:7],
            eps=_r(eps),
            sales=_r(sales, 0),
            np=_r(np_, 0),
            sh=_r(shares, 4),
            bv=_r(eq / shares, 2) if shares and eq else None,
            roe=_r(np_ / eq * 100 if np_ is not None and eq > 0 else None, 1),
            roce=_r(v.get("roce"), 1),
            de=_r(v["borrowings"] / eq if v.get("borrowings") is not None and eq > 0 else None, 2),
            opm=_r((v.get("op_profit") or 0) / sales * 100 if sales else None, 1),
            pay=_r(v.get("payout"), 0),
        )
        if len(years) >= 4:
            old = years[-4].get("values", {})
            row["g3"] = _r(_cagr(old.get("sales"), sales, 3), 1)
            row["p3"] = _r(_cagr(old.get("net_profit"), np_, 3), 1)
        hist = years[-YEARS_SHOWN:]
        row["y"] = [
            [
                h["fy_end"][:7],
                _r(h["values"].get("sales"), 0),
                _r(h["values"].get("op_profit"), 0),
                _r(h["values"].get("net_profit"), 0),
                _r(h["values"].get("eps"), 2),
                _r(h["values"].get("cfo"), 0),
            ]
            for h in hist
        ]
    if digest:
        if digest.get("market_cap") and digest.get("price"):
            # shares from Screener's market cap: net profit / EPS overstates them when
            # minority interests are large (Reliance: +18%).
            row["sh"] = _r(digest["market_cap"] / digest["price"] / 1e7, 4)
        if row.get("bv") is None and digest.get("book_value"):
            row["bv"] = _r(digest.get("book_value"))
        if digest.get("dividend_yield") is not None and digest.get("price"):
            # dividend per share, so the page can recompute yield on today's price
            row["dps"] = _r(digest["dividend_yield"] / 100 * digest["price"], 2)
    return {k: v for k, v in row.items() if v is not None}


def build(symbols: list[str], today: date | None = None, root: Path | None = None) -> dict[str, Any]:
    """`rows` is the screener file; `history` (symbol -> yearly lines) is written one file per company."""
    root = root or source_dir()
    today = today or date.today()
    names = _json(root / "nse_names.json") or {}
    sectors = _json(root / "sectors.json") or {}
    digest = _json(root / "company_digest.json") or {}
    annual = annual_by_symbol(root / "fundamentals_annual.jsonl", today)
    by_sym_sector = {v.get("symbol"): v for v in sectors.values() if isinstance(v, dict) and v.get("symbol")}
    rows: dict[str, Any] = {}
    history: dict[str, list[Any]] = {}
    for sym in symbols:
        rec = company_row(annual.get(sym, []), digest.get(sym))
        if "y" in rec:
            history[sym] = rec.pop("y")
        if sym in names:
            rec["n"] = _name(str(names[sym]))
        sec = by_sym_sector.get(sym) or {}
        d = digest.get(sym) or {}
        if sec.get("sector") or d.get("sector"):
            rec["sec"] = sec.get("sector") or d.get("sector")
        if sec.get("industry") or d.get("industry"):
            rec["ind"] = sec.get("industry") or d.get("industry")
        if rec:
            rows[sym] = rec
    return {
        "available": bool(rows),
        "count": len(rows),
        "with_financials": sum(1 for r in rows.values() if "eps" in r),
        "source": SOURCE,
        "rows": rows,
        "history": history,
    }
