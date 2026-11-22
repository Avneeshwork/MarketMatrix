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
