import json
from datetime import datetime

import pytest

from mmengine import publish


def test_stamp_adds_an_ist_time() -> None:
    out = publish.stamp({"a": 1})
    when = datetime.fromisoformat(out["updated_at"])
    assert when.utcoffset().total_seconds() == 5.5 * 3600
    assert out["a"] == 1


def test_write_keeps_only_allowlisted_fields(tmp_path) -> None:
    path = publish.write("context/today", {"strip": [1], "secret": "x"}, allow=["strip"], root=tmp_path)
    body = json.loads(path.read_text())
    assert set(body) == {"strip", "updated_at"}


def test_write_keeps_a_given_time(tmp_path) -> None:
    at = "2026-11-20T19:42:05+05:30"
    body = json.loads(publish.write("x", {"v": 1, "updated_at": at}, allow=["v"], root=tmp_path).read_text())
    assert body["updated_at"] == at


def test_write_refuses_path_tricks(tmp_path) -> None:
    with pytest.raises(ValueError):
        publish.write("../escape", {"v": 1}, allow=["v"], root=tmp_path)
