# InsideMarket web panels

React panels and helpers copied from EulerLab and made standalone:
market context (pulse, indices, sectors, positioning, highs and lows,
delivery), FII/DII flows, deals and filings, options (OI tracker, vol surface,
straddle history, smile, max pain, gamma, payoff builder), the market brief
(trimmed to "what happened" only) and a SIP calculator.

- `lib/api.ts` is a slim client for the InsideMarket public data API (`/v1`),
  with only the calls these panels use. It sends the visitor's session token
  so quotas and scrape checks apply.
- Every payload carries `updated_at`. Wrap a panel in `UpdatedProvider` (the
  exported panels already do) and every heading shows
  "Last updated <date>, <time> IST".

```
cd web
npm install
npm run typecheck
npm test
```
