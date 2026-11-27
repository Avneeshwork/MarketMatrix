import json
from datetime import date
from pathlib import Path

from mmengine import news

FIX = Path(__file__).parent / "fixtures" / "news"


def test_parse_pib_feed_keeps_title_link_and_id():
    items = news.parse_pib((FIX / "pib_feed.xml").read_bytes())
    assert len(items) >= 10
    assert all(i["url"].startswith("https://pib.gov.in/PressReleasePage.aspx?PRID=") and i["id"].isdigit() for i in items)
    assert all("&amp;" not in i["title"] for i in items)


def test_economy_filter():
    assert news.is_economy("CPI inflation for October 2026 released by MoSPI")
    assert news.is_economy("GST collections rise 9% in November")
    assert not news.is_economy("Renowned Actor Unpacks the Art of Characterisation at IFFI 2026")


def test_pib_store_dates_items_on_first_sight(tmp_path):
    feed = (b'<rss><channel><item><title>GDP grows 7.1% in Q2</title><link>https://pib.gov.in/x?PRID=11</link></item>'
            b'<item><title>Film festival opens</title><link>https://pib.gov.in/x?PRID=12</link></item></channel></rss>')
    store = tmp_path / "pib.jsonl"
    first = news.update_pib(lambda url: feed, store=store, today=date(2026, 11, 21))
    again = news.update_pib(lambda url: feed, store=store, today=date(2026, 11, 22))
    assert [i["id"] for i in first] == ["11"] and again[0]["day"] == "2026-11-21"


def test_failed_pib_fetch_keeps_store(tmp_path):
    def boom(url):
        raise RuntimeError("down")
    assert news.update_pib(boom, store=tmp_path / "none.jsonl") == []


def test_timeline_and_week_vs_usual():
    vol = news.parse_timeline((FIX / "gdelt_vol.json").read_bytes())
    assert vol[0] == ("2026-10-01", 10.0) and len(vol) == 40
    week, usual = news.week_vs_usual(vol)
    assert week == 40 * 7 and usual == 10 * 7


def test_gdelt_budget_cache_and_trending(tmp_path):
    calls = []

    def fetch(url):
        calls.append(url)
        return (FIX / ("gdelt_tone.json" if "timelinetone" in url else "gdelt_vol.json")).read_bytes()

    g = news.Gdelt(fetch, cache=tmp_path / "g.json", budget=3, gap=0, today=date(2026, 11, 9))
    per = news.entities_news(g, {"AAA": "Alpha Ltd", "BBB": "Beta Ltd"})
    assert len(calls) == 2  # volume only, one request per company
    news.add_tone(g, per, {"AAA": "Alpha Ltd"}, ["AAA"])
    assert len(calls) == 3
    assert per["AAA"][0] == 280 and per["AAA"][2] == round((-1.5 * 4 + 0.5 * 3) / 7, 2) and per["BBB"][2] is None
    rows = news.trending(per, {"AAA": "Alpha Ltd"})
    assert rows[0]["change"] == 300 and rows[0]["name"] == "Alpha Ltd"
    g.save()
    g2 = news.Gdelt(lambda u: (_ for _ in ()).throw(RuntimeError("no")), cache=tmp_path / "g.json", budget=5, gap=0, today=date(2026, 11, 9))
    assert g2.timeline('"Alpha Ltd" sourcecountry:india', "timelinevolraw") is not None  # answered from today's cache


def test_merge_last_good_keeps_old_sections():
    old = {"official": {"available": True, "items": [1]}, "pulse": {"available": True}, "trending": {"available": False}, "companies": {"A": [1, 1, 0]}}
    new = {"official": {"available": False}, "pulse": {"available": False}, "trending": {"available": False}, "companies": {}}
    out = news.merge_last_good(new, old)
    assert out["official"]["stale"] and out["pulse"]["stale"] and out["companies"] == {"A": [1, 1, 0]}


def test_short_name_and_watchlist():
    assert news.short_name("Reliance Industries Ltd") == "Reliance Industries"
    firms = {"A": {"sh": 10, "n": "A Ltd"}, "B": {"sh": 1, "n": "B Ltd"}, "C": {"n": "C Ltd"}}
    assert list(news.watchlist({"A": 5, "B": 100, "C": 1}, firms, limit=1)) == ["B"]


def test_plain_text_answer_is_an_error_not_an_empty_series():
    import pytest
    with pytest.raises(news.FetchError) as err:
        news.parse_timeline(b"Your search contained a keyword that was too short.")
    assert "too short" in str(err.value)


def test_429_stops_further_gdelt_requests_this_build(tmp_path):
    calls = []

    def fetch(url):
        calls.append(url)
        raise news.FetchError(429, "Please limit requests to one every 5 seconds")

    g = news.Gdelt(fetch, cache=tmp_path / "g.json", budget=10, gap=0)
    assert g.timeline("(a OR b) sourcecountry:india", "timelinevolraw") is None
    assert g.timeline("(c OR d) sourcecountry:india", "timelinevolraw") is None
    assert len(calls) == 1 and g.blocked and "429" in g.errors[0]


def test_http_get_waits_on_429(monkeypatch):
    import io
    import urllib.error

    def boom(req, timeout):
        raise urllib.error.HTTPError(req.full_url, 429, "Too Many", {}, io.BytesIO(b"Please limit requests"))

    monkeypatch.setattr(news.urllib.request, "urlopen", boom)
    waited = []
    import pytest
    with pytest.raises(news.FetchError) as err:
        news.http_get("https://api.gdeltproject.org/api/v2/doc/doc?x", sleep=waited.append)
    assert waited == [30.0, 120.0] and err.value.status == 429 and "limit" in err.value.text


def test_week_vs_usual_fills_days_gdelt_left_out():
    pts = [(f"2026-11-{d:02d}", 10.0) for d in range(1, 29) if d not in (5, 17)]
    week, usual = news.week_vs_usual(pts)
    assert week == 70.0  # 22-28 Nov, all present
    assert usual == (19 * 10.0) / 3  # 1-21 Nov is 3 weeks, two of its days missing (zero)


def test_trending_lists_only_rises_and_stale_names_go_first(tmp_path):
    rows = news.trending({"UP": [30, 10.0, 0.5], "DOWN": [5, 50.0, None]}, {"UP": "Up Ltd", "DOWN": "Down Ltd"})
    assert [r["symbol"] for r in rows] == ["UP"]
    asked = []

    def fetch(url):
        asked.append(url)
        return (FIX / "gdelt_vol.json").read_bytes()

    g = news.Gdelt(fetch, cache=tmp_path / "g.json", budget=1, gap=0, today=date(2026, 11, 9))
    g.cache['timelinevolraw|"Old" sourcecountry:india'] = {"day": "2026-11-08", "points": [["2026-11-01", 1.0]]}
    news.entities_news(g, {"OLD": "Old", "NEW": "New"})
    assert len(asked) == 1 and "New" in asked[0]  # never-asked name first; yesterday's answer reused


def test_parse_newsdata_keeps_headline_source_link_only_last_7_days():
    items = news.parse_newsdata((FIX / "newsdata_latest.json").read_bytes(), today=date(2026, 11, 22))
    assert [i["title"] for i in items] == ["Sensex climbs 400 points as banks rally", "Sensex climbs 400 points as banks rally!"]
    assert set(items[0]) == {"title", "source", "url", "day"} and items[0]["source"] == "Example News"


def test_newsdata_error_answer_is_an_error():
    import pytest
    with pytest.raises(news.FetchError):
        news.parse_newsdata(b'{"status": "error", "results": {"message": "API key invalid"}}', today=date(2026, 11, 22))


def test_dedupe_across_sources():
    items = news.parse_newsdata((FIX / "newsdata_latest.json").read_bytes(), today=date(2026, 11, 22))
    assert len(news.dedupe(items)) == 1
    assert news.dedupe(items, seen={news._norm("Sensex climbs 400 points as banks rally")}) == []


def test_headlines_hidden_without_key_and_key_never_in_payload():
    out = news.headlines({"RELIANCE": "Reliance Industries"}, None, key="")
    assert out["available"] is False and out["items"] == []
    asked = []

    def get(params, key):
        asked.append((dict(params), key))
        return (FIX / "newsdata_latest.json").read_bytes()

    out = news.headlines({"RELIANCE": "Reliance Industries"}, None, today=date(2026, 11, 22), key="SECRET123", get=get, gap=0)
    assert out["available"] and len(out["items"]) == 1 and out["companies"]["RELIANCE"]
    assert "SECRET123" not in json.dumps(out) and all("apikey" not in p for p, _ in asked)
    assert asked[0][0]["country"] == "in" and asked[0][0]["category"] == "business" and asked[0][0]["q"] == "sensex OR nifty"
    assert out["credits_used"] == 3  # sensex/nifty query, business page (no next page in the sample), one company


def test_failed_fetch_keeps_last_good_headlines():
    def get(params, key):
        raise news.FetchError(500, "down")
    old = {"items": [{"title": "Sensex old story", "url": "https://x", "source": "X", "day": "2026-11-20"}], "companies": {}}
    out = news.headlines({}, old, today=date(2026, 11, 22), key="k", get=get, gap=0)
    assert out["items"] == old["items"] and out["errors"]


def test_next_page_is_followed_up_to_the_cap():
    pages = []

    def get(params, key):
        pages.append(params.get("page"))
        body = json.loads((FIX / "newsdata_latest.json").read_text())
        body["nextPage"] = f"p{len(pages)}"
        for k, a in enumerate(body["results"]):
            a["link"] = f"https://example.com/{len(pages)}/{k}"
            a["title"] = f"Story {len(pages)}-{k}"
        return json.dumps(body).encode()

    out = news.headlines({}, None, today=date(2026, 11, 22), key="k", get=get, gap=0)
    assert pages[0] is None and pages[1] is None and pages[2:] == ["p2", "p3", "p4", "p5"]
    assert out["credits_used"] == 1 + news.MARKET_PAGES and len(out["items"]) == 2 * (1 + news.MARKET_PAGES)


def _fake_get(calls):
    def get(params, key):
        calls.append(dict(params))
        return json.dumps({"status": "success", "results": [{"title": f"Story {len(calls)}", "link": f"https://x.in/{len(calls)}", "pubDate": "2026-11-24 08:00:00", "source_name": "X"}]}).encode()
    return get


def test_market_only_run_skips_company_searches_and_counts_credits():
    calls: list = []
    out = news.headlines({"RELIANCE": "Reliance", "TCS": "TCS"}, None, today=date(2026, 11, 24), key="k", get=_fake_get(calls), gap=0, with_companies=False)
    assert not any("qInTitle" in c for c in calls)
    assert news.spent_today(date(2026, 11, 24)) == out["credits_used"] == len(calls)


def test_daily_cap_stops_company_searches():
    news.record_spent(date(2026, 11, 24), news.DAILY_CREDIT_CAP - 3)
    calls: list = []
    out = news.headlines({"RELIANCE": "Reliance", "TCS": "TCS"}, None, today=date(2026, 11, 24), key="k", get=_fake_get(calls), gap=0)
    assert len(calls) <= 3 and not any("qInTitle" in c for c in calls)
    assert out["credits_today"] <= news.DAILY_CREDIT_CAP


def test_advice_headlines_are_dropped():
    calls = [
        "Stocks To Buy: Nagaraj Shetti Of HDFC Securities Picks These Two Shares For Short-Term",
        "Jefferies Names 10 Stocks To Buy As India Defies A 20-Year Earnings Trend",
        "Stocks to watch: Urban Company, Leela Palaces, Waaree Renewable, KPI Green",
        "Trading Plan: Can Nifty 50 defend 25,800, Bank Nifty hold above 63,000?",
        "Buy Infosys, target Rs 1,900: Motilal Oswal",
        "Sell Paytm with a stop loss at 820",
        "GIFT Nifty down 71 pts; IGI, Tata firms among top stocks in focus",
    ]
    facts = [
        "GIFT Nifty loses steam: Can Rs 11,474 crore of institutional buying keep Dalal Street's rally alive?",
        "Markets sell-off deepens as FIIs pull out Rs 4,000 crore",
        "Reliance Industries promoters increase holdings: Check details",
        "Europe's biggest technology company SAP is planning to cut 10,000 jobs",
    ]
    assert all(news.is_advice(t) for t in calls)
    assert not any(news.is_advice(t) for t in facts)
    rows = [{"title": t, "url": f"https://x/{k}", "day": "2026-11-27"} for k, t in enumerate(calls + facts)]
    assert [r["title"] for r in news.no_advice(rows)] == facts
