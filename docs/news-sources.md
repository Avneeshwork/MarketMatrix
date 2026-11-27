# News sources: what we may show, and why

Question: which free sources can InsideMarket show news from, legally?
Checked 2026-11-22. Re-check every six months; terms change.

## Used

| Source | What we show | Terms (fetched 2026-11-22) |
|---|---|---|
| PIB, Press Information Bureau | Title, date first seen, link to the release. Economy and market items only (keyword filter). "Source: PIB" on the card. | PIB's copyright policy allows reproduction free of charge without prior approval, accurately and not in a misleading context; third-party material excluded. https://pib.gov.in/Content/102_2_Copyright-Policy.aspx (read through a search snippet; the page refused our fetcher with HTTP 403). |
| GDELT DOC 2.0 API | Daily article counts and average tone only: the Market "News pulse", "Trending in the news" and the company "In the news this week" line. Never titles or text. | "available for unlimited and unrestricted use for any academic, commercial, or governmental use of any kind without fee"; use "must include a citation to the GDELT Project and a link" — https://www.gdeltproject.org/about.html. Every GDELT element links "Data: The GDELT Project". |

PIB feed: https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3&reg=3 (English, about 20 latest items, no dates or ministry, so the build dates items on first sight and keeps a rolling store in `data/derived/pib_news.jsonl`).

GDELT asks for at most one request every 5 seconds. The build spaces requests 6 s apart, caps them at 64 per build (market pulse plus the 30 largest companies, volume and tone each), and caches each answer for the day.

## Not used, and why

| Source | Finding |
|---|---|
| RBI press releases | RBI's disclaimer: linking to the home page needs written notice, and linking to any inner page needs prior permission. https://www.rbi.org.in/Scripts/Disclaimer.aspx |
| SEBI press releases | SEBI's website policy says reproducing material needs authorisation from the copyright holder. https://www.sebi.gov.in/website-policy.html (from a search summary; the page was not fetched in full). |
| NSE / BSE corporate announcements | NSE describes announcements as corporate data offered by subscription under an agreement (https://www.nseindia.com/market-data/corporate-data-subscription). NSE and BSE terms pages could not be fetched (timeout, 403). Company filings stay off until a licence or written permission. |
| Publisher RSS (Economic Times and others), Google News RSS | No terms found that allow display on another site; Google News feeds are for personal use. Headlines belong to the publishers. |

## Open questions
- Ask RBI and SEBI for permission to link to press releases; both would add useful official news.
- Ask NSE Data & Analytics about displaying announcements, or link only to the company's own investor page.

## Other free news APIs (checked 2026-11-22)

Question from the owner: can we show news from Yahoo Finance or another free source?

| Provider | Free plan on a public site? | Deciding text |
|---|---|---|
| Yahoo Finance | No. There is no official news API, and the `yfinance` library scrapes Yahoo's pages. | Terms: "you may not access or reuse the Services, or any portion thereof, for any commercial purpose"; API terms forbid deriving income. https://legal.yahoo.com/us/en/yahoo/terms/otos/index.html |
| Finnhub | No | "All plan listed on Finnhub website is strictly for personal use unless explicitly stated otherwise." https://finnhub.io/terms-of-service |
| Marketaux | No | Licence "solely for your personal, non-commercial use." https://www.marketaux.com/tos |
| NewsData.io | No | Free plan "For testing & personal projects"; API licence "for personal or internal business purposes"; attribution "Powered by NewsData.io API" required. https://newsdata.io/pricing , https://newsdata.io/terms |
| NewsAPI.org | No | Developer plan "cannot be used in a staging or production environment (including internally)." https://newsapi.org/pricing |
| GNews | Only while the site is non-commercial | Free plan "For trying the API and for non-commercial projects"; "A commercial project requires a paid plan for as long as it uses GNews API." Content cut to 250 characters, 100 requests a day. https://gnews.io/pricing , https://gnews.io/terms |

The only free option is GNews, and only while InsideMarket earns nothing: no ads, no subscriptions, no sponsorships. Its articles stay the publishers' property, so we would show the headline, the source name and a link, never the text. The day the site earns money, it needs GNews's paid plan. The GNews account and API key must be created by the owner and kept in `.env`.

## NewsData.io headlines (owner's choice, 2026-11-22)

Built so it runs only when `NEWSDATA_API_KEY` is set in `.env`; with no key the
cards stay hidden. Each night the build asks `/api/1/latest` (country `in`,
language `en`, category `business`, query "sensex OR nifty") and then one
title query for each of the 30 largest companies: about 32 of the 200 free
credits. It keeps only the headline, source name, date and link, from the last
7 days, removes repeats, and shows "Powered by NewsData.io" on every list as
their terms require. The key travels in the `X-ACCESS-KEY` header and is never
written to a URL, a log line or the public JSON.

Caution, from their own pages on 2026-11-22: the free plan is "For testing &
personal projects" and the API licence is "for personal or internal business
purposes" (https://newsdata.io/pricing , https://newsdata.io/terms). A public,
ad-supported site would need a paid plan.

## Buy/sell headlines are dropped (owner, 2026-11-27)

InsideMarket is not registered with SEBI as an Investment Adviser or Research
Analyst, so it must not pass on other people's recommendations under its own
name. Any headline that reads as a buy/sell call, target, stop-loss, "stocks to
watch", "picks" or a trading plan is dropped (`ADVICE` in
`engine/src/mmengine/news.py`, mirrored in `mockup/src/app.js` so headlines
already stored are hidden too). Every headline list carries a note that the
headlines are third-party, linked to the original, and not endorsed.
