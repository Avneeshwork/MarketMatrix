"""Write the files the public site serves, each stamped with when it was built.

Every payload the site shows carries `updated_at` (ISO 8601, India time), and
the site prints it as "Last updated <date>, <time> IST" on every card. A
number without a time is a number the reader cannot judge, so `write` refuses
to publish one without it.

Only fields named in `allow` leave this machine: the export is an allowlist,
never a dump, so a new internal field can never leak by accident.
"""

from __future__ import annotations

import json
import os
from collections.abc import Iterable, Mapping
from datetime import datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from mmengine.paths import data_path

IST = ZoneInfo("Asia/Kolkata")
PUBLIC_DIR = data_path("public")


def now_ist() -> str:
    """The current time in India, to the second, e.g. 2026-11-20T19:42:05+05:30."""
    return datetime.now(IST).replace(microsecond=0).isoformat()


def stamp(payload: Mapping[str, Any], *, at: str | None = None) -> dict[str, Any]:
    """A copy of `payload` with `updated_at` set (to `at`, or now)."""
    out = dict(payload)
    out["updated_at"] = at or now_ist()
    return out


def allowlisted(payload: Mapping[str, Any], allow: Iterable[str]) -> dict[str, Any]:
    """Only the named top-level fields, plus `updated_at`."""
    keep = set(allow) | {"updated_at"}
    return {k: v for k, v in payload.items() if k in keep}


def write(name: str, payload: Mapping[str, Any], *, allow: Iterable[str], root: Path | None = None) -> Path:
    """Write `<root>/<name>.json` atomically, allowlisted and stamped."""
    if ".." in name or name.startswith("/") or "\\" in name:
        raise ValueError(f"bad file name: {name!r}")
    body = allowlisted(stamp(payload, at=payload.get("updated_at")), allow)
    if not body.get("updated_at"):
        raise ValueError("refusing to publish a payload without updated_at")
    folder = root or PUBLIC_DIR
    path = folder / f"{name}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".part")
    tmp.write_text(json.dumps(body, ensure_ascii=False, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    os.replace(tmp, path)
    return path
