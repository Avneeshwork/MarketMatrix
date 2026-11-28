"""One option chain and its daily history, as the site shows them.

Ported from EulerLab's `/api/options/chain` and `/api/options/history`
handlers: the same parity-fitted forward, Black-76 implied vol, Greeks, max
pain, put-call ratio, gamma exposure and smile. Reads end-of-day F&O
bhavcopies from the landing folder or the read-only bucket.
"""

from __future__ import annotations

import datetime as dt
from decimal import Decimal
from typing import Any

from mmengine.ingest import landing_reader
from mmengine.master.derivatives import Right
from mmengine.options import analytics
from mmengine.options.arbitrage import (
    implied_forward_and_discount,
    implied_forward_at_unit_discount,
)
from mmengine.options.chain import build_chains, quotes_from_fo_bhavcopy
from mmengine.options.history import history_point
from mmengine.options.iv import implied_vol, years_to_expiry

FO_PATTERN = "**/*_udiff.zip"


def _day_of(path: str) -> str:
    return path.rsplit("/", 1)[-1].split("_")[0]


def fo_days(limit: int = 400) -> list[tuple[str, str]]:
    """(day, landing-relative path) of landed F&O bhavcopies, newest first."""
    # the current listing, not a saved one: the build ran on a listing saved at 20 Nov and missed
    # four landed F&O days (2026-11-28). stale_ok is for screens only.
    found = landing_reader.available("fo", FO_PATTERN)
    by_day = {_day_of(p): p for p in found}
    return [(d, by_day[d]) for d in sorted(by_day, reverse=True)[:limit]]


def chain_forward(
    fitted: tuple[float, float] | None, future_price: float | None, unit_forward: float | None = None
) -> tuple[float | None, float, str]:
    if fitted is not None and fitted[1] > 1.0 and unit_forward is not None:
        return unit_forward, 1.0, "put-call parity with the discount at 1"
    if fitted is not None and fitted[1] <= 1.0:
        return fitted[0], fitted[1], "fitted from put-call parity"
    if future_price is not None:
        return future_price, 1.0, "the exact-expiry future"
    return None, 1.0, "unavailable"


def chain_payload(
    underlying: str, day: str, path: str, *, summary: bool = False, near: int = 20
) -> dict[str, Any]:
    """The chain for one day. `near` keeps that many strikes each side of the
    money: the public site never serves a whole chain."""
    try:
        payload = landing_reader.read(path, cache=False)
        trade_day = dt.date.fromisoformat(day)
        chains = build_chains(quotes_from_fo_bhavcopy(payload, underlying), trade_day)
    except Exception as exc:  # one unreadable day must not stop the build
        return {"ok": False, "error": f"{type(exc).__name__}"}
    mine = sorted((c for c in chains if c.underlying.upper() == underlying.upper()), key=lambda c: c.expiry)
    if not mine:
        return {"ok": False, "error": f"no chain for {underlying}"}
    chain = next((c for c in mine if c.expiry > trade_day), mine[0])
    fitted = implied_forward_and_discount(chain, traded_only=True)
    forward, discount, source = chain_forward(
        fitted,
        chain.future.price if chain.future is not None else None,
        implied_forward_at_unit_discount(chain, traded_only=True),
    )
    days_out = max((chain.expiry - trade_day).days, 0)
    tenor = years_to_expiry(days_out)
    atm = analytics.atm_strike(chain.strikes, forward or 0.0)

    def vol(quote: Any, right: Right, at: Decimal) -> float | None:
        if quote is None or forward is None or tenor <= 0 or quote.price <= 0:
            return None
        try:
            return implied_vol(
                price=quote.price, forward=forward, strike=float(at), years=tenor, discount=discount, right=right
            )
        except Exception:
            return None

    rows: list[dict[str, Any]] = []
    for strike in chain.strikes:
        if summary and (atm is None or float(strike) != float(atm)):
            continue
        call, put = chain.calls.get(strike), chain.puts.get(strike)
        rows.append(
            {
                "strike": float(strike),
                "call_price": call.price if call else None,
                "call_oi": call.open_interest if call else None,
                "call_volume": call.volume if call else None,
                "call_traded": bool(call and call.traded),
                "lot_size": (call.lot_size if call else None) or (put.lot_size if put else None),
                "call_iv": vol(call, Right.CALL, strike),
                "put_price": put.price if put else None,
                "put_oi": put.open_interest if put else None,
                "put_volume": put.volume if put else None,
                "put_traded": bool(put and put.traded),
                "put_iv": vol(put, Right.PUT, strike),
            }
        )
    pain = analytics.max_pain(chain)
    ratio = analytics.put_call_ratio(chain)
    head = {
        "ok": True,
        "underlying": chain.underlying,
        "day": day,
        "expiry": chain.expiry.isoformat(),
        "days_to_expiry": days_out,
        "forward": forward,
        "atm_strike": atm,
    }
    if summary:
        return {
            **head,
            "strikes": rows,
            "max_pain": {"strike": pain.strike} if pain else None,
            "put_call_ratio": {"by_open_interest": ratio.by_open_interest},
        }
    enriched = analytics.enrich(chain, forward=forward or 0.0, discount=discount, years=tenor)
    gamma = analytics.gamma_exposure(enriched, forward=forward or 0.0)
    curve = analytics.smile(enriched, forward=forward or 0.0)
    for row, er in zip(rows, enriched, strict=False):
        cg, pg = er.call_greeks, er.put_greeks
        row["call_delta"] = cg.delta if cg else None
        row["call_gamma"] = cg.gamma if cg else None
        row["call_vega"] = cg.vega if cg else None
        row["call_theta"] = cg.theta / 365.0 if cg else None
        row["put_delta"] = pg.delta if pg else None
        row["put_gamma"] = pg.gamma if pg else None
        row["put_vega"] = pg.vega if pg else None
        row["put_theta"] = pg.theta / 365.0 if pg else None
    if atm is not None and near > 0:
        index = min(range(len(rows)), key=lambda i: abs(rows[i]["strike"] - atm)) if rows else 0
        rows = rows[max(0, index - near) : index + near + 1]
        lo, hi = (rows[0]["strike"], rows[-1]["strike"]) if rows else (0.0, 0.0)
    else:
        lo, hi = float("-inf"), float("inf")
    return {
        **head,
        "expiries": [c.expiry.isoformat() for c in mine],
        "forward_source": source,
        "discount": discount,
        "strikes": rows,
        "max_pain": {"strike": pain.strike, "payout": pain.payout, "curve": [p for p in pain.curve if lo <= p[0] <= hi]}
        if pain
        else None,
        "put_call_ratio": {
            "by_open_interest": ratio.by_open_interest,
            "by_volume": ratio.by_volume,
            "call_open_interest": ratio.call_open_interest,
            "put_open_interest": ratio.put_open_interest,
            "call_volume": ratio.call_volume,
            "put_volume": ratio.put_volume,
        },
        "gamma": {
            "total": gamma.total,
            "flip": gamma.flip,
            "convention": gamma.convention,
            "points": [{"strike": p.strike, "exposure": p.gamma_exposure} for p in gamma.points if lo <= p.strike <= hi],
        },
        "smile": [
            {"strike": p.strike, "moneyness": p.moneyness, "call_iv": p.call_iv, "put_iv": p.put_iv}
            for p in curve
            if lo <= p.strike <= hi
        ],
    }


def history(underlying: str, days: list[tuple[str, str]]) -> dict[str, Any]:
    """ATM straddle, IV, PCR and max pain per day, oldest first."""
    points: list[dict[str, Any]] = []
    skipped: list[str] = []
    for day, path in sorted(days):
        point = history_point(chain_payload(underlying, day, path, summary=True))
        if point is None:
            skipped.append(day)
        else:
            points.append(point)
    if not points:
        return {"ok": False, "error": f"no priced at-the-money straddle for {underlying}", "skipped": skipped}
    return {"ok": True, "underlying": underlying.upper(), "points": points, "skipped": skipped}


def context(hist: dict[str, Any]) -> dict[str, Any]:
    """The options card on the market page: now against five sessions ago."""
    points = (hist.get("points") or [])[-6:]
    if not hist.get("ok") or not points:
        return {"available": False, "reason": str(hist.get("error") or "no options history")}
    now, then = points[-1], points[0]
    return {
        "available": True,
        "as_of": now.get("day"),
        "expiry": now.get("expiry"),
        "days_to_expiry": now.get("days_to_expiry"),
        "spot_forward": now.get("forward"),
        "pcr_oi": now.get("pcr_oi"),
        "pcr_oi_before": then.get("pcr_oi"),
        "max_pain": now.get("max_pain"),
        "atm_iv": now.get("atm_iv"),
        "atm_iv_before": then.get("atm_iv"),
        "straddle": now.get("straddle"),
        "since": then.get("day"),
    }


def term_chains(underlying: str, day: str, path: str, *, expiries: int = 4, near: int = 20) -> dict[str, Any]:
    """Compact chains for the next few expiries, for the strategy builder's multi-expiry legs.

    Each expiry carries its forward, discount, days left, lot size and, for the
    `near` strikes each side of the money, the close price and implied vol of
    the call and the put. Nothing else: the builder needs prices and vols."""
    try:
        payload = landing_reader.read(path, cache=False)
        trade_day = dt.date.fromisoformat(day)
        chains = build_chains(quotes_from_fo_bhavcopy(payload, underlying), trade_day)
    except Exception as exc:  # one unreadable day must not stop the build
        return {"ok": False, "error": f"{type(exc).__name__}"}
    mine = sorted((c for c in chains if c.underlying.upper() == underlying.upper() and c.expiry > trade_day), key=lambda c: c.expiry)
    terms = []
    for chain in mine[:expiries]:
        fitted = implied_forward_and_discount(chain, traded_only=True)
        forward, discount, _ = chain_forward(
            fitted, chain.future.price if chain.future is not None else None, implied_forward_at_unit_discount(chain, traded_only=True)
        )
        if not forward:
            continue
        days_out = max((chain.expiry - trade_day).days, 0)
        tenor = years_to_expiry(days_out)
        atm = analytics.atm_strike(chain.strikes, forward)

        def vol(quote: Any, right: Right, at: Decimal) -> float | None:
            if quote is None or tenor <= 0 or quote.price <= 0:
                return None
            try:
                return implied_vol(price=quote.price, forward=forward, strike=float(at), years=tenor, discount=discount, right=right)
            except Exception:
                return None

        strikes = list(chain.strikes)
        if atm is not None and strikes:
            i = min(range(len(strikes)), key=lambda k: abs(float(strikes[k]) - float(atm)))
            strikes = strikes[max(0, i - near) : i + near + 1]
        rows, lot = [], None
        for strike in strikes:
            call, put = chain.calls.get(strike), chain.puts.get(strike)
            lot = lot or (call.lot_size if call else None) or (put.lot_size if put else None)
            rows.append([float(strike), call.price if call else None, vol(call, Right.CALL, strike), put.price if put else None, vol(put, Right.PUT, strike)])
        terms.append({"expiry": chain.expiry.isoformat(), "days": days_out, "forward": forward, "discount": discount,
                      "atm": float(atm) if atm is not None else None, "lot": lot, "rows": rows})
    return {"ok": bool(terms), "underlying": underlying, "day": day, "columns": ["strike", "call_price", "call_iv", "put_price", "put_iv"], "terms": terms}
