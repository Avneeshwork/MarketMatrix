import json

from mmengine.build_site import listed_manifest, manifest_rows


def test_rows_from_bucket_keys():
    keys = [
        "nse/cm/2026/11/2026-11-20_udiff.zip",
        "nse/cm/2026/11/2026-11-19_udiff.zip",
        "nse/indices/2026/11/2026-11-20_csv.csv",
        "nse/delivery/2026/11/2026-11-20_dat.dat",
        "nse/fo/2026/11/2026-11-20_udiff.zip",  # listed on its own
        "nse/cm/README.txt",
        "other/cm/2026/11/2026-11-20_udiff.zip",
    ]
    rows = manifest_rows(keys, "nse/")
    assert [(r["segment"], r["trade_date"]) for r in rows] == [
        ("cm", "2026-11-19"),
        ("cm", "2026-11-20"),
        ("delivery", "2026-11-20"),
        ("indices", "2026-11-20"),
    ]
    assert rows[1]["path"] == "cm/2026/11/2026-11-20_udiff.zip"


def test_listed_manifest_is_jsonl():
    class Store:
        def list_sizes(self, prefix):
            return {f"{prefix}2026/11/2026-11-20_x.zip": 1}

    lines = listed_manifest(Store(), "nse/").decode().splitlines()
    assert len(lines) == 4 and json.loads(lines[0])["segment"] == "cm"
