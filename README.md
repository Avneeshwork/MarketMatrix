# MarketMatrix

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
