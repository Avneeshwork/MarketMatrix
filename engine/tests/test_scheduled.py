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
