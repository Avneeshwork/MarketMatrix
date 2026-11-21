import json
from datetime import date

from mmengine import companies


def _write(root, name, data):
    (root / name).write_text(json.dumps(data), encoding="utf-8")


def test_build_reads_names_sectors_and_latest_known_year(tmp_path):
    _write(tmp_path, "nse_names.json", {"ABC": "ABC INDUSTRIES LIMITED"})
    _write(tmp_path, "sectors.json", {"INE1": {"symbol": "ABC", "sector": "Capital Goods", "industry": "Industrial Products"}})
    _write(tmp_path, "company_digest.json", {"ABC": {"market_cap": 1e10, "price": 100.0, "dividend_yield": 2.0}})
    years = []
    for y, sales, np_, known in ((2022, 100, 10, "2022-06-01"), (2023, 120, 12, "2023-06-01"), (2024, 140, 14, "2024-06-01"),
                                 (2025, 160, 16, "2025-06-01"), (2026, 999, 99, "2026-12-31")):
        years.append({"symbol": "ABC", "fy_end": f"{y}-03-31", "known_from": known, "fetch_date": "2026-11-15",
                      "values": {"sales": sales, "net_profit": np_, "eps": np_ / 10, "op_profit": sales / 5,
                                 "equity_capital": 10, "reserves": 90, "borrowings": 50, "roce": 15}})
    (tmp_path / "fundamentals_annual.jsonl").write_text("\n".join(json.dumps(r) for r in years), encoding="utf-8")

    out = companies.build(["ABC", "NONE"], today=date(2026, 11, 21), root=tmp_path)

    row = out["rows"]["ABC"]
    assert row["n"] == "ABC Industries Ltd"
    assert row["sec"] == "Capital Goods" and row["ind"] == "Industrial Products"
    assert row["fy"] == "2025-03"  # the 2026 row is not known yet
    assert row["eps"] == 1.6 and row["roe"] == 16.0 and row["de"] == 0.5 and row["opm"] == 20.0
    assert row["sh"] == 10.0  # ₹1,000 cr market cap at ₹100 = 10 crore shares
    assert row["dps"] == 2.0
    assert row["g3"] == round(((160 / 100) ** (1 / 3) - 1) * 100, 1)
    assert [y[0] for y in out["history"]["ABC"]] == ["2022-03", "2023-03", "2024-03", "2025-03"]
    assert "NONE" not in out["rows"]


def test_build_survives_missing_files(tmp_path):
    out = companies.build(["ABC"], root=tmp_path)
    assert out["available"] is False and out["rows"] == {}
