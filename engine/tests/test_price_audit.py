from datetime import date, timedelta

import numpy as np

from mmengine import price_audit as pa

D = [date(2026, 1, 1) + timedelta(days=i) for i in range(30)]


def _series(changes):
    c, out = 100.0, []
    for ch in changes:
        c *= 1 + ch
        out.append(c)
    return out


def test_genuine_move_kept_and_listed():
    closes = _series([0] * 10 + [-0.25] + [0] * 19)
    rows = pa.audit_series("X", D, closes, None, {D[10]: 1.0}, {})
    assert [(r["class"], r["change"]) for r in rows] == [("genuine", -25.0)]


def test_unadjusted_corporate_action_is_flagged():
    closes = _series([0] * 10 + [-0.5] + [0] * 19)
    rows = pa.audit_series("X", D, closes, None, {}, {"X": [(D[10], "bonus")]})
    assert rows[0]["class"] == "corporate action"


def test_exchange_rebased_day_is_flagged():
    closes = _series([0] * 10 + [-0.5] + [0] * 19)
    rows = pa.audit_series("X", D, closes, None, {D[10]: 0.5}, {})
    assert rows[0]["class"] == "exchange re-based"


def test_double_adjustment_pair():
    closes = _series([0] * 10 + [-0.5, 1.0] + [0] * 18)
    rows = pa.audit_series("X", D, closes, None, {}, {})
    assert [r["class"] for r in rows] == ["double adjustment", "genuine"]


def test_data_problems_reported_not_changed():
    closes = _series([0] * 30)
    closes[3] = 0.0
    vols = [0.0] * 30
    gappy = [c if not 12 <= i < 25 else None for i, c in enumerate(_series([0.001] * 30))]
    rows = pa.audit_series("X", D, closes, vols, {}, {}) + pa.audit_series("Y", D, gappy, None, {}, {})
    issues = {r["issue"] for r in rows}
    assert "zero or negative close" in issues and "suspended (no volume, same close)" in issues and any(i.startswith("gap of") for i in issues)


def test_run_blocks_only_on_unexplained_big_jumps_in_nifty500():
    class G:
        days = D
        symbols = ["BIG", "SMALL", "NEWS"]
        close = np.array([_series([0] * 10 + [-0.5] + [0] * 19), _series([0] * 10 + [-0.5] + [0] * 19), _series([0] * 10 + [-0.45] + [0] * 19)]).T
    acts = {"BIG": [(D[10], "bonus")], "SMALL": [(D[10], "bonus")]}
    out = pa.run(G, {}, {}, acts, nifty500={"BIG", "NEWS"})
    assert [r["symbol"] for r in out["blocking"]] == ["BIG"]  # SMALL is not in the Nifty 500; NEWS is genuine
    assert out["counts"]["corporate action"] == 2 and out["counts"]["genuine"] == 1


def test_rights_factor():
    from mmengine.build_site import rights_factor
    # 3:5 rights at face 10 + premium 45 = 55, cum 328.7 -> TERP = (5*328.7 + 3*55)/8
    assert abs(rights_factor(328.7, 3, 5, 45.0, 10.0) - 328.7 / ((5 * 328.7 + 3 * 55) / 8)) < 1e-12
    assert rights_factor(50.0, 1, 1, 60.0, 10.0) is None  # priced above market: no adjustment
