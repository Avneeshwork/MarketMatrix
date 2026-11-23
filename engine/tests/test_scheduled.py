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
