from mmengine import scheduled, statestore


def test_second_run_skips_while_lock_held() -> None:
    store = statestore.MemoryStore()
    first = scheduled.take_lock(store, "news", now=1000.0)
    assert first is not None
    assert scheduled.take_lock(store, "full", now=1100.0) is None
    scheduled.release_lock(store, first)
    assert scheduled.take_lock(store, "full", now=1200.0) is not None


def test_stale_lock_is_taken_over() -> None:
    store = statestore.MemoryStore()
    assert scheduled.take_lock(store, "news", now=0.0) is not None
    assert scheduled.take_lock(store, "news", now=scheduled.LOCK_STALE_S + 1.0) is not None


def test_release_leaves_someone_elses_lock() -> None:
    store = statestore.MemoryStore()
    token = scheduled.take_lock(store, "news", now=0.0)
    assert token
    scheduled.release_lock(store, "not-mine")
    assert scheduled.take_lock(store, "full", now=10.0) is None


def test_plan_company_searches_only_at_20() -> None:
    from datetime import datetime

    assert scheduled.plan("news", datetime(2026, 11, 24, 9, 0, 5)) == (True, False)
    assert scheduled.plan("news", datetime(2026, 11, 24, 20, 0, 5)) == (True, True)
    assert scheduled.plan("full", datetime(2026, 11, 24, 19, 30, 5)) == (True, False)


def test_plan_skips_late_run_close_to_next() -> None:
    from datetime import datetime

    # woke at 10:40: the 09:00 run is late and 11:00 is 20 minutes away
    assert scheduled.plan("news", datetime(2026, 11, 24, 10, 40)) == (False, False)
    # woke at 10:00: 11:00 is an hour away, so catch up
    assert scheduled.plan("news", datetime(2026, 11, 24, 10, 0)) == (True, False)


def test_refresh_always_runs_without_company_searches() -> None:
    from datetime import datetime

    assert scheduled.plan("refresh", datetime(2026, 11, 28, 8, 55)) == (True, False)


def test_refresh_skips_build_when_site_is_current(monkeypatch) -> None:
    built = []
    monkeypatch.setattr(scheduled, "upload_landed_nse", lambda: None)
    monkeypatch.setattr(scheduled, "newest_nse_day", lambda today: "2026-11-27")
    monkeypatch.setattr(scheduled, "published_day", lambda store: "2026-11-27")
    monkeypatch.setattr(statestore, "build_in_memory", lambda store, work: built.append(1))
    assert scheduled.run("refresh", store=statestore.MemoryStore()) == 0
    assert built == []


def test_refresh_rebuilds_when_bucket_is_ahead(monkeypatch) -> None:
    built = []
    monkeypatch.setattr(scheduled, "upload_landed_nse", lambda: None)
    monkeypatch.setattr(scheduled, "newest_nse_day", lambda today: "2026-11-27")
    monkeypatch.setattr(scheduled, "published_day", lambda store: "2026-11-20")
    monkeypatch.setattr(statestore, "build_in_memory", lambda store, work: built.append(work) or {"ok": 1})
    assert scheduled.run("refresh", store=statestore.MemoryStore()) == 0
    assert len(built) == 1


def test_cm_key_gives_the_trading_day() -> None:
    m = scheduled.CM_KEY.search("nse/cm/2026/11/2026-11-27_udiff.zip")
    assert m and m.group(3) == "2026-11-27"


def test_build_reads_current_fo_listing_not_a_saved_one(monkeypatch) -> None:
    from mmengine.ingest import landing_reader
    from mmengine.options import site

    seen = {}

    def available(tree, pattern="**/*", *, allow_cloud=True, stale_ok=False):
        seen["stale_ok"] = stale_ok
        return ["nse/fo/2026/11/2026-11-27_udiff.zip", "nse/fo/2026/11/2026-11-25_udiff.zip"]

    monkeypatch.setattr(landing_reader, "available", available)
    days = site.fo_days(5)
    assert seen["stale_ok"] is False
    assert days[0][0] == "2026-11-27"


def test_patient_rides_out_a_network_drop(monkeypatch) -> None:
    from botocore.exceptions import EndpointConnectionError

    monkeypatch.setattr(scheduled.time, "sleep", lambda s: None)
    calls = []

    def flaky():
        calls.append(1)
        if len(calls) < 3:
            raise EndpointConnectionError(endpoint_url="https://b2")
        return "ok"

    assert scheduled.patient(flaky, "test") == "ok" and len(calls) == 3


def test_patient_does_not_hide_other_errors(monkeypatch) -> None:
    import pytest

    monkeypatch.setattr(scheduled.time, "sleep", lambda s: None)
    with pytest.raises(ValueError):
        scheduled.patient(lambda: (_ for _ in ()).throw(ValueError("bad data")), "test")
