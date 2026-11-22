"""News for the site from sources whose terms allow it, fetched at build time.

Checked 2026-11-22 (see docs/news-sources.md):

- **PIB** (Press Information Bureau) allows free reproduction of its material
  with credit. We keep the title and a link, filtered to economy and market
  items, and show "Source: PIB".
- **GDELT** (The GDELT Project) is free for any use with a citation and a link
  to gdeltproject.org. We use only its counts and average tone over time,
  never article titles or text, which belong to the publishers.

Not used, and why: RBI's website asks for prior permission before linking to
any inner page; SEBI's website policy asks for authorisation to reproduce;
NSE says corporate announcements are licensed data. Those stay off until
permission or a licence is in hand.

Every fetch is one polite request per feed per build, with a timeout and a
short backoff, and a generic User-Agent. A failed fetch keeps the last good
copy, so the site never goes blank because a source was slow.
"""

from __future__ import annotations

import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections.abc import Callable, Iterable, Mapping, Sequence
from datetime import date
from pathlib import Path
from typing import Any

from mmengine.paths import data_path

USER_AGENT = "InsideMarket-build/1.0"
PIB_FEED = "https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3&reg=3"
GDELT_DOC = "https://api.gdeltproject.org/api/v2/doc/doc"
GDELT_GAP_S = 6.0  # GDELT asks for at most one request every 5 seconds
PIB_STORE = data_path("derived/pib_news.jsonl")
GDELT_CACHE = data_path("cache/gdelt.json")
GDELT_CREDIT = {"text": "Data: The GDELT Project", "url": "https://www.gdeltproject.org/"}
MARKET_QUERY = "(sensex OR nifty) sourcecountry:IN"

ECONOMY = re.compile(
    r"\b(gdp|inflation|cpi|wpi|gst|tax|taxes|budget|rbi|reserve bank|sebi|disinvestment|trade|export|import|"
    r"finance minist|fiscal|economy|economic|industrial production|iip|corporate affairs|commerce|investment|"
    r"fdi|cepa|fta|free trade|trade agreement|tariff|monetary|bank|banking|insurance|capital market|stock exchange|mospi|statistics|"
    r"unemployment|labour force|core sector|manufacturing|pmi|rupee|forex|bond|borrowing|revenue|customs)\b",
    re.I,
)

Fetch = Callable[[str], bytes]


def http_get(url: str, *, timeout: float = 25.0, tries: int = 3) -> bytes:
    """GET with a generic User-Agent, a timeout and a short backoff."""
    last: Exception | None = None
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last = exc
            if isinstance(exc, urllib.error.HTTPError) and exc.code == 429:
                time.sleep(GDELT_GAP_S * (attempt + 2))
            else:
                time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"fetch failed: {type(last).__name__}")


# ---------- PIB ----------

def parse_pib(body: bytes) -> list[dict[str, str]]:
    """[{title, url, id}] from the PIB press-release RSS, in feed order."""
    text = body.decode("utf-8-sig", errors="replace")
    root = ET.fromstring(text)
    out = []
    for item in root.iter("item"):
        title = " ".join((item.findtext("title") or "").split())
        link = (item.findtext("link") or "").strip()
        m = re.search(r"PRID=(\d+)", link)
        if title and m:
            out.append({"title": title, "url": f"https://pib.gov.in/PressReleasePage.aspx?PRID={m.group(1)}", "id": m.group(1)})
    return out


def is_economy(title: str) -> bool:
    return bool(ECONOMY.search(title))


def update_pib(fetch: Fetch = http_get, store: Path = PIB_STORE, today: date | None = None, keep: int = 200) -> list[dict[str, str]]:
    """Add today's economy items to the rolling store; return the store, newest first.

    The feed carries no dates, so an item's date is the day this build first saw it.
    """
    today = today or date.today()
    held: list[dict[str, str]] = []
    if store.exists():
        held = [json.loads(line) for line in store.read_text(encoding="utf-8").splitlines() if line.strip()]
    seen = {h["id"] for h in held}
    try:
        fresh = [i for i in parse_pib(fetch(PIB_FEED)) if is_economy(i["title"]) and i["id"] not in seen]
    except Exception:
        fresh = []
    for item in reversed(fresh):  # feed is newest first; append oldest first
        held.append({**item, "day": today.isoformat()})
    held = held[-keep:]
    if fresh:
        store.parent.mkdir(parents=True, exist_ok=True)
        store.write_text("".join(json.dumps(h, ensure_ascii=False) + "\n" for h in held), encoding="utf-8")
    return list(reversed(held))


def official(items: Sequence[Mapping[str, str]], limit: int = 12) -> dict[str, Any]:
    rows = [{"title": i["title"], "url": i["url"], "day": i["day"], "source": "PIB"} for i in items[:limit]]
    return {"available": bool(rows), "items": rows, "credit": "Source: PIB, Government of India"}


# ---------- GDELT ----------

def gdelt_url(query: str, mode: str, timespan: str = "35d") -> str:
    return GDELT_DOC + "?" + urllib.parse.urlencode({"query": query, "mode": mode, "timespan": timespan, "format": "json"})


def parse_timeline(body: bytes) -> list[tuple[str, float]]:
    """[(YYYY-MM-DD, value)] from a GDELT DOC timeline (volume raw or tone)."""
    data = json.loads(body.decode("utf-8", errors="replace") or "{}")
    series = (data.get("timeline") or [{}])[0].get("data") or []
    out = []
    for p in series:
        d = str(p.get("date", ""))
        if len(d) >= 8:
            out.append((f"{d[:4]}-{d[4:6]}-{d[6:8]}", float(p.get("value") or 0)))
    return out


def week_vs_usual(volume: Sequence[tuple[str, float]]) -> tuple[float, float] | None:
    """(last 7 days total, average 7-day total over the 28 days before)."""
    vals = [v for _, v in volume]
    if len(vals) < 35:
        return None
    week, before = sum(vals[-7:]), sum(vals[-35:-7]) / 4
    return week, before


class Gdelt:
    """Spaced GDELT requests with a per-build budget and a day-level cache."""

    def __init__(self, fetch: Fetch = http_get, cache: Path = GDELT_CACHE, budget: int = 60, gap: float = GDELT_GAP_S, today: date | None = None) -> None:
        self.fetch, self.cache_path, self.budget, self.gap = fetch, cache, budget, gap
        self.today = (today or date.today()).isoformat()
        self._last = 0.0
        self.failed = 0
        try:
            self.cache: dict[str, Any] = json.loads(cache.read_text(encoding="utf-8")) if cache.exists() else {}
        except ValueError:
            self.cache = {}

    def timeline(self, query: str, mode: str) -> list[tuple[str, float]] | None:
        key = f"{mode}|{query}"
        hit = self.cache.get(key)
        if hit and hit.get("day") == self.today:
            return [tuple(p) for p in hit["points"]]  # type: ignore[misc]
        if self.budget <= 0:
            return [tuple(p) for p in hit["points"]] if hit else None  # type: ignore[misc]
        wait = self.gap - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        self.budget -= 1
        self._last = time.monotonic()
        try:
            points = parse_timeline(self.fetch(gdelt_url(query, mode)))
        except Exception:
            self.failed += 1
            return [tuple(p) for p in hit["points"]] if hit else None  # type: ignore[misc]
        self._last = time.monotonic()
        if points:
            self.cache[key] = {"day": self.today, "points": points}
        return points

    def save(self) -> None:
        self.cache_path.parent.mkdir(parents=True, exist_ok=True)
        self.cache_path.write_text(json.dumps(self.cache), encoding="utf-8")


def pulse(g: Gdelt, query: str = MARKET_QUERY, days: int = 30) -> dict[str, Any]:
    vol, tone = g.timeline(query, "timelinevolraw"), g.timeline(query, "timelinetone")
    if not vol:
        return {"available": False, "reason": "GDELT did not answer", "credit": GDELT_CREDIT}
    tmap = dict(tone or [])
    vol = vol[-days:]
    return {"available": True, "query": "Sensex or Nifty, Indian outlets", "days": [d for d, _ in vol], "volume": [round(v) for _, v in vol],
            "tone": [round(tmap[d], 2) if d in tmap else None for d, _ in vol], "credit": GDELT_CREDIT}


def entities_news(g: Gdelt, names: Mapping[str, str]) -> dict[str, list[float]]:
    """symbol -> [mentions this week, usual week, average media tone this week] for each name GDELT answers."""
    out: dict[str, list[float]] = {}
    for sym, name in names.items():
        q = f'"{name}" sourcecountry:IN'
        vol = g.timeline(q, "timelinevolraw")
        wk = week_vs_usual(vol or [])
        if wk is None:
            continue
        tone = g.timeline(q, "timelinetone") if wk[0] > 0 else None
        recent = [v for _, v in (tone or [])[-7:] if v]
        out[sym] = [round(wk[0]), round(wk[1], 1), round(sum(recent) / len(recent), 2) if recent else 0.0]
    return out


def trending(per: Mapping[str, list[float]], names: Mapping[str, str], top: int = 8, min_week: int = 5) -> list[dict[str, Any]]:
    rows = []
    for sym, (week, usual, tone) in per.items():
        if week < min_week or usual <= 0:
            continue
        rows.append({"symbol": sym, "name": names.get(sym, sym), "week": int(week), "usual": usual, "change": round((week / usual - 1) * 100), "tone": tone})
    rows.sort(key=lambda r: r["change"], reverse=True)
    return rows[:top]


def short_name(name: str) -> str:
    """'Reliance Industries Ltd' -> 'Reliance Industries' for a news search."""
    return re.sub(r"\s+(Ltd\.?|Limited|Corporation|Corp\.?|Company|Co\.?)$", "", name.strip(), flags=re.I)


def build(names: Mapping[str, str], *, fetch: Fetch = http_get, today: date | None = None, budget: int = 60) -> dict[str, Any]:
    """The whole news payload. `names` are the companies to watch (symbol -> name), most important first."""
    items = update_pib(fetch, today=today)
    g = Gdelt(fetch, budget=budget, today=today)
    pl = pulse(g)
    wanted = {s: short_name(n) for s, n in names.items()}
    per = entities_news(g, wanted)
    g.save()
    trend = trending(per, {s: n for s, n in names.items()})
    return {
        "official": official(items),
        "pulse": pl,
        "trending": {"available": bool(trend), "items": trend, "credit": GDELT_CREDIT},
        "companies": per,
        "gdelt_failed": g.failed,
    }


def merge_last_good(new: Mapping[str, Any], old: Mapping[str, Any] | None) -> dict[str, Any]:
    """Keep the previous section where this build got nothing."""
    out = dict(new)
    for k in ("official", "pulse", "trending"):
        if old and not (new.get(k) or {}).get("available") and (old.get(k) or {}).get("available"):
            out[k] = {**old[k], "stale": True}
    if old and not new.get("companies") and old.get("companies"):
        out["companies"] = old["companies"]
    return out


def watchlist(prices: Mapping[str, float], firms: Mapping[str, Mapping[str, Any]], limit: int = 50) -> dict[str, str]:
    """The `limit` largest companies by market cap (close x shares), as symbol -> name."""
    caps = {s: prices[s] * f["sh"] for s, f in firms.items() if f.get("sh") and f.get("n") and prices.get(s)}
    return {s: firms[s]["n"] for s in sorted(caps, key=lambda s: -caps[s])[:limit]}
