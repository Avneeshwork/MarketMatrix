from datetime import date

import numpy as np

from mmengine import market_context
from mmengine.build_site import corp_action_factors
from mmengine.features.panel import PanelRow

HDFC = {"isin": "INE040A01034", "symbol": "HDFCBANK", "exDate": "26-Aug-2025", "subject": "Bonus 1:1", "faceVal": "1", "series": "EQ"}


def test_hdfc_bonus_one_to_one_doubles_units():
    f = corp_action_factors([HDFC, dict(HDFC)], since=date(2024, 10, 1))  # the feed repeats rows; counted once
    assert f == {"HDFCBANK": [(date(2025, 8, 26), 2.0)]}


def test_split_one_to_five_and_bonus_plus_split_same_day():
    rows = [
        {"isin": "INE745G01035", "symbol": "MCX", "exDate": "02-Jan-2026", "faceVal": "2", "series": "EQ",
         "subject": "Face Value Split (Sub-Division) - From Rs 10/- Per Share To Rs 2/- Per Share"},
        {"isin": "INE296A01032", "symbol": "BAJFINANCE", "exDate": "16-Jun-2025", "faceVal": "1", "series": "EQ", "subject": "Bonus 4:1"},
        {"isin": "INE296A01032", "symbol": "BAJFINANCE", "exDate": "16-Jun-2025", "faceVal": "1", "series": "EQ",
         "subject": "Face Value Split (Sub-Division) - From Rs 2/- Per Share To Re 1/- Per Share"},
    ]
    f = corp_action_factors(rows, since=date(2024, 10, 1))
    assert f["MCX"] == [(date(2026, 1, 2), 5.0)]
    assert f["BAJFINANCE"] == [(date(2025, 6, 16), 10.0)]


def test_dividend_and_old_events_give_no_factor():
    rows = [{"isin": "X1", "symbol": "X", "exDate": "01-Jul-2025", "subject": "Dividend - Rs 5 Per Share", "series": "EQ"},
            {"isin": "X2", "symbol": "Y", "exDate": "01-Jul-2020", "subject": "Bonus 1:1", "series": "EQ"}]
    assert corp_action_factors(rows, since=date(2024, 10, 1)) == {}


def test_grid_divides_closes_before_the_ex_date():
    days = [date(2025, 8, 22), date(2025, 8, 25), date(2025, 8, 26), date(2025, 8, 28)]
    closes = [1964.6, 1964.1, 973.4, 957.8]
    rows = [PanelRow(day=d, symbol="HDFCBANK", close=c, volume=1.0, turnover=1.0, isin="INE040A01034") for d, c in zip(days, closes)]
    grid = market_context.price_grid(rows, {"INE040A01034": [(date(2025, 8, 26), 2.0)]})
    col = grid.close[:, 0]
    assert np.allclose(col, [982.3, 982.05, 973.4, 957.8])
    assert max(abs(col[i + 1] / col[i] - 1) for i in range(3)) < 0.02  # no fake 50% drop left


def test_demerger_marked_for_price_gap():
    rows = [{"isin": "INE003A01024", "symbol": "SIEMENS", "exDate": "07-Apr-2025", "subject": "Demerger", "series": "EQ"}]
    f = corp_action_factors(rows, since=date(2024, 10, 1))
    (day, mult), = f["SIEMENS"]
    assert day == date(2025, 4, 7) and mult != mult  # NaN: measured from prices in load_cash


def test_feed_event_replaces_price_detection_on_first_traded_day() -> None:
    from mmengine.build_site import merge_feed

    # Ujaas Energy: 2:1 bonus ex 10 Oct 2025, first traded 13 Oct; applied once, not twice
    found = [(date(2025, 10, 13), 2.997), (date(2025, 3, 3), 2.0)]
    assert merge_feed(found, [(date(2025, 10, 10), 3.0)]) == [(date(2025, 3, 3), 2.0), (date(2025, 10, 10), 3.0)]
