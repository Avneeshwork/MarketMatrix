# MarketMatrix

A free, educational Indian market site. Phase 1 is **Market Pulse**: an end-of-day dashboard of indices, sectors, FII/DII flows, breadth, delivery and the results calendar. It names no stock to buy or sell.

## Standing priorities

1. **Security first.** Data can't leak and is hard to scrape. The site only reads an allowlisted nightly export from EulerLab, has no public data API, and has no path back into EulerLab.
2. **Easy to use.** The home page answers "what did the market do today?" before you scroll.
3. **Near-instant loads.** Pre-built static HTML at the edge, inline SVG charts, no web fonts, almost no JavaScript.

## What's here

| Path | What it is |
| --- | --- |
| `mockup/index.html` | The Market Pulse UI mockup. Open it in a browser. All numbers are **sample data**. |
| `mockup/build.py` | Builds the page from the export: every number and chart is rendered to HTML/SVG at build time. `python3 mockup/build.py` |
| `mockup/data/sample-pulse.json` | Sample export in the shape of the planned allowlist. |
| `mockup/_headers` | Security and cache headers for Cloudflare Pages. |
| `mockup/robots.txt` | Lets search engines in, keeps AI-training crawlers out. |

The mockup itself follows the production rules: one request, about 9 KB compressed, a hash-based Content Security Policy that allows no outside resources, 0.4 KB of JavaScript (theme toggle only), and it works with JavaScript off.

The full architecture (trust zones, export allowlist, anti-scraping layers, web security, latency budgets) lives in the "Market Pulse: Security-First Architecture" doc.
