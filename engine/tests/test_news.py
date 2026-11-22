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
    assert len(calls) == 3  # budget stops the fourth request
    assert per["AAA"][0] == 280 and per["AAA"][2] == round((-1.5 * 4 + 0.5 * 3) / 7, 2)
    rows = news.trending(per, {"AAA": "Alpha Ltd"})
    assert rows[0]["change"] == 300 and rows[0]["name"] == "Alpha Ltd"
    g.save()
    g2 = news.Gdelt(lambda u: (_ for _ in ()).throw(RuntimeError("no")), cache=tmp_path / "g.json", budget=5, gap=0, today=date(2026, 11, 9))
    assert g2.timeline('"Alpha Ltd" sourcecountry:IN', "timelinevolraw") is not None  # answered from today's cache


def test_merge_last_good_keeps_old_sections():
    old = {"official": {"available": True, "items": [1]}, "pulse": {"available": True}, "trending": {"available": False}, "companies": {"A": [1, 1, 0]}}
    new = {"official": {"available": False}, "pulse": {"available": False}, "trending": {"available": False}, "companies": {}}
    out = news.merge_last_good(new, old)
    assert out["official"]["stale"] and out["pulse"]["stale"] and out["companies"] == {"A": [1, 1, 0]}


def test_short_name_and_watchlist():
    assert news.short_name("Reliance Industries Ltd") == "Reliance Industries"
    firms = {"A": {"sh": 10, "n": "A Ltd"}, "B": {"sh": 1, "n": "B Ltd"}, "C": {"n": "C Ltd"}}
    assert list(news.watchlist({"A": 5, "B": 100, "C": 1}, firms, limit=1)) == ["B"]
