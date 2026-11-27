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
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections.abc import Callable, Iterable, Mapping, Sequence
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from mmengine.paths import data_path

USER_AGENT = "InsideMarket-build/1.0"
PIB_FEED = "https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3&reg=3"
GDELT_DOC = "https://api.gdeltproject.org/api/v2/doc/doc"
GDELT_GAP_S = 15.0  # GDELT asks for one request per 5 s; from this shared mobile IP even 6 s drew 429s
PIB_STORE = data_path("derived/pib_news.jsonl")
GDELT_CACHE = data_path("cache/gdelt.json")
CREDIT_LEDGER = data_path("derived/newsdata_credits.json")  # date -> NewsData credits spent (kept in the bucket state)
DAILY_CREDIT_CAP = 180  # free plan allows 200 a day; leave room for a manual run
GDELT_CREDIT = {"text": "Data: The GDELT Project", "url": "https://www.gdeltproject.org/"}
MARKET_QUERY = "(sensex OR nifty) sourcecountry:india"
COMPANY_MAX_AGE = 3  # a company's news counts are reused for up to 3 days

ECONOMY = re.compile(
    r"\b(gdp|inflation|cpi|wpi|gst|tax|taxes|budget|rbi|reserve bank|sebi|disinvestment|trade|export|import|"
    r"finance minist|fiscal|economy|economic|industrial production|iip|corporate affairs|commerce|investment|"
    r"fdi|cepa|fta|free trade|trade agreement|tariff|monetary|bank|banking|insurance|capital market|stock exchange|mospi|statistics|"
    r"unemployment|labour force|core sector|manufacturing|pmi|rupee|forex|bond|borrowing|revenue|customs)\b",
    re.I,
)

Fetch = Callable[[str], bytes]


class FetchError(RuntimeError):
    """A failed fetch, with the HTTP status and the first bytes of the server's text."""

    def __init__(self, status: int | None, text: str) -> None:
        super().__init__(f"HTTP {status}: {text[:160]}")
        self.status, self.text = status, text


GDELT_BACKOFF_S = (30.0, 120.0)  # waits after a 429 before the next try


def http_get(url: str, *, timeout: float = 25.0, tries: int = 3, backoff: Sequence[float] = (2.0, 4.0), sleep: Callable[[float], None] = time.sleep) -> bytes:
    """GET with a generic User-Agent and a timeout. A 429 waits out `backoff` (or
    GDELT_BACKOFF_S for GDELT) before retrying; the error text is kept, not dropped."""
    last: FetchError | None = None
    waits = list(GDELT_BACKOFF_S if "gdeltproject.org" in url else backoff)
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except urllib.error.HTTPError as exc:
            last = FetchError(exc.code, exc.read(400).decode("utf-8", "replace").strip())
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last = FetchError(None, type(exc).__name__)
        if attempt < tries - 1 and attempt < len(waits):
            sleep(waits[attempt])
    raise last or FetchError(None, "no attempt")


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



# ---------- NewsData.io headlines (only when the owner has put NEWSDATA_API_KEY in .env) ----------
# The key goes in the X-ACCESS-KEY header, never in a URL, a log line or the public JSON.
# Only headline, source name, date and link are kept; never description or content.
NEWSDATA_URL = "https://newsdata.io/api/1/latest"
NEWSDATA_CREDIT = {"text": "Powered by NewsData.io", "url": "https://newsdata.io"}
NEWSDATA_KEEP_DAYS = 7
MARKET_KEEP = 60  # market headlines kept across nights (last 7 days)
COMPANY_KEEP = 15  # per company
MARKET_PAGES = 5  # pages of business news per build (10 headlines each); about 36 credits a night with the 30 companies
NEWSDATA_GAP_S = 31.0  # the free plan allows about 30 requests per 15 minutes; one every 31 s stays under it


def newsdata_key() -> str:
    return os.environ.get("NEWSDATA_API_KEY", "").strip()


def newsdata_get(params: Mapping[str, str], key: str, *, timeout: float = 25.0) -> bytes:
    url = NEWSDATA_URL + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "X-ACCESS-KEY": key})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.read()
    except urllib.error.HTTPError as exc:
        text = exc.read(300).decode("utf-8", "replace")
        raise FetchError(exc.code, text.replace(key, "***")) from None
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise FetchError(None, type(exc).__name__) from None


class NewsPage(list):  # a list of headlines that also carries NewsData's nextPage token
    next_page = ""


def parse_newsdata(body: bytes, today: date, keep_days: int = NEWSDATA_KEEP_DAYS) -> list[dict[str, str]]:
    """[{title, source, url, day}] from a /latest answer, last `keep_days` days only."""
    data = json.loads(body.decode("utf-8", "replace") or "{}")
    if data.get("status") != "success":
        raise FetchError(200, str((data.get("results") or {}).get("message") if isinstance(data.get("results"), dict) else data)[:200])
    oldest = (today - timedelta(days=keep_days)).isoformat()
    out: list[dict[str, str]] = NewsPage()
    out.next_page = str(data.get("nextPage") or "")
    for a in data.get("results") or []:
        title, link, day = " ".join(str(a.get("title") or "").split()), str(a.get("link") or ""), str(a.get("pubDate") or "")[:10]
        if not title or not link.startswith("http") or a.get("duplicate") is True or day < oldest:
            continue
        out.append({"title": title, "source": str(a.get("source_name") or a.get("source_id") or ""), "url": link, "day": day})
    return out


# Headlines that pass on someone's buy/sell call, target or trade idea are dropped (owner, 2026-11-27,
# SEBI review item 1): an unregistered site must not republish recommendations under its own name.
# The same pattern is in mockup/src/app.js (ADVICE) so headlines already stored are hidden too.
ADVICE = re.compile(
    r"\b(?:buy|sell(?![- ]?off)|accumulate|stocks? to (?:watch|bet on)|to watch|stocks? in focus|top picks?|picks?"
    r"|targets?|stop[- ]?loss|trading (?:plan|strategy|ideas?|calls?)|should you|multibagger|recommend\w*"
    r"|bullish on|bearish on|book profits?|technical calls?)\b",
    re.IGNORECASE,
)


def is_advice(title: str) -> bool:
    """True for a headline that reads as a recommendation or trade idea."""
    return bool(ADVICE.search(title))


def no_advice(items: Iterable[Mapping[str, str]]) -> list[dict[str, str]]:
    return [dict(i) for i in items if not is_advice(i.get("title", ""))]


def _norm(title: str) -> str:
    return re.sub(r"[^a-z0-9 ]", "", title.lower())[:80]


def dedupe(items: Iterable[Mapping[str, str]], seen: set[str] | None = None, limit: int = 10) -> list[dict[str, str]]:
    """Drop repeats by link or near-identical headline, newest first."""
    seen = set() if seen is None else seen
    out = []
    for i in sorted(items, key=lambda x: x.get("day", ""), reverse=True):
        k1, k2 = i["url"], _norm(i["title"])
        if k1 in seen or k2 in seen:
            continue
        seen.update((k1, k2))
        out.append(dict(i))
        if len(out) >= limit:
            break
    return out


def headlines(watch: Mapping[str, str], old: Mapping[str, Any] | None, *, today: date | None = None, key: str | None = None,
              get: Callable[[Mapping[str, str], str], bytes] = newsdata_get, budget: int = 40, avoid: Iterable[str] = (),
              company_names: Iterable[str] = (), gap: float = NEWSDATA_GAP_S, with_companies: bool = True) -> dict[str, Any]:
    """All market headlines of the last 7 days and every headline per watched company. About 36 credits a night."""
    today = today or date.today()
    key = newsdata_key() if key is None else key
    if not key:
        return {"available": False, "reason": "no NewsData.io key", "items": [], "companies": {}}
    errors: list[str] = []
    spent = 0
    blocked = False
    last = [0.0]

    def ask(params: Mapping[str, str]) -> list[dict[str, str]] | None:
        nonlocal spent, blocked
        if spent >= budget or blocked:
            return None
        wait = gap - (time.monotonic() - last[0])
        if spent and wait > 0:
            time.sleep(wait)
        spent += 1
        last[0] = time.monotonic()
        try:
            return parse_newsdata(get({**params, "language": "en", "country": "in", "removeduplicate": "1", "size": "10"}, key), today)
        except Exception as exc:
            errors.append(str(exc)[:200])
            if getattr(exc, "status", None) == 429:
                blocked = True  # rate limited: stop for this build, keep last night's copies
            return None

    oldest = (today - timedelta(days=NEWSDATA_KEEP_DAYS)).isoformat()
    prev = dict(old or {})
    used_today = int(spent_today(today))
    budget = max(0, min(budget, DAILY_CREDIT_CAP - used_today))
    # every headline we fetch is shown (owner, 2026-11-22) except buy/sell calls and trade ideas (owner, 2026-11-27): see ADVICE
    market: list[dict[str, str]] = []
    first = ask({"category": "business", "q": "sensex OR nifty"})
    market += first or []
    page = ask({"category": "business"})
    pages = 1
    while page is not None:
        market += page
        if not page.next_page or pages >= MARKET_PAGES:
            break
        page = ask({"category": "business", "page": page.next_page})
        pages += 1
    seen = {_norm(t) for t in avoid}
    earlier = [i for i in (prev.get("items") or []) if i.get("day", "") >= oldest]
    items = dedupe(no_advice((market or []) + earlier), seen, MARKET_KEEP)
    companies: dict[str, list[dict[str, str]]] = {}
    old_co = prev.get("companies") or {}
    # company searches (one credit each) only when asked and when they fit under today's cap
    search = with_companies and budget - spent >= len(watch)
    for sym, name in watch.items():
        got = ask({"qInTitle": f'"{name}"'}) if search else None
        keep = [i for i in old_co.get(sym, []) if i.get("day", "") >= oldest]
        merged = dedupe(no_advice((got or []) + keep), set(), COMPANY_KEEP)
        if merged:
            companies[sym] = merged
    record_spent(today, spent)
    return {"available": bool(items) or bool(companies), "items": items, "companies": companies, "credit": NEWSDATA_CREDIT,
            "credits_used": spent, "credits_today": used_today + spent, "errors": errors[:3]}


def _ledger(path: Path | None = None) -> dict[str, int]:
    try:
        return {k: int(v) for k, v in json.loads((path or CREDIT_LEDGER).read_text(encoding="utf-8")).items()}
    except (OSError, ValueError, AttributeError):
        return {}


def spent_today(today: date, path: Path | None = None) -> int:
    return _ledger(path).get(today.isoformat(), 0)


def record_spent(today: date, spent: int, path: Path | None = None) -> None:
    path = path or CREDIT_LEDGER
    book = {k: v for k, v in _ledger(path).items() if k >= (today - timedelta(days=7)).isoformat()}
    book[today.isoformat()] = book.get(today.isoformat(), 0) + spent
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(book, sort_keys=True), encoding="utf-8")


# ---------- GDELT ----------

def gdelt_url(query: str, mode: str, timespan: str = "35d") -> str:
    return GDELT_DOC + "?" + urllib.parse.urlencode({"query": query, "mode": mode, "timespan": timespan, "format": "json"})


def parse_timeline(body: bytes) -> list[tuple[str, float]]:
    """[(YYYY-MM-DD, value)] from a GDELT DOC timeline (volume raw or tone).

    GDELT answers a bad or too-short query with plain text, not JSON; that is
    raised as a FetchError carrying the text, never read as an empty series."""
    text = body.decode("utf-8", errors="replace").strip()
    if not text.startswith("{"):
        raise FetchError(200, text or "empty answer")
    data = json.loads(text)
    series = (data.get("timeline") or [{}])[0].get("data") or []
    out = []
    for p in series:
        d = str(p.get("date", ""))
        if len(d) >= 8:
            out.append((f"{d[:4]}-{d[4:6]}-{d[6:8]}", float(p.get("value") or 0)))
    return out


def fill_days(points: Sequence[tuple[str, float]]) -> list[tuple[str, float]]:
    """GDELT leaves out days with no matching article; put them back as zero."""
    if not points:
        return []
    have = dict(points)
    day, last, out = date.fromisoformat(points[0][0]), date.fromisoformat(points[-1][0]), []
    while day <= last:
        out.append((day.isoformat(), have.get(day.isoformat(), 0.0)))
        day += timedelta(days=1)
    return out


def week_vs_usual(volume: Sequence[tuple[str, float]]) -> tuple[float, float] | None:
    """(last 7 calendar days total, average 7-day total over up to 28 days before).

    Needs at least two weeks of history; GDELT's 35-day answer often has 28-34 points."""
    vals = [v for _, v in fill_days(volume)]
    if len(vals) < 14:
        return None
    before = vals[-35:-7]
    return sum(vals[-7:]), sum(before) / (len(before) / 7)


class Gdelt:
    """Spaced GDELT requests with a per-build budget and a day-level cache."""

    def __init__(self, fetch: Fetch = http_get, cache: Path = GDELT_CACHE, budget: int = 60, gap: float = GDELT_GAP_S, today: date | None = None) -> None:
        self.fetch, self.cache_path, self.budget, self.gap = fetch, cache, budget, gap
        self.today = (today or date.today()).isoformat()
        self._last = 0.0
        self.failed = 0
        self.errors: list[str] = []
        self.blocked = False  # set after a request that still failed through the 429 backoff
        try:
            self.cache: dict[str, Any] = json.loads(cache.read_text(encoding="utf-8")) if cache.exists() else {}
        except ValueError:
            self.cache = {}

    def age(self, query: str, mode: str) -> int:
        """Days since this query was last answered (a large number if never)."""
        hit = self.cache.get(f"{mode}|{query}")
        return (date.fromisoformat(self.today) - date.fromisoformat(hit["day"])).days if hit else 9999

    def timeline(self, query: str, mode: str, max_age: int = 0) -> list[tuple[str, float]] | None:
        key = f"{mode}|{query}"
        hit = self.cache.get(key)
        if hit and self.age(query, mode) <= max_age:
            return [tuple(p) for p in hit["points"]]  # type: ignore[misc]
        if self.budget <= 0 or self.blocked:
            return [tuple(p) for p in hit["points"]] if hit else None  # type: ignore[misc]
        wait = self.gap - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        self.budget -= 1
        self._last = time.monotonic()
        try:
            points = parse_timeline(self.fetch(gdelt_url(query, mode)))
        except Exception as exc:
            self.failed += 1
            self.errors.append(f"{mode} {query}: {exc}"[:240])
            if getattr(exc, "status", None) == 429:
                self.blocked = True  # one request already waited 30 s and 120 s; stop asking this build
            self._last = time.monotonic()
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
    vol = fill_days(vol)[-days:]
    return {"available": True, "query": "Sensex or Nifty, Indian outlets", "days": [d for d, _ in vol], "volume": [round(v) for _, v in vol],
            "tone": [round(tmap[d], 2) if d in tmap else None for d, _ in vol], "credit": GDELT_CREDIT}


def entities_news(g: Gdelt, names: Mapping[str, str]) -> dict[str, list[float | None]]:
    """symbol -> [mentions this week, usual week, media tone or None]. Volume only; tone is added for the trending few."""
    out: dict[str, list[float | None]] = {}
    q = {sym: f'"{name}" sourcecountry:india' for sym, name in names.items()}
    # stalest first, so a build cut short by GDELT's limit still moves the whole list forward over a few nights
    for sym in sorted(q, key=lambda s: -g.age(q[s], "timelinevolraw")):
        wk = week_vs_usual(g.timeline(q[sym], "timelinevolraw", max_age=COMPANY_MAX_AGE) or [])
        if wk is not None:
            out[sym] = [round(wk[0]), round(wk[1], 1), None]
    return out


def add_tone(g: Gdelt, per: dict[str, list[float | None]], names: Mapping[str, str], symbols: Iterable[str]) -> None:
    for sym in symbols:
        tone = g.timeline(f'"{names[sym]}" sourcecountry:india', "timelinetone", max_age=COMPANY_MAX_AGE)
        recent = [v for _, v in (tone or [])[-7:] if v]
        if recent:
            per[sym][2] = round(sum(recent) / len(recent), 2)


def trending(per: Mapping[str, list[float]], names: Mapping[str, str], top: int = 8, min_week: int = 5) -> list[dict[str, Any]]:
    rows = []
    for sym, (week, usual, tone) in per.items():
        if week is None or usual is None or week < min_week or usual <= 0 or week <= usual:
            continue  # trending means more news than usual, nothing else
        rows.append({"symbol": sym, "name": names.get(sym, sym), "week": int(week), "usual": usual, "change": round((week / usual - 1) * 100), "tone": tone})
    rows.sort(key=lambda r: r["change"], reverse=True)
    return rows[:top]


def short_name(name: str) -> str:
    """'Reliance Industries Ltd' -> 'Reliance Industries' for a news search."""
    return re.sub(r"\s+(Ltd\.?|Limited|Corporation|Corp\.?|Company|Co\.?)$", "", name.strip(), flags=re.I)


def build(names: Mapping[str, str], *, fetch: Fetch = http_get, today: date | None = None, budget: int = 60, old: Mapping[str, Any] | None = None,
          all_names: Mapping[str, str] | None = None, with_companies: bool | None = None) -> dict[str, Any]:
    """The whole news payload. `names` are the companies to watch (symbol -> name), most important first."""
    items = update_pib(fetch, today=today)
    g = Gdelt(fetch, budget=budget, today=today)
    pl = pulse(g)
    wanted = {s: short_name(n) for s, n in names.items()}
    per = entities_news(g, wanted)
    trend = trending(per, {s: n for s, n in names.items()})
    add_tone(g, per, wanted, [r["symbol"] for r in trend])
    for r in trend:
        r["tone"] = per[r["symbol"]][2]
    g.save()
    heads = headlines({sym: short_name(n) for sym, n in names.items()}, (old or {}).get("headlines"), today=today, avoid=[i["title"] for i in items],
                      company_names=[short_name(n) for n in (all_names or names).values()],
                      with_companies=with_companies if with_companies is not None else os.environ.get("MM_NEWS_COMPANIES", "1").strip() != "0")
    return {
        "headlines": heads,
        "official": official(items),
        "pulse": pl,
        "trending": {"available": bool(trend), "items": trend, "credit": GDELT_CREDIT},
        "companies": per,
        "gdelt_failed": g.failed,
        "gdelt_errors": g.errors[:5],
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
