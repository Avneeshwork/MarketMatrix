# InsideMarket

A free, educational Indian market site. Phase 1 is **Market Pulse**: an end-of-day dashboard of indices, sectors, FII/DII flows, breadth, delivery and the results calendar. It names no stock to buy or sell.

## Standing priorities

1. **Security first.** Data can't leak and is hard to scrape. The site only reads an allowlisted nightly export from EulerLab, has no public data API, and has no path back into EulerLab.
2. **Easy to use.** The home page answers "what did the market do today?" before you scroll.
3. **Near-instant loads.** Pre-built static HTML at the edge, inline SVG charts, no web fonts, almost no JavaScript.

## What's here

| Path | What it is |
| --- | --- |
| `mockup/index.html` | The mockup: market home page, all-stocks screener, company pages. Open it in a browser. All numbers are **sample data**. |
| `mockup/src/` | Source: `shell.html`, `app.css`, `app.js` (vanilla JS, no libraries). |
| `mockup/build.py` | Packs the source into one file with a hash-based Content Security Policy. `python3 mockup/build.py` |
| `mockup/_headers` | Security and cache headers for Cloudflare Pages. |
| `mockup/robots.txt` | Lets search engines in, keeps AI-training crawlers out. |

The mockup is about 22 KB compressed with no frameworks; charts are SVG and search, filters and charts run in the browser. In production the home and company pages are pre-rendered at build time, fonts are self-hosted, and the screener queries a rate-limited service that returns at most 50 rows per request.

The full architecture (trust zones, export allowlist, anti-scraping layers, web security, latency budgets) lives in the "Market Pulse: Security-First Architecture" doc.

## Repository layout

- `mockup/` the fast single-file UI mockup (vanilla JS, SVG charts, strict CSP).
- `engine/` the Python data engine (`mmengine`), copied from EulerLab and now
  independent: NSE ingest, market context, options analytics, deals and
  filings, and the allowlisted public export. 393 offline tests.
- `web/` the React panels and a slim data client, copied from EulerLab and
  trimmed to educational content only.

Every number on the site shows when it was last updated (date and time, IST).

### Company names, sectors and yearly results

`engine/src/mmengine/companies.py` reads four files EulerLab already keeps in
`~/EulerLab/data/derived` (or `MM_EULERLAB_DATA`): NSE names, NSE sectors,
yearly financials and the company digest. It writes `data/public/companies.json`
(one row per stock) and `data/public/fin/<SYMBOL>.json` (six years of results).
The read is one-way and local; nothing goes back to EulerLab. The yearly
financials come from Screener.in; the owner chose on 2026-11-21 to show them
despite its terms. If those files are missing, the screener still works on
prices alone.

Quarterly results, balance sheet, cash flow, ratios and shareholding come from
EulerLab's latest Screener snapshot per company. `tools/sync_fundamentals.py`
(run by `./run.sh` with EulerLab's Python) copies them into
`data/cache/screener/`; `engine/src/mmengine/company_pages.py` turns each into
`data/public/fin/<SYMBOL>.json`, together with 60 sessions of NSE delivery and
volume.

News comes only from sources whose terms allow it: PIB press releases (title and
link) and GDELT counts and tone (never headlines). See `docs/news-sources.md`
for the terms checked and the sources left out (RBI, SEBI, NSE filings).

The footer on every page says InsideMarket is not registered with SEBI as an
Investment Adviser or Research Analyst, and links to the Disclaimer, Privacy,
Terms and Contact pages (`mockup/src/legal.js`; set `CONTACT_EMAIL` there). The
options strategy builder runs on a made-up index, never on market prices.

## Run it on your own computer

1. Make a Backblaze application key just for this site: bucket `eulerdata`, prefix `nse/`, **Read Only**.
2. `cp .env.example .env` and put the key ID and key in `.env`. Never commit `.env` or paste the key anywhere else.
3. `./run.sh` builds the data from Backblaze (the first run takes a few minutes) and serves the site on http://127.0.0.1:8080. `./run.sh --serve-only` skips the rebuild.

Needs Python 3.12 or newer. The server listens on this machine only. Cards still on sample data say so.

## Commands

`make help` lists everyday commands: `make status` (is the site up?), `make start` / `make stop` / `make restart` (the site keeps running after Terminal closes), `make logs`, `make build` and `make deploy-page` (rebuild the page, then restart), `make admin`, `make test`. `make data` is the slow full rebuild that the 19:30 weekday job already runs.

## Lessons

The Learn pages show lessons written in a small admin panel.

1. Lessons use the site's B2 key and live under `insidemarket/learn/`; `MM_LEARN_KEY_ID`/`MM_LEARN_APP_KEY` are optional, for a separate key. Nothing to set up if the site's key (`MM_STORE_*`, or `MM_B2_KEY_ID` / `MM_B2_APP_KEY`) is already in `.env`.
2. `./admin.sh` asks for an admin password the first time (saved in `.env` as a hash), then opens http://127.0.0.1:8081. It listens on this computer only. `./admin.sh --set-password` changes the password.
3. Write lessons from blocks (text, headings, images, videos, callouts, tables, quizzes and more), or import one from PDF, Word, Markdown, HTML, a Google Docs link or a .zip. Publish, and the site shows it within two minutes.

Lessons and their media live only in the bucket, under `insidemarket/learn/`. The site reads the published ones with the same key.


## Going live on Vercel

`api/index.py` is one Python function that serves the whole site the way
`serve.py` does on the Mac: the page with today's data inside it, `/v1/*.json`,
lessons and lesson images. It reads the nightly build from the private bucket
(`eulerdata/insidemarket/public/bundle.tar.gz`) on a cold start and reloads
when a newer build lands (checked at most every 5 minutes). `vercel.json` builds
it with `@vercel/python` and sends every path to it; the function sets the
production headers.

1. In Vercel, import `Avneeshwork/MarketMatrix`. Framework preset: Other. Leave
   the build settings as they are; `vercel.json` sets them.
2. Settings → Environment Variables (Production): `MM_B2_KEY_ID` and
   `MM_B2_APP_KEY`, the same values as in `.env`. Never commit them.
3. Deploy. The first visit after a quiet spell takes about 10 seconds while the
   data loads; later visits are instant.

The data still comes from the 19:30 weekday build on the Mac, which uploads to
the bucket; Vercel only reads it.
