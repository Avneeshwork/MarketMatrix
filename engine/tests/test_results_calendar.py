from datetime import date

from mmengine import results_calendar as rc


def test_quarter_after_and_deadlines():
    assert rc.quarter_after(date(2026, 9, 30)) == date(2026, 12, 31)
    assert rc.quarter_after(date(2026, 12, 31)) == date(2027, 3, 31)
    assert rc.deadline_days(date(2027, 3, 31)) == 60 and rc.deadline_days(date(2026, 12, 31)) == 45


def test_window_from_own_past_dates():
    seen = {"2026-09-30": ["2026-10-12", "2026-10-18"]}  # appeared between 12 and 18 Oct
    lo, hi, basis = rc.window(date(2026, 12, 31), rc.lags(seen))
    assert basis == "past" and lo == date(2027, 1, 13) and hi == date(2027, 1, 18)


def test_march_quarter_moves_a_dec_habit_to_the_longer_deadline():
    lo, hi, basis = rc.window(date(2027, 3, 31), rc.lags({"2026-09-30": ["2026-10-12", "2026-10-18"]}))
    assert basis == "past" and (lo - date(2027, 3, 31)).days == 28 and (hi - date(2027, 3, 31)).days == 33


def test_typical_window_and_stragglers_are_due_in_the_next_two_weeks():
    out = rc.build({"NEW": "2026-09", "LATE": "2026-06", "OLDCOPY": "2026-06"}, first_seen={}, today=date(2026, 11, 22),
                   copy_dates={"LATE": "2026-11-21", "OLDCOPY": "2026-11-08"})
    rows = {r["s"]: r for r in out["rows"]}
    assert rows["NEW"] == {"s": "NEW", "q": "2026-12", "from": "2027-01-30", "to": "2027-02-14", "basis": "typical"}
    assert rows["LATE"] == {"s": "LATE", "q": "2026-09", "basis": "typical", "from": "2026-11-23", "to": "2026-12-06", "due": True}
    assert rows["OLDCOPY"]["stale"] is True and rows["OLDCOPY"]["copied"] == "2026-11-08"
    assert out["due"] == 2 and all(r["from"] >= "2026-11-22" for r in out["rows"])


def test_narrow_window_is_widened():
    lo, hi, _ = rc.window(date(2026, 12, 31), [(20, 21, False)])
    assert (hi - lo).days >= rc.MIN_WIDTH


def test_latest_quarters_from_pages():
    assert rc.latest_quarters({"A": {"quarters": {"periods": ["2026-06", "2026-09"]}}, "B": {}}) == {"A": "2026-09"}


def test_companies_two_quarters_behind_are_left_out():
    out = rc.build({"OLD": "2026-03", "LATE": "2026-06", "OK": "2026-09"}, first_seen={}, today=date(2026, 11, 22))
    assert {r["s"] for r in out["rows"]} == {"LATE", "OK"} and out["skipped_old_data"] == 1
    assert rc.last_quarter_end(date(2026, 11, 22)) == date(2026, 9, 30) and rc.last_quarter_end(date(2026, 10, 1)) == date(2026, 9, 30)
