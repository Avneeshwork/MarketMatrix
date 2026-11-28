"""`python -m mmengine.build_site`: Backblaze (or local landing) -> the site's JSON.

Reads the end-of-day files EulerLab lands in the bucket, builds every number
the site shows, and writes them under `data/public/` with an `updated_at`
stamp. Incremental: a day already read is never downloaded again, so a nightly
run fetches only the new session's files.

B2's free tier allows 2,500 downloads a day across the whole account, and
EulerLab's own nightly run uses part of that. The first run here therefore
reads a bounded window (about two years of cash and index files); later runs
add one day each.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys
import time
from collections.abc import Iterable, Mapping, Sequence
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

import numpy as np

from mmengine import companies, company_pages, market_context, news, price_audit, results_calendar, market_history, market_pulse, market_reports, publish
from mmengine.features.panel import PanelRow
from mmengine.ingest import fii_dii_cash, landing_reader
from mmengine.ingest.landing import Landing
from mmengine.options import site as options_site
from mmengine.paths import data_path
from mmengine.quality.sources import bars_from_bhavcopy

CASH_RECENT = data_path("derived/cash_recent.jsonl")
MANIFEST_TREES = ("nse", "fii_dii", "nse_reports")
CASH_SESSIONS = int(os.environ.get("MM_CASH_SESSIONS", "520"))
OPTION_UNDERLYINGS = ("NIFTY", "BANKNIFTY")
OPTION_HISTORY_DAYS = 30
STOCK_SERIES_MIN_TURNOVER = 1e7  # ₹1 crore a day median: smaller names get no chart file


def log(message: str) -> None:
    print(f"[{datetime.now().strftime('%H:%M:%S')}] {message}", flush=True)


# --- manifests ---------------------------------------------------------------------


def refresh_manifests(trees: Iterable[str] = MANIFEST_TREES) -> None:
    """Each tree's manifest, fresh from the bucket (the local copy otherwise)."""
    if not landing_reader.cloud_enabled():
        log("bucket not configured or MM_NO_CLOUD=1: using local landing files only")
        return
    from mmengine import storage

    store, _ = storage.store_and_config()
    for tree in trees:
        relative = f"{tree}/manifest.jsonl"
        try:
            body = store.get(landing_reader.remote_key(relative))
        except Exception as exc:
            if tree != "nse":
                log(f"manifest {relative}: not read ({type(exc).__name__})")
                continue
            # The NSE manifest is not uploaded with the files: list them instead.
            body = listed_manifest(store, storage.store_and_config()[1].prefix)
            log(f"manifest {relative}: not in the bucket ({type(exc).__name__}); built from a listing")
        target = landing_reader.LANDING_ROOT / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(body)
        log(f"manifest {relative}: {body.count(b'\n'):,} entries")


NSE_SEGMENTS = ("cm", "indices", "delivery", "participant_oi")
"""The NSE segments the site reads by trade date; F&O is listed on its own."""

_LANDED = re.compile(r"^(?P<day>\d{4}-\d{2}-\d{2})_(?P<fmt>[a-z]+)\.[A-Za-z0-9]+$")


def manifest_rows(keys: Iterable[str], prefix: str) -> list[dict[str, str]]:
    """Manifest rows (segment, trade date, path) for landed NSE files, from
    bucket keys such as `nse/cm/2026/11/2026-11-20_udiff.zip`. Anything that
    is not a dated landed file is left out."""
    latest: dict[tuple[str, str], dict[str, str]] = {}
    for key in keys:
        if not key.startswith(prefix):
            continue
        path = key[len(prefix) :]
        segment, _, rest = path.partition("/")
        match = _LANDED.match(rest.rsplit("/", 1)[-1])
        if segment not in NSE_SEGMENTS or not match:
            continue
        latest[(segment, match["day"])] = {
            "segment": segment,
            "trade_date": match["day"],
            "path": path,
            "file_format": match["fmt"],
        }
    return [latest[k] for k in sorted(latest)]


def listed_manifest(store: Any, prefix: str) -> bytes:
    keys: list[str] = []
    for segment in NSE_SEGMENTS:
        keys.extend(store.list_sizes(f"{prefix}{segment}/"))
    return b"".join(json.dumps(row).encode() + b"\n" for row in manifest_rows(keys, prefix))


def read_fresh(relative: str) -> bytes:
    """Bytes of one landed file, without keeping a raw copy on disk."""
    return landing_reader.read(relative, cache=False)


# --- recent cash sessions ------------------------------------------------------------


def _cash_entries(limit: int) -> list[tuple[str, str]]:
    latest: dict[str, str] = {}
    manifest = landing_reader.LANDING_ROOT / "nse" / "manifest.jsonl"
    if not manifest.exists():
        return []
    for line in manifest.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        if row.get("segment") == "cm":
            latest[row["trade_date"]] = row["path"]
    days = sorted(latest)[-limit:]
    return [(d, latest[d]) for d in days]


def _held_days(path: Path) -> set[str]:
    if not path.exists():
        return set()
    out: set[str] = set()
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            try:
                out.add(json.loads(line)["d"])
            except (ValueError, KeyError):
                continue
    return out


def extend_cash(limit: int = CASH_SESSIONS) -> int:
    """Append the cash bhavcopy days not yet held: symbol, ISIN, close, previous
    close, volume and turnover per stock. Returns days added."""
    wanted = [(d, p) for d, p in _cash_entries(limit) if d not in _held_days(CASH_RECENT)]
    if not wanted:
        return 0
    CASH_RECENT.parent.mkdir(parents=True, exist_ok=True)

    def fetch(item: tuple[str, str]) -> tuple[str, bytes | None]:
        day, path = item
        try:
            return day, read_fresh(f"nse/{path}")
        except Exception:
            return day, None

    added = 0
    missed: list[str] = []
    with CASH_RECENT.open("a", encoding="utf-8") as handle, ThreadPoolExecutor(max_workers=6) as pool:
        for day, payload in pool.map(fetch, wanted):
            if payload is None:
                missed.append(day)
                continue
            rows = [
                [b.symbol, b.isin, round(b.close, 4), b.prev_close, b.volume, b.turnover or 0.0]
                for b in bars_from_bhavcopy(payload, date.fromisoformat(day))
            ]
            handle.write(json.dumps({"d": day, "r": rows}, separators=(",", ":")) + "\n")
            added += 1
            if added % 50 == 0:
                log(f"cash: {added}/{len(wanted)} days")
    if missed:
        log(f"cash: {len(missed)} day(s) not reachable, tried again next run ({missed[0]} .. {missed[-1]})")
    return added


RIGHTS: dict[str, list[tuple[date, int, int, float, float]]] = {}
"""symbol -> rights issues (ex-date, new, held, premium, face value), filled by corp_action_factors."""
AUDIT_INPUT: dict[str, Any] = {}
"""What load_cash saw, for the price audit: NSE's previous closes, volumes, action kinds, joined symbols."""


def action_kinds(rows: Iterable[Mapping[str, Any]], since: date) -> dict[str, list[tuple[date, str]]]:
    """symbol -> [(ex-date, kind)] for every parsed corporate action (dividends included, marked as such)."""
    from mmengine.corp_actions.parse import parse_rows

    acts, _ = parse_rows([dict(r) for r in rows])
    out: dict[str, list[tuple[date, str]]] = {}
    for act in acts:
        if act.ex_date >= since:
            for comp in act.components:
                out.setdefault(act.symbol or act.isin, []).append((act.ex_date, comp.kind.value))
    return out


def rights_factor(cum: float, new: int, held: int, premium: float, face: float) -> float | None:
    """cum / theoretical ex-rights price; None when the issue is priced at or above market."""
    issue = face + premium
    if cum <= 0 or issue >= cum:
        return None
    terp = (held * cum + new * issue) / (held + new)
    return cum / terp


def corp_action_factors(rows: Iterable[Mapping[str, Any]], since: date) -> dict[str, list[tuple[date, float]]]:
    """Symbol -> [(ex-date, factor)] for bonuses and splits from NSE's corporate-actions feed.

    Keyed by symbol, not ISIN: a bonus can come with a new ISIN (HDFC Bank's feed
    row says INE040A01018, its bhavcopy rows after the bonus INE040A01034).

    NSE's UDiFF bhavcopy does not always carry an adjusted previous close on the
    ex-date (HDFC Bank's 1:1 bonus on 26 Aug 2025 shows the old close), so the
    close-to-prev-close check alone misses real bonuses. The feed names them.
    Duplicate rows (the feed repeats some) count once; a bonus and a split on
    the same day (Bajaj Finance, 16 Jun 2025) multiply."""
    from mmengine.corp_actions.parse import parse_rows

    actions, _ = parse_rows([dict(r) for r in rows])
    seen: set[tuple[str, date, str]] = set()
    out: dict[str, list[tuple[date, float]]] = {}
    for act in actions:
        if act.ex_date < since:
            continue
        for comp in act.components:
            mult = comp.bonus_split_multiplier
            key = (act.symbol or act.isin, act.ex_date, comp.raw.lower())
            if mult and mult > 0 and abs(mult - 1) > 1e-9 and key not in seen:
                seen.add(key)
                out.setdefault(act.symbol or act.isin, []).append((act.ex_date, mult))
    for act in actions:  # demergers: the ratio is not in the subject, the price gap is measured later
        if act.ex_date >= since and any(c.kind.value == "demerger" for c in act.components):
            out.setdefault(act.symbol or act.isin, []).append((act.ex_date, float("nan")))
    rights: dict[str, list[tuple[date, float]]] = {}
    for act in actions:  # rights: priced against the close before the ex-date, in load_cash
        for comp in act.components:
            if act.ex_date >= since and comp.kind.value == "rights" and comp.ratio_new and comp.ratio_held and comp.rights_premium is not None:
                key = (act.symbol or act.isin, act.ex_date, comp.raw.lower())
                if key not in seen:
                    seen.add(key)
                    RIGHTS.setdefault(act.symbol or act.isin, []).append(
                        (act.ex_date, comp.ratio_new, comp.ratio_held, comp.rights_premium, act.face_value or 0.0))
    del rights
    merged: dict[str, list[tuple[date, float]]] = {}
    for isin, events in out.items():
        by_day: dict[date, float] = {}
        for day, mult in events:
            if mult != mult:  # demerger marker (NaN): keep it unless a bonus/split already sits on that day
                by_day.setdefault(day, mult)
            else:
                by_day[day] = (by_day[day] if day in by_day and by_day[day] == by_day[day] else 1.0) * mult
        merged[isin] = sorted(by_day.items())
    return merged


def merge_feed(found: Sequence[tuple[date, float]], feed: Sequence[tuple[date, float]], window: int = 5) -> list[tuple[date, float]]:
    """Price-detected re-basings plus the feed's events. The feed wins: a price
    detection within `window` days of a feed event is the same event seen on the
    first day the stock traded after the ex-date (Ujaas Energy's 2:1 bonus, ex
    10 Oct 2025, first traded 13 Oct), so it is dropped rather than applied twice."""
    keep = [e for e in found if not any(abs((e[0] - d).days) <= window for d, _ in feed)]
    return sorted(keep + list(feed))


def fetch_corp_actions(since: date) -> list[dict[str, Any]]:
    """The yearly NSE corporate-actions files covering `since` onwards, read into memory."""
    if not landing_reader.cloud_enabled():
        return []
    from mmengine import storage

    config = storage.config_from_env()
    # the yearly files are several MB; the default 30 s read timeout failed on a slow line
    store = storage.ReadOnlyStore(config, read_timeout_s=240)
    keys = sorted(store.list_sizes(f"{config.prefix}corp_actions/"))
    wanted = [k for k in keys if k.split("/")[-1][:4] >= str(since.year)]
    rows: list[dict[str, Any]] = []
    for key in wanted:
        data = None
        for attempt in range(3):
            try:
                data = json.loads(store.get(key))
                break
            except Exception as exc:
                log(f"corporate actions {key}: try {attempt + 1} failed ({type(exc).__name__})")
                time.sleep(5 * (attempt + 1))
        if data is None:
            raise RuntimeError(f"corporate actions {key} could not be read; prices would be left unadjusted")
        if isinstance(data, list):
            rows.extend(r for r in data if isinstance(r, dict))
    return rows


def load_cash(limit: int = CASH_SESSIONS) -> tuple[list[PanelRow], dict[str, list[tuple[date, float]]]]:
    """Panel rows for the last `limit` sessions, and split/bonus factors found
    where a day's previous close differs from the prior day's close."""
    days: dict[str, list[list[Any]]] = {}
    if CASH_RECENT.exists():
        with CASH_RECENT.open(encoding="utf-8") as handle:
            for line in handle:
                try:
                    item = json.loads(line)
                except ValueError:
                    continue
                days[item["d"]] = item["r"]
    ordered = sorted(days)[-limit:]
    rows: list[PanelRow] = []
    last_close: dict[str, float] = {}
    actions: dict[str, list[tuple[date, float]]] = {}
    # a renamed stock keeps its ISIN: join its old and new symbols under the latest one
    latest_symbol: dict[str, str] = {}
    for d in ordered:
        for symbol, isin, *_ in days[d]:
            latest_symbol[isin or symbol] = symbol
    joined = sorted({(symbol, latest_symbol[isin or symbol]) for d in ordered for symbol, isin, *_ in days[d] if latest_symbol[isin or symbol] != symbol})
    prev_nse: dict[str, dict[date, float]] = {}
    last_by_symbol: dict[str, float] = {}
    volumes: dict[str, dict[date, float]] = {}
    for d in ordered:
        day = date.fromisoformat(d)
        for symbol, isin, close, prev, volume, turnover in days[d]:
            key = isin or symbol
            symbol = latest_symbol[key]
            rows.append(PanelRow(day=day, symbol=symbol, close=close, volume=volume, turnover=turnover, isin=key))
            if key not in last_close and symbol in last_by_symbol:
                # same symbol, new ISIN (CCAvenue's 10:1 consolidation, Oct 2026): continue from the old close
                last_close[key] = last_by_symbol[symbol]
            before_raw = last_close.get(key)
            if prev and before_raw:
                prev_nse.setdefault(symbol, {})[day] = prev / before_raw  # 1.0 unless NSE re-based that day
            volumes.setdefault(symbol, {})[day] = volume
            before = last_close.get(key)
            if before and prev and prev > 0:
                factor = before / prev
                if abs(factor - 1.0) > 0.02:  # a split, bonus or similar re-basing
                    actions.setdefault(key, []).append((day, factor))
            last_close[key] = close
            last_by_symbol[symbol] = close
    if ordered:
        saved = data_path("derived/corp_factors.json")
        kinds: dict[str, list[tuple[date, str]]] = {}
        RIGHTS.clear()
        try:
            raw_actions = fetch_corp_actions(date.fromisoformat(ordered[0]))
            feed = corp_action_factors(raw_actions, date.fromisoformat(ordered[0]))
            kinds = action_kinds(raw_actions, date.fromisoformat(ordered[0]))
            saved.parent.mkdir(parents=True, exist_ok=True)
            saved.write_text(json.dumps({k: [[d.isoformat(), m] for d, m in v] for k, v in feed.items()}), encoding="utf-8")
        except Exception as exc:
            # never block a build: reuse the last good factors kept in the state
            try:
                feed = {k: [(date.fromisoformat(d), float(m)) for d, m in v] for k, v in json.loads(saved.read_text(encoding="utf-8")).items()}
                log(f"WARNING corporate actions not read ({type(exc).__name__}); using the last good factors")
            except (OSError, ValueError):
                feed = {}
                log(f"WARNING corporate actions not read ({type(exc).__name__}) and no saved factors; prices unadjusted this build")
        key_of = {row.symbol: row.isin for row in rows}  # the instrument key the grid uses (latest ISIN)
        closes: dict[str, dict[date, float]] = {}
        for row in rows:
            closes.setdefault(row.symbol, {})[row.day] = row.close
        for symbol, events in feed.items():
            key = key_of.get(symbol)
            if key is None:
                continue
            fixed = []
            for day, mult in events:
                if mult == mult:
                    fixed.append((day, mult))
                    continue
                # demerger: take the gap from the last close before the ex-date to the ex-date close.
                # This treats that day's whole move as the demerger, the usual approximation without NSE's ratio.
                c = closes.get(symbol, {})
                before = [d for d in c if d < day]
                if before and day in c and c[day] > 0:
                    gap = c[max(before)] / c[day]
                    if gap > 1.05:
                        fixed.append((day, gap))
            events = fixed
            actions[key] = merge_feed(actions.get(key, []), events)
        n_rights = 0
        for symbol, issues in RIGHTS.items():
            key = key_of.get(symbol)
            c = closes.get(symbol, {})
            for day, new, held, premium, face in issues:
                before = [d for d in c if d < day]
                factor = rights_factor(c[max(before)], new, held, premium, face) if before else None
                if key and factor and factor > 1.005 and day not in {d for d, _ in actions.get(key, [])}:
                    actions.setdefault(key, []).append((day, factor))
                    actions[key].sort()
                    n_rights += 1
        log(f"corporate actions: {sum(len(v) for v in feed.values()):,} bonus/split/demerger events, {n_rights} rights issues; {len(joined)} renamed symbols joined")
        AUDIT_INPUT.update(prev=prev_nse, volumes=volumes, kinds=kinds, joined=joined)
    return rows, actions


# --- per-stock numbers ---------------------------------------------------------------


def _ret(column: np.ndarray, sessions: int) -> float | None:
    valid = column[~np.isnan(column)]
    if len(valid) <= sessions:
        return None
    now, then = valid[-1], valid[-1 - sessions]
    return round(float(now / then - 1.0) * 100, 2) if then > 0 else None


def stock_table(grid: market_context.PriceGrid, delivery: Mapping[str, float]) -> list[dict[str, Any]]:
    out = []
    last = len(grid.days) - 1
    for j, symbol in enumerate(grid.symbols):
        col = grid.close[:, j]
        if math.isnan(col[last]):
            continue  # did not trade on the last session
        year = col[-252:]
        valid = year[~np.isnan(year)]
        ma50 = np.nanmean(col[-50:]) if np.count_nonzero(~np.isnan(col[-50:])) >= 40 else math.nan
        ma200 = np.nanmean(col[-200:]) if np.count_nonzero(~np.isnan(col[-200:])) >= 160 else math.nan
        turnover = np.median(grid.turnover[-20:, j])
        out.append(
            {
                "s": symbol,
                "c": round(float(col[last]), 2),
                "d1": _ret(col, 1),
                "w1": _ret(col, 5),
                "m1": _ret(col, 21),
                "m3": _ret(col, 63),
                "y1": _ret(col, 252),
                "hi": round(float(valid.max()), 2) if len(valid) else None,
                "lo": round(float(valid.min()), 2) if len(valid) else None,
                "a50": None if math.isnan(ma50) else bool(col[last] > ma50),
                "a200": None if math.isnan(ma200) else bool(col[last] > ma200),
                "to": round(float(turnover) / 1e7, 2),  # ₹ crore, median of 20 sessions
                "dl": delivery.get(symbol),
            }
        )
    out.sort(key=lambda r: -r["to"])
    return out


def stock_series(grid: market_context.PriceGrid, table: Sequence[Mapping[str, Any]]) -> dict[str, dict[str, Any]]:
    """Adjusted daily closes for each liquid stock, for its company page."""
    column = {s: j for j, s in enumerate(grid.symbols)}
    out = {}
    for row in table:
        if row["to"] * 1e7 < STOCK_SERIES_MIN_TURNOVER:
            continue
        col = grid.close[:, column[row["s"]]]
        points = [[d.isoformat(), round(float(v), 2)] for d, v in zip(grid.days, col, strict=True) if not math.isnan(v)]
        out[row["s"]] = {"symbol": row["s"], "points": points}
    return out


# --- the build -----------------------------------------------------------------------


NEWS_WATCH = 30  # largest companies whose news volume GDELT is asked about each build (one request each, 15 s apart)


def _old(name: str) -> dict[str, Any] | None:
    """The last published copy of a public file, to fall back on."""
    try:
        return json.loads((publish.PUBLIC_DIR / f"{name}.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def build(out: Path | None = None, *, skip_download: bool = False) -> dict[str, Any]:
    started = time.monotonic()
    out = out or publish.PUBLIC_DIR
    stamp = publish.now_ist()
    written: list[str] = []

    def put(name: str, payload: Mapping[str, Any]) -> None:
        publish.write(name, {**payload, "updated_at": stamp}, allow=payload.keys(), root=out)
        written.append(name)

    def section(label: str, make: Any) -> dict[str, Any]:
        try:
            return make()
        except Exception as exc:  # one broken input never blanks the rest
            log(f"{label}: unavailable ({type(exc).__name__}: {exc})"[:300])
            return {"available": False, "reason": f"{label} could not be built"}

    if not skip_download:
        refresh_manifests()
        log("index history ...")
        added, total = market_history.build_indices()
        log(f"index history: {added:,} days added, {total:,} held")
        added, total = market_history.build_delivery()
        log(f"delivery: {added:,} days added, {total:,} held")
        log("cash sessions ...")
        log(f"cash: {extend_cash():,} days added")

    # Prices, breadth, stocks
    rows, actions = load_cash()
    grid = market_context.price_grid(rows, actions) if rows else None
    breadth = market_context.breadth(grid) if grid is not None and grid.days else {"available": False, "reason": "no cash sessions"}
    latest: dict[str, tuple[float, float | None]] = {}
    if grid is not None and grid.days:
        turnover = market_context.median_turnover(grid.turnover, 20)
        latest = {s: (float(turnover[j]), market_context.column_change(grid.close, j)) for j, s in enumerate(grid.symbols)}
    delivery_days = section("delivery", lambda: market_context.delivery_days())
    delivery_now = dict(delivery_days[-1][1]) if isinstance(delivery_days, list) and delivery_days else {}

    # Indices
    series = market_context.indices()
    strip = section("index strip", lambda: market_context.index_strip(series))
    valuation = section("valuation", lambda: market_context.valuation(series))
    sectors = section("sectors", lambda: market_context.sector_strength(series))

    # Positioning (participant open interest)
    def positioning() -> dict[str, Any]:
        def local(relative: str) -> Path:
            return landing_reader.LANDING_ROOT / "nse" / relative

        def read(relative: str) -> bytes:
            path = local(relative)
            return path.read_bytes() if path.exists() else read_fresh(relative)

        def listing() -> list[str]:
            found = set(landing_reader.available("participant_oi", "**/*.csv"))  # current listing, not a saved one
            root = landing_reader.LANDING_ROOT / "nse"
            found |= {p.relative_to(root).as_posix() for p in (root / "participant_oi").rglob("*.csv")}
            return sorted(found)

        days = market_context.PositionHistory().days(
            listing=listing, read=read, is_local=lambda r: local(r).exists(), background=False
        )
        return market_context.positioning(days)

    positions = section("positioning", positioning)

    # Options
    fo = section("options days", lambda: options_site.fo_days(OPTION_HISTORY_DAYS))
    fo = fo if isinstance(fo, list) else []
    chains: dict[str, dict[str, Any]] = {}
    terms: dict[str, dict[str, Any]] = {}
    histories: dict[str, dict[str, Any]] = {}
    if fo:
        day, path = fo[0]
        for u in OPTION_UNDERLYINGS:
            chains[u] = options_site.chain_payload(u, day, path)
            terms[u] = options_site.term_chains(u, day, path)
            histories[u] = options_site.history(u, fo)
            log(f"options {u}: chain {day} {'ok' if chains[u].get('ok') else chains[u].get('error')}")
    options_ctx = options_site.context(histories.get("NIFTY", {}))
    move = market_pulse.expected_move(options_ctx) if options_ctx.get("available") else None
    if move is not None:
        options_ctx["expected_move"] = move
    pulse = section("pulse", lambda: market_pulse.pulse(series, strip, breadth, positions))
    delivery = section(
        "delivery watch",
        lambda: market_context.delivery_watch(delivery_days, latest) if latest and isinstance(delivery_days, list) else {"available": False, "reason": "no prices"},
    )

    # Flows and filings
    def flows() -> dict[str, Any]:
        tree = landing_reader.LANDING_ROOT / fii_dii_cash.TREE
        fii_dii_cash.rebuild(Landing(tree), read_fresh)
        return fii_dii_cash.summary(fii_dii_cash.rows())

    flow = section("fii/dii", flows)

    def reports() -> dict[str, Any]:
        root = market_reports.LANDING
        return market_reports.summarise(Landing(root), market_reports.reader(root))

    filings = section("deals and filings", reports)

    as_of = grid.days[-1].isoformat() if grid is not None and grid.days else None
    adline: dict[str, Any] = {"available": False}
    if grid is not None and len(grid.days) > 1:
        moves = np.sign(np.diff(grid.close, axis=0))
        net = np.nansum(moves, axis=1)[-252:]
        adline = {"available": True, "days": [d.isoformat() for d in grid.days[1:]][-252:], "net": [int(v) for v in net]}

    # Index closes aligned on one calendar, for the charts.
    wanted = [n for n in (*market_context.STRIP, *market_context.SECTORS) if n in series]
    all_days = sorted({d.day for n in wanted for d in series[n]})[-1260:]
    at = {d: i for i, d in enumerate(all_days)}
    closes: dict[str, list[float | None]] = {}
    for n in wanted:
        col: list[float | None] = [None] * len(all_days)
        for item in series[n]:
            if item.day in at:
                col[at[item.day]] = round(item.close, 2)
        closes[n] = col
    put("indices", {"days": [d.isoformat() for d in all_days], "closes": closes})
    put(
        "context",
        {
            "ok": True,
            "as_of": as_of,
            "pulse": pulse,
            "strip": strip,
            "valuation": valuation,
            "sectors": sectors,
            "breadth": breadth,
            "positioning": positions,
            "options": options_ctx,
            "delivery": delivery,
            "adline": adline,
        },
    )
    put("flows", flow)
    put("reports", filings if isinstance(filings, dict) else {"ok": False})
    for u in OPTION_UNDERLYINGS:
        if u in chains:
            put(f"options/{u}", chains[u])
            put(f"options/{u}-history", histories[u])
            if terms.get(u, {}).get("ok"):
                put(f"options/{u}-terms", terms[u])
    if grid is not None and grid.days:
        table = stock_table(grid, delivery_now)
        put("stocks", {"as_of": as_of, "count": len(table), "rows": table})
        firms = section("companies", lambda: companies.build([r["s"] for r in table]))
        years = firms.pop("history", {}) if isinstance(firms, dict) else {}
        pages = company_pages.merge(company_pages.build([r["s"] for r in table]), years)
        nifty500 = {sym for sym, pg in pages.items() if "Nifty 500" in (pg.get("indices") or [])}
        report = price_audit.run(grid, AUDIT_INPUT.get("volumes", {}), AUDIT_INPUT.get("prev", {}), AUDIT_INPUT.get("kinds", {}),
                                 nifty500, AUDIT_INPUT.get("joined", ()))
        audit_file = data_path("derived/audit/price_audit.json")
        audit_file.parent.mkdir(parents=True, exist_ok=True)
        audit_file.write_text(json.dumps({"built": stamp, **report}), encoding="utf-8")
        log(f"price audit: {report['counts']}, {len(report['joined'])} renamed symbols joined, {len(report['blocking'])} blocking")
        if report["blocking"]:
            raise RuntimeError(f"price audit: unexplained jumps over 40% in Nifty 500 stocks, not publishing: {report['blocking'][:5]}")
        for symbol, page in pages.items():
            fv = (page.get("facts") or {}).get("face_value")
            if fv is not None and isinstance(firms, dict) and symbol in firms.get("rows", {}):
                firms["rows"][symbol]["fv"] = fv
        put("companies", firms)
        def headlines() -> dict[str, Any]:
            if os.environ.get("MM_SKIP_NEWS", "").strip() in ("1", "true", "yes"):
                return _old("news") or {"available": False}  # a quick rebuild: keep last night's news
            rows_by = firms.get("rows", {}) if isinstance(firms, dict) else {}
            watch = news.watchlist({r["s"]: r["c"] for r in table}, rows_by, limit=NEWS_WATCH)
            old = _old("news")
            fresh = news.build(watch, budget=NEWS_WATCH + 12, old=old, all_names={k: v["n"] for k, v in rows_by.items() if v.get("n")})
            return news.merge_last_good(fresh, old)

        nw = section("news", headlines)
        if isinstance(nw, dict) and "official" in nw:
            log(f"news: PIB {len(nw['official'].get('items', []))}, pulse {'ok' if nw['pulse'].get('available') else 'none'}, "
                f"trending {len(nw['trending'].get('items', []))}, companies {len(nw.get('companies', {}))}, GDELT failures {nw.get('gdelt_failed', 0)}, "
                f"NewsData {len(nw.get('headlines', {}).get('items', []))} market + {len(nw.get('headlines', {}).get('companies', {}))} companies ({nw.get('headlines', {}).get('reason') or str(nw.get('headlines', {}).get('credits_used', 0)) + ' credits'})")
            put("news", nw)
        log(f"company pages: {len(pages):,} ({sum(1 for p in pages.values() if 'quarters' in p):,} with quarterly results)")
        for symbol, page in pages.items():
            safe = "".join(ch for ch in symbol if ch.isalnum() or ch in "-_&")
            if safe:
                put(f"fin/{safe}", {"symbol": symbol, **page, "source": companies.SOURCE})
        cal = section("results calendar", lambda: results_calendar.build(results_calendar.latest_quarters(pages), symbols={r["s"] for r in table}))
        if isinstance(cal, dict) and cal.get("available"):
            log(f"results calendar: {cal['upcoming']:,} upcoming board meetings, {cal['reported']:,} reported this week (NSE announcements)")
        put("calendar", cal)
        for symbol, payload in stock_series(grid, table).items():
            safe = "".join(ch for ch in symbol if ch.isalnum() or ch in "-_&")
            if safe:
                put(f"px/{safe}", payload)
    meta = {
        "as_of": as_of,
        "files": len(written) + 1,
        "seconds": round(time.monotonic() - started, 1),
        "source": "NSE end-of-day files, read from the InsideMarket Backblaze bucket",
    }
    put("meta", meta)
    log(f"wrote {len(written)} files to {out} in {meta['seconds']} s (data as of {as_of})")
    return meta


def news_only(out: Path | None = None) -> dict[str, Any]:
    """Refresh just the news (NewsData.io, PIB, GDELT) against the last build's
    stocks and companies. About 36 NewsData credits; run a few times a day."""
    out = out or publish.PUBLIC_DIR
    stocks, firms, old = _old("stocks") or {}, _old("companies") or {}, _old("news")
    rows_by = firms.get("rows", {}) if isinstance(firms, dict) else {}
    table = stocks.get("rows", []) if isinstance(stocks, dict) else []
    if not table or not rows_by:
        raise RuntimeError("no stocks/companies from an earlier build; run the full build first")
    watch = news.watchlist({r["s"]: r["c"] for r in table}, rows_by, limit=NEWS_WATCH)
    fresh = news.build(watch, budget=NEWS_WATCH + 12, old=old, all_names={k: v["n"] for k, v in rows_by.items() if v.get("n")})
    nw = news.merge_last_good(fresh, old)
    publish.write("news", {**nw, "updated_at": publish.now_ist()}, allow=nw.keys(), root=out)
    items = nw.get("headlines", {}).get("items", []) if isinstance(nw, dict) else []
    log(f"news only: NewsData {len(items)} market headlines, newest {max((str(i.get('day') or '') for i in items), default='none')}, "
        f"PIB {len(nw.get('official', {}).get('items', []))}, {nw.get('headlines', {}).get('reason') or str(nw.get('headlines', {}).get('credits_used', 0)) + ' credits'}")
    return nw


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="mmengine.build_site")
    parser.add_argument("--out", type=Path, default=None, help="where to write the public JSON")
    parser.add_argument("--no-download", action="store_true", help="rebuild from what is already held")
    parser.add_argument("--news-only", action="store_true", help="refresh only the news, against the last build")
    args = parser.parse_args(argv)
    from mmengine.env import load_env

    load_env()
    if args.news_only:
        news_only(args.out)
        return 0
    build(args.out, skip_download=args.no_download)
    return 0


if __name__ == "__main__":
    sys.exit(main())
