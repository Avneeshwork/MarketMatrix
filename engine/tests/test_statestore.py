import io
import os
from pathlib import Path

import pytest

from mmengine import statestore as ss


def _tree(root: Path) -> None:
    (root / "derived").mkdir(parents=True)
    (root / "derived" / "fii_dii_cash.jsonl").write_text('{"day": "2026-11-20"}\n')
    (root / "cache" / "screener").mkdir(parents=True)
    (root / "cache" / "screener" / "TCS.parquet").write_bytes(b"PAR1")
    (root / "public" / "fin").mkdir(parents=True)
    (root / "public" / "meta.json").write_text('{"as_of": "2026-11-20"}')
    (root / "public" / "fin" / "TCS.json").write_text("{}")


def test_push_writes_two_bundles_and_skips_unchanged(tmp_path):
    _tree(tmp_path)
    store = ss.MemoryStore()
    assert ss.push(store, tmp_path) == {"uploaded": 2, "unchanged": 0}
    assert set(store.objects) == {ss.STATE_BUNDLE, ss.PUBLIC_BUNDLE}
    assert set(ss._unbundle(store.objects[ss.STATE_BUNDLE])) == {"derived/fii_dii_cash.jsonl", "cache/screener/TCS.parquet"}
    assert ss.push(store, tmp_path) == {"uploaded": 0, "unchanged": 2}  # bundles are deterministic
    (tmp_path / "public" / "meta.json").write_text('{"as_of": "2026-11-21"}')
    assert ss.push(store, tmp_path) == {"uploaded": 1, "unchanged": 1}


def test_unbundle_refuses_paths_outside_the_folder():
    import gzip, io, tarfile
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w") as tar:
        for name in ("../evil.txt", "/abs.txt", "ok/fine.txt"):
            info = tarfile.TarInfo(name); info.size = 1
            tar.addfile(info, io.BytesIO(b"x"))
    assert set(ss._unbundle(gzip.compress(raw.getvalue()))) == {"ok/fine.txt"}


def test_build_in_memory_pulls_state_builds_and_always_deletes_the_temp_folder(tmp_path):
    _tree(tmp_path)
    store = ss.MemoryStore()
    ss.push(store, tmp_path)
    seen = {}

    def run_build(root):
        seen["root"] = root
        assert os.environ["MM_DATA_DIR"] == str(root)
        assert (root / "derived" / "fii_dii_cash.jsonl").exists()  # state came back from the bucket
        assert (root / "public" / "meta.json").exists()  # last public files come back for fallbacks
        (root / "public" / "meta.json").write_text('{"as_of": "2026-11-22"}')

    out = ss.build_in_memory(store, run_build)
    assert out["pulled"] == 2 and not seen["root"].exists()
    assert ss.load_public(store)["meta"] == b'{"as_of": "2026-11-22"}'

    def boom(root):
        seen["root2"] = root
        raise RuntimeError("build broke")

    with pytest.raises(RuntimeError):
        ss.build_in_memory(store, boom)
    assert not seen["root2"].exists()  # deleted even on error


def test_load_public_into_memory(tmp_path):
    _tree(tmp_path)
    store = ss.MemoryStore()
    ss.push(store, tmp_path)
    assert ss.load_public(store) == {"meta": b'{"as_of": "2026-11-20"}', "fin/TCS": b"{}"}


def test_migrate_verifies_before_deleting(tmp_path):
    _tree(tmp_path)
    store = ss.MemoryStore()
    out = io.StringIO()
    assert ss.migrate(store, tmp_path, out=out) == 0
    assert (tmp_path / "derived" / "fii_dii_cash.jsonl").exists()  # kept without --delete-local
    assert ss.migrate(store, tmp_path, delete_local=True, out=out) == 0
    assert not any((tmp_path / d).exists() for d in ("derived", "cache", "public", "landing"))


def test_migrate_refuses_to_delete_when_a_file_does_not_verify(tmp_path):
    _tree(tmp_path)

    class Lossy(ss.MemoryStore):
        def put(self, key, body):
            super().put(key, body if key == ss.STATE_BUNDLE else ss._bundle_bytes_dropping(body, "public/meta.json"))

    out = io.StringIO()
    assert ss.migrate(Lossy(), tmp_path, delete_local=True, out=out) == 1
    assert (tmp_path / "public" / "meta.json").exists() and "NOT deleting" in out.getvalue()


def test_configured_needs_both_keys(monkeypatch):
    for v in ("MM_B2_KEY_ID", "MM_B2_APP_KEY", "MM_STORE_APP_KEY"):
        monkeypatch.delenv(v, raising=False)
    monkeypatch.setenv("MM_STORE_KEY_ID", "id")
    assert not ss.configured()
    monkeypatch.setenv("MM_STORE_APP_KEY", "secret")
    cfg = ss.config_from_env()
    assert ss.configured() and cfg.bucket == "eulerdata" and cfg.prefix == "insidemarket/"


class _FakeS3:
    def __init__(self):
        self.calls = []

    def put_object(self, **kw):
        self.calls.append(("put", kw["Key"]))

    def delete_object(self, **kw):
        self.calls.append(("delete", kw["Key"]))


def test_bucket_store_writes_only_under_insidemarket():
    s3 = _FakeS3()
    store = ss.BucketStore(ss.StoreConfig(bucket="eulerdata", endpoint_url="x", prefix="insidemarket/"), client=s3)
    store.put("public/meta.json", b"{}")
    store.delete("state/derived/x.jsonl")
    assert s3.calls == [("put", "insidemarket/public/meta.json"), ("delete", "insidemarket/state/derived/x.jsonl")]
    with pytest.raises(ss.ForbiddenKey):
        store.put("../nse/cash/2026/11/x.zip", b"")
    for bad in ("nse/", "", "insidemarket-evil/", "eulerlab/"):
        with pytest.raises(ss.ForbiddenKey):
            ss.BucketStore(ss.StoreConfig(bucket="eulerdata", endpoint_url="x", prefix=bad), client=s3)
    assert len(s3.calls) == 2  # nothing outside insidemarket/ was ever sent


def test_falls_back_to_the_bucket_key_in_env(monkeypatch):
    for v in ("MM_STORE_KEY_ID", "MM_STORE_APP_KEY"):
        monkeypatch.delenv(v, raising=False)
    monkeypatch.setenv("MM_B2_KEY_ID", "b2id")
    monkeypatch.setenv("MM_B2_APP_KEY", "b2secret")
    assert ss.configured() and ss._keys() == ("b2id", "b2secret")
    monkeypatch.setenv("MM_STORE_KEY_ID", "sid")
    monkeypatch.setenv("MM_STORE_APP_KEY", "ssecret")
    assert ss._keys() == ("sid", "ssecret")


def test_refuses_to_upload_a_gutted_state(tmp_path):
    _tree(tmp_path)
    store = ss.MemoryStore()
    ss.push(store, tmp_path)
    before = dict(store.objects)

    def gut(root):
        import shutil
        shutil.rmtree(root / "derived"); shutil.rmtree(root / "cache")

    with pytest.raises(RuntimeError):
        ss.build_in_memory(store, gut)
    assert store.objects == before
