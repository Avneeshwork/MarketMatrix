/**
 * Data client for the MarketMatrix panels.
 *
 * Trimmed from EulerLab's web/lib/api.ts to only the calls and types these
 * panels use. Broker, order, live-money, agent and research endpoints were
 * left behind on purpose. Paths point at the MarketMatrix public data API.
 */

export type OptionHistoryPoint = {
  day: string;
  expiry: string;
  days_to_expiry: number;
  forward: number | null;
  atm_strike: number;
  call: number;
  put: number;
  straddle: number;
  atm_iv: number | null;
  pcr_oi: number | null;
  max_pain: number | null;
  traded: boolean;
};

export type OptionHistory = {
  /** When this payload was last refreshed (ISO time). Shown as "Last updated". */
  updated_at?: string;
  ok: boolean;
  error?: string;
  underlying?: string;
  points?: OptionHistoryPoint[];
  skipped: string[];
};

/** One chain as the options endpoint returns it. */
export type OptionChain = Awaited<ReturnType<(typeof api)['optionChain']>>;

export type Bar = {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type History = {
  /** When this payload was last refreshed (ISO time). Shown as "Last updated". */
  updated_at?: string;
  ok: boolean;
  error?: string;
  symbol?: string;
  asset_class?: string;
  bars: Bar[];
  /** Where the bars came from — "price panel", "crypto archive". */
  source?: string;
  first?: string;
  last?: string;
  /** Equity bars back-adjusted for splits and bonuses. */
  adjusted?: boolean;
};

export type Instrument = {
  symbol: string;
  asset_class: string;
  has_daily: boolean;
  has_minute: boolean;
  rank: number;
  // A scheme code is not a name. Empty for equities and crypto, where the
  // ticker already is one.
  name?: string;
  detail?: string;
};

export type InstrumentList = {
  ok: boolean;
  error?: string;
  batches: string[];
  batch_caveat: string;
  // Classes with data on disk. Anything absent here has no instruments to show.
  asset_classes: string[];
  instruments: Instrument[];
};

/** `/api/market-context` (research 120): context a trader reads before the
 *  open. Each section can be unavailable on its own, with a reason. */
export type Unavailable = { available: false; reason: string };

export type Horizon = '1d' | '1w' | '1m' | '3m' | '1y';

export type IndexTrend = {
  name: string;
  as_of: string;
  close: number;
  change: Record<Horizon, number | null>;
  spark: number[];
};

export type ValuationCell = {
  value: number;
  percentile: number | null;
  median: number | null;
  low: number | null;
  high: number | null;
  since: string;
} | null;
/** One verdict card. The gauge fields depend on `key`: Trend draws `spark`
 *  against `spark_average`; Participation and Fear draw `value` on a 0-100
 *  dial with `zones`; Big money draws `value` (0-1) with its `usual` tick. */
export type PulseCard = {
  key: 'trend' | 'participation' | 'fear' | 'money';
  title: string;
  word: string;
  direction: 'up' | 'down' | 'flat';
  tone: 'good' | 'bad' | 'neutral';
  info: string;
  value: number;
  zones?: [number, number];
  spark?: number[];
  spark_average?: number[];
  close?: number;
  average?: number;
  new_highs?: number;
  new_lows?: number;
  level?: number;
  median?: number;
  usual?: number | null;
  percentile?: number;
  /** Trend (Faber): the month-end the word was read on, today's fall from the
   *  52-week high, and its band ("Correction", "Bear market") if any. */
  month_end?: string;
  drawdown?: number;
  badge?: string | null;
  /** Participation: the High-Low Index that confirms it, the 50-day share
   *  and its extreme tag ("Washed out", "Stretched") if any. */
  high_low?: number;
  above_50?: number | null;
  tag?: string | null;
};
/** `/api/market-reports`: the Deals & filings tab (ADR-096). Each section
 *  either carries its data or says why it is missing. */
type Section<T> = ({ available: true } & T) | { available: false; reason: string };

export type Deal = {
  date: string;
  kind: 'bulk' | 'block';
  symbol: string;
  client: string;
  side: string;
  qty: number;
  price: number;
  value_cr: number;
};

export type DealClient = { client: string; buy_cr: number; sell_cr: number; net_cr: number };

export type MtfRow = { symbol: string; cr: number; change: number | null };

export type SastFiling = {
  time: string;
  symbol: string;
  company: string;
  who: string;
  promoter: boolean;
  side: string;
  shares: number;
  pct: number;
  after_pct: number;
  mode: string;
};

export type InsiderFiling = {
  time: string;
  symbol: string;
  company: string;
  regulation: string;
  type: string;
  link: string;
};

export type MarketReports = {
  /** When this payload was last refreshed (ISO time). Shown as "Last updated". */
  updated_at?: string;
  ok: boolean;
  reason?: string;
  built_at?: string;
  deals?: Section<{
    as_of: string;
    since: string;
    today: Deal[];
    today_count: number;
    largest: Deal[];
    buyers: DealClient[];
    sellers: DealClient[];
    count: number;
  }>;
  ban?: Section<{ as_of: string; symbols: string[]; added: string[]; removed: string[] }>;
  mtf?: Section<{
    as_of: string;
    compared_with: string;
    totals_cr: Record<string, number>;
    largest: MtfRow[];
    rising: MtfRow[];
    falling: MtfRow[];
  }>;
  shorts?: Section<{
    as_of: string;
    short_sold: { symbol: string; qty: number }[];
    short_count: number;
    slbm_as_of: string | null;
    lent: { symbol: string; qty: number; fee: number }[];
  }>;
  filings?: Section<{ days: number; sast: SastFiling[]; insider: InsiderFiling[]; insider_count: number }>;
  pledges?: Section<{
    as_of: string;
    count: number;
    top: {
      company: string;
      of_promoter_pct: number;
      of_company_pct: number;
      promoter_pct: number;
      quarter: string;
    }[];
  }>;
  ipos?: Section<{
    as_of: string;
    open: {
      symbol: string;
      company: string;
      opens: string;
      closes: string;
      price: string;
      subscribed: number;
      series: string;
    }[];
    listed: { symbol: string; company: string; listed: string; price: string; series: string }[];
  }>;
};

export type MarketContext = {
  /** When this payload was last refreshed (ISO time). Shown as "Last updated". */
  updated_at?: string;
  ok: boolean;
  pulse: { available: true; cards: PulseCard[]; note: string } | Unavailable;
  strip:
    | {
        available: true;
        indices: IndexTrend[];
        vix: { level: number; percentile_1y: number | null; median_1y: number; note: string } | null;
        gsec_note: string;
      }
    | Unavailable;
  valuation:
    | {
        available: true;
        indices: { name: string; as_of: string; since: string; pe: ValuationCell; pb: ValuationCell; dy: ValuationCell }[];
        note: string;
      }
    | Unavailable;
  sectors:
    | {
        available: true;
        benchmark: string;
        sectors: {
          name: string;
          change_1d: number | null;
          relative: { '1w': number | null; '1m': number | null; '3m': number | null };
          momentum: number | null;
          rising: boolean;
          phase: 'leading' | 'weakening' | 'lagging' | 'improving' | null;
          /** Weekly [3M vs Nifty, momentum] points, oldest first; the last is today. */
          trail?: [number | null, number | null][];
        }[];
        note: string;
      }
    | Unavailable;
  breadth:
    | {
        available: true;
        as_of: string;
        stocks: number;
        latest: {
          above_20: number | null;
          above_50: number | null;
          above_200: number | null;
          new_highs: number;
          new_lows: number;
          record_high_percent: number | null;
          high_low_index: number | null;
        };
        series: {
          days: string[];
          above_20: (number | null)[];
          above_50: (number | null)[];
          above_200: (number | null)[];
          new_highs: number[];
          new_lows: number[];
          high_low_index: (number | null)[];
        };
        new_high_names: BreadthName[];
        new_low_names: BreadthName[];
        note: string;
      }
    | Unavailable;
  positioning:
    | {
        available: true;
        as_of: string;
        filling: boolean;
        participants: {
          participant: 'FII' | 'DII' | 'Pro' | 'Client';
          index_futures_long_share: number | null;
          change_1d: number | null;
          change_5d: number | null;
          percentile: number | null;
          usual: number | null;
          history_days: number;
          index_calls_net: number;
          index_puts_net: number;
        }[];
        series: { days: string[] } & Record<'FII' | 'DII' | 'Pro' | 'Client', (number | null)[]>;
        note: string;
      }
    | (Unavailable & { filling?: boolean });
  options:
    | {
        available: true;
        as_of: string;
        expiry: string;
        days_to_expiry: number | null;
        spot_forward: number | null;
        pcr_oi: number | null;
        pcr_oi_before: number | null;
        max_pain: number | null;
        atm_iv: number | null;
        atm_iv_before: number | null;
        straddle: number | null;
        since: string;
        note: string;
        expected_move?: { points: number; share: number; low: number; high: number };
      }
    | Unavailable;
  delivery:
    | {
        available: true;
        as_of: string;
        sessions: number;
        found: number;
        stocks: {
          symbol: string;
          delivery_pct: number;
          usual_pct: number;
          ratio: number;
          change_1d: number | null;
          turnover_cr: number;
        }[];
        note: string;
      }
    | Unavailable;
};

export type BreadthName = { symbol: string; close: number; change_1d: number | null; turnover_cr: number };

/** `/api/fii-dii` (ADR-098): NSE's provisional cash flows, ₹ crore. */
export type FiiDiiGroup = {
  buy: number;
  sell: number;
  net: number;
  net_5d: number;
  net_month: number;
  /** Sessions in a row on the latest side: +3 buying, −2 selling. */
  streak: number;
};

export type FiiDiiMonth = { month: string; fii: number; dii: number; days: number };

export type FiiDiiFlows =
  | {
      updated_at?: string;
      available: true;
      as_of: string;
      known_at: string;
      days_held: number;
      first_day: string;
      fii: FiiDiiGroup;
      dii: FiiDiiGroup;
      series: { days: string[]; fii: number[]; dii: number[] };
      months: FiiDiiMonth[];
      note: string;
    }
  | { available: false; reason: string; updated_at?: string };

// Every call goes to the MarketMatrix public data API (an edge Worker), never
// to a research server. The Worker issues a short-lived session token after a
// Turnstile check; it is sent on each request so quotas and scrape detection
// apply per visitor. GETs for the same path already on the wire are shared.
const API_BASE = '/v1';
let sessionToken = '';

export function setSessionToken(token: string): void {
  sessionToken = token;
}

const inFlight = new Map<string, Promise<string>>();

async function get<T>(path: string): Promise<T> {
  const url = API_BASE + path.replace(/^\/api/, '');
  let body = inFlight.get(url);
  if (!body) {
    body = fetch(url, {
      cache: 'default',
      credentials: 'omit',
      headers: sessionToken ? { 'x-mm-session': sessionToken } : {},
    })
      .then((response) => {
        if (response.status === 429) throw new Error('Too many requests. Please wait a minute and try again.');
        if (!response.ok) throw new Error(`${url} returned ${response.status}`);
        return response.text();
      })
      .finally(() => inFlight.delete(url));
    inFlight.set(url, body);
  }
  return JSON.parse(await body) as T;
}

export const pct = (value: number) =>
  `${value >= 0 ? '+' : ''}${(value * 100).toFixed(2)}%`;

export type MarketBrief = {
  mode: 'pre-open' | 'after-close' | 'weekend';
  day: string;
  as_of: string | null;
  headline: string;
  tone: 'weak' | 'supportive' | 'mixed' | 'incomplete';
  missing: string[];
  matters: {
    key: string;
    score: number;
    title: string;
    fact: string;
    meaning: string;
    page: string;
  }[];
  range: { close?: number; low?: number; high?: number; move?: number };
  coming_up: { items: { when: string; what: string; why: string }[]; not_covered: string[] };
  rows: { signal: string; value: string; normal: string; word: string; why: string }[];
  underneath: {
    leading: string[];
    lagging: string[];
    new_highs: string[];
    new_lows: string[];
    delivery: string[];
    deals: string[];
    deals_as_of?: string | null;
    flows?: string;
  };
  review: string[];
  review_title?: string;
  story?: string[];
  left_out: string[];
  detail: [string, string[]][];
  /** When this brief was written (ISO time, IST). Shown as "Last updated". */
  updated_at?: string;
};

export const api = {
  marketContext: () => get<MarketContext>('/api/market-context'),
  fiiDii: () => get<FiiDiiFlows>('/api/fii-dii'),
  marketReports: () => get<MarketReports>('/api/market-reports'),
  instruments: (q: string, batch: string, assetClass = '', limit = 60) =>
    get<InstrumentList>(
      `/api/instruments?q=${encodeURIComponent(q)}&batch=${encodeURIComponent(batch)}` +
        `&asset_class=${encodeURIComponent(assetClass)}&limit=${limit}`
    ),
  history: (symbol: string, assetClass = 'equity', days = 400, adjusted = false) =>
    get<History>(
      `/api/history?symbol=${encodeURIComponent(symbol)}&asset_class=${assetClass}&days=${days}${adjusted ? '&adjusted=true' : ''}`,
    ),
  optionHistory: (underlying: string, days = 30) =>
    get<OptionHistory>(
      `/api/options/history?underlying=${encodeURIComponent(underlying)}&days=${days}`
    ),
  optionChain: (underlying: string, expiry = '', day = '') =>
    get<{
      ok: boolean;
      updated_at?: string;
      underlying: string;
      day: string;
      expiry: string;
      expiries: string[];
      days_to_expiry: number;
      forward: number | null;
      forward_source: string;
      discount: number;
      strikes: {
        strike: number;
        call_price: number | null;
        call_oi: number | null;
        call_iv: number | null;
        call_traded: boolean;
        put_price: number | null;
        put_oi: number | null;
        put_iv: number | null;
        put_traded: boolean;
        call_delta: number | null;
        call_gamma: number | null;
        call_vega: number | null;
        call_theta: number | null;
        put_delta: number | null;
        put_gamma: number | null;
        put_vega: number | null;
        put_theta: number | null;
        lot_size: number | null;
      }[];
      atm_strike: number | null;
      max_pain: { strike: number; payout: number; curve: [number, number][] } | null;
      put_call_ratio: {
        by_open_interest: number | null;
        by_volume: number | null;
        call_open_interest: number;
        put_open_interest: number;
        call_volume: number;
        put_volume: number;
      };
      gamma: {
        total: number;
        flip: number | null;
        convention: string;
        points: { strike: number; exposure: number }[];
      };
      smile: {
        strike: number;
        moneyness: number;
        call_iv: number | null;
        put_iv: number | null;
      }[];
      findings: { check: string; severity: string; detail: string }[];
      findings_note: string;
      error?: string;
      available?: string[];
    }>(
      `/api/options/chain?underlying=${encodeURIComponent(underlying)}` +
        (expiry ? `&expiry=${encodeURIComponent(expiry)}` : '') +
        (day ? `&day=${encodeURIComponent(day)}` : '')
    ),
};
