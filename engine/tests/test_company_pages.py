import json

from mmengine import company_pages


def test_snapshot_sections_keep_order_and_drop_raw_pdf():
    rows = [
        {"section": "quarters", "row_label": "Sales", "period": "2026-06-30", "value": 10.0, "raw": "10"},
        {"section": "quarters", "row_label": "Sales", "period": "2026-09-30", "value": 12.0, "raw": "12"},
        {"section": "quarters", "row_label": "Raw PDF", "period": "2026-09-30", "value": None, "raw": "pdf"},
        {"section": "quarters", "row_label": "EPS in Rs", "period": "2026-09-30", "value": 1.5, "raw": "1.5"},
        {"section": "shareholding", "row_label": "Promoters", "period": "2026-09-30", "value": 50.0, "raw": "50%"},
        {"section": "top_ratios", "row_label": "Face Value", "period": None, "value": None, "raw": "₹ 10.00"},
        {"section": "index_membership", "row_label": "Nifty 50", "period": None, "value": None, "raw": "Nifty 50"},
    ]
    page = company_pages.from_snapshot(rows)
    assert page["quarters"]["periods"] == ["2026-06", "2026-09"]
    assert page["quarters"]["rows"] == [["Sales", [10.0, 12.0]], ["EPS (₹)", [None, 1.5]]]
    assert page["shareholding"]["rows"] == [["Promoters", [50.0]]]
    assert page["facts"] == {"face_value": 10.0}
    assert page["indices"] == ["Nifty 50"]
    assert "balance-sheet" not in page


def test_delivery_keeps_last_sessions(tmp_path):
    path = tmp_path / "delivery.jsonl"
    path.write_text("\n".join(json.dumps({"d": f"2026-11-{d:02d}", "stocks": {"ABC": [100.0, 40.0, 40.0]}}) for d in range(1, 6)))
    got = company_pages.delivery_by_symbol(path, days=3)
    assert [r[0] for r in got["ABC"]] == ["2026-11-03", "2026-11-04", "2026-11-05"]


def test_merge_falls_back_to_yearly_lines():
    out = company_pages.merge({"A": {"profit-loss": {"periods": [], "rows": []}}}, {"A": [["2026-03"]], "B": [["2026-03"]]})
    assert "years" not in out["A"] and out["B"]["years"] == [["2026-03"]]
