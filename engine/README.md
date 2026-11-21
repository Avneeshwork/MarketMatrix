# mmengine: InsideMarket data engine

The Python side of InsideMarket. It lands NSE end-of-day files, builds the
market context, options analytics, FII/DII flows and deals and filings, and
writes the JSON files the public site serves.

This code started as a copy of EulerLab's modules and now lives here on its
own. Nothing imports EulerLab, and nothing here trades or calls a broker.

## What is in it

| Module | What it does |
|---|---|
| `options/iv.py` | Black-76 price, implied-vol solver, Greeks |
| `options/analytics.py` | max pain, put-call ratio, smile, gamma exposure, ATM strike |
| `options/chain.py`, `arbitrage.py`, `history.py` | chains from the F&O bhavcopy, parity-fitted forward, daily straddle/IV |
| `market_context.py`, `market_pulse.py` | index strip, valuation percentile, sectors, breadth, positioning, delivery, pulse cards, expected move |
| `market_reports.py` | bulk/block deals, F&O ban, MTF, short selling, SLBM, SAST, insider trades, pledges, IPOs |
| `ingest/` | NSE bhavcopy and daily files, participant OI, FII/DII cash, board meetings, results calendar, holidays |
| `features/panel.py`, `corp_actions/`, `master/`, `bitemporal/`, `quality/` | the price panel with split and bonus adjustment, instrument identity, data checks |
| `publish.py` | writes allowlisted public JSON, each stamped with `updated_at` |

## What was left out on purpose

- Remote storage (EulerLab's Backblaze bucket). The engine reads its own
  `data/landing` folder only.
- Third-party FII/DII backfills (Trendlyne, Groww, Stockezee): not licensed for republishing.
- Screener.in fundamentals, TradingView macro, model screeners, forecasts,
  strategies, fair value, broker, order and live-money code.

## Use

```
cd engine
pip install -e '.[test]'
pytest            # 393 tests, all offline
```

`MM_DATA_DIR` sets the data folder (default `./data`).

## Data sources to clear before launch

`ingest/fii_dii_cash.py` and `ingest/holidays.py` call `nseindia.com/api/...`
and `ingest/fetch.py` opens an NSE session first. Archive files
(`nsearchives.nseindia.com`) are the safer source. Confirm NSE's data terms,
or buy a licensed feed, before the public site depends on any of them.
