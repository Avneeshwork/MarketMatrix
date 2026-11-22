import json
from datetime import date

from mmengine import results_calendar as rc


def _write(tmp_path, rows):
    p = tmp_path / "bm.jsonl"
    p.write_text("\n".join(json.dumps(r) for r in rows))
    return p


def test_only_announced_results_meetings_with_status(tmp_path):
    rows = [
        {"symbol": "AAA", "meeting": "2026-11-25", "results": True, "knowledge_time": "2026-11-18T10:00:00",
         "purpose": "To consider and approve the financial results for the quarter ended September 30, 2026 |Meeting Date: 25-Nov-2026"},
        {"symbol": "AAA", "meeting": "2026-11-25", "results": True, "knowledge_time": "2026-11-19T10:00:00", "purpose": "Financial Results"},
        {"symbol": "BBB", "meeting": "2026-11-20", "results": True, "knowledge_time": "2026-11-12T10:00:00", "purpose": "Financial Results"},
        {"symbol": "CCC", "meeting": "2026-11-19", "results": True, "knowledge_time": "2026-11-12T10:00:00", "purpose": "Financial Results"},
        {"symbol": "DDD", "meeting": "2026-11-26", "results": False, "knowledge_time": "2026-11-18T10:00:00", "purpose": "Fund raising"},
        {"symbol": "", "meeting": "2026-11-26", "results": True, "knowledge_time": "2026-11-18T10:00:00", "purpose": "Financial Results"},
        {"symbol": "EEE", "meeting": "2026-10-01", "results": True, "knowledge_time": "2026-09-18T10:00:00", "purpose": "Financial Results"},
    ]
    out = rc.build({"BBB": "2026-09", "CCC": "2026-06"}, _write(tmp_path, rows), today=date(2026, 11, 22))
    by = {r["s"]: r for r in out["rows"]}
    assert set(by) == {"AAA", "BBB", "CCC"}
    assert by["AAA"]["status"] == "upcoming" and by["AAA"]["announced"] == "2026-11-19" and by["AAA"]["exchange"] == "NSE"
    assert by["BBB"]["status"] == "reported" and by["CCC"]["status"] == "held"
    assert out["upcoming"] == 1 and out["reported"] == 1


def test_period_and_purpose_cleaning():
    assert rc.period_of("financial results for the quarter ended September 30, 2026") == "2026-09"
    assert rc.period_of("Financial Results") is None
    assert rc.clean_purpose("Financial Results |Meeting Date: 18-Nov-2026") == "Financial Results"
    assert rc._quarter_before("2026-11-20") == "2026-09" and rc._quarter_before("2027-02-05") == "2026-12"


def test_missing_file(tmp_path):
    assert rc.build({}, tmp_path / "none.jsonl")["available"] is False
