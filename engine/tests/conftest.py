"""Test-wide defaults: offline, and every test gets private copies of the
folders the engine writes to, so a test never touches real data."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

from mmengine.ingest import landing_reader

os.environ.setdefault(landing_reader.OFFLINE_ENV, "1")
for _name in [n for n in os.environ if n.startswith("GIT_")]:
    del os.environ[_name]


@pytest.fixture(autouse=True)
def _private_dirs(tmp_path_factory: pytest.TempPathFactory, monkeypatch: pytest.MonkeyPatch) -> None:
    from mmengine import market_context
    from mmengine.features import panel
    from mmengine.ingest import filelock

    monkeypatch.setattr(filelock, "LOCK_DIR", tmp_path_factory.mktemp("locks"))
    monkeypatch.setattr(landing_reader, "LISTING_DIR", tmp_path_factory.mktemp("listings"))
    monkeypatch.setattr(panel, "COLUMNS_DIR", tmp_path_factory.mktemp("panel_copy"))
    folder: Path = tmp_path_factory.mktemp("positions")
    monkeypatch.setattr(market_context, "POSITIONS_CACHE", folder / "positions.jsonl")
    from mmengine import news

    monkeypatch.setattr(news, "CREDIT_LEDGER", tmp_path_factory.mktemp("credits") / "newsdata_credits.json")
