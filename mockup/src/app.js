/* InsideMarket Pulse mockup. Vanilla JS, no libraries.
   ALL DATA IS SAMPLE DATA, generated deterministically below so the mockup is
   self-contained. In production every number comes from the nightly export,
   pages are pre-rendered at build time, and the screener queries a
   rate-limited service that returns at most 50 rows per request. */
(function () {
'use strict';

/* ---------- utilities ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (x, dp = 2) => x == null || !Number.isFinite(Number(x)) ? '—' : Number(x).toLocaleString('en-IN', {minimumFractionDigits: dp, maximumFractionDigits: dp});
const sgn = (x, dp = 2, suf = '') => x == null || !Number.isFinite(Number(x)) ? '—' : (x > 0 ? '+' : x < 0 ? '−' : '') + fmt(Math.abs(x), dp) + suf;
const tone = x => x > 0 ? 'up' : x < 0 ? 'down' : 'flat';
/* units: every number on the page carries one (owner, 2026-11-22). Data stays raw; only display adds the unit. */
const ok = x => x != null && Number.isFinite(Number(x));
const rs = (x, dp = 2) => ok(x) ? (x < 0 ? '−₹' : '₹') + fmt(Math.abs(x), dp) : '—';                     // ₹1,377.50
const crs = x => !ok(x) ? '—' : Math.abs(x) >= 1e5 ? (x < 0 ? '−₹' : '₹') + fmt(Math.abs(x) / 1e5, 2) + ' L cr' : (x < 0 ? '−₹' : '₹') + fmt(Math.abs(x), 0) + ' cr';  // ₹13.57 L cr, ₹2,491 cr
const pc = (x, dp = 1) => ok(x) ? fmt(x, dp) + '%' : '—';                                                 // 63.2%
const spc = (x, dp = 1) => ok(x) ? sgn(x, dp, '%') : '—';                                                 // +2.94%
const xx = (x, dp = 1) => ok(x) ? fmt(x, dp) + '×' : '—';                                                 // 23.1×
const nar = (s, raw) => raw == null ? '<span class="muted">—</span>' : s;                                 // muted dash for missing
const na = (x, dp = 1, suf = '') => x == null ? '<span class="muted">—</span>' : fmt(x, dp) + suf;
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function gauss(r) { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/* ---------- trading calendar (weekdays back from the last close) ---------- */
const N = 1260;
const DATES = (() => { const out = []; const d = new Date(Date.UTC(2026, 10, 20)); while (out.length < N) { const w = d.getUTCDay(); if (w && w < 6) out.push(d.getTime()); d.setUTCDate(d.getUTCDate() - 1); } return out.reverse(); })();
const dlabel = (t, yr) => { const d = new Date(t); return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + (yr ? ' ' + d.getUTCFullYear() : ''); };

/* price path that ends at `last`, with a given 1-day and 1-year return */
function path(seed, last, chg1d, r1y, vol) {
  const r = rng(seed), e = new Float64Array(N);
  for (let i = 1; i < N; i++) e[i] = vol * gauss(r) + 0.0003;
  e[N - 1] = Math.log(1 + chg1d / 100);
  let s = 0; for (let i = N - 250; i < N; i++) s += e[i];
  const c = (Math.log(1 + r1y / 100) - s) / 249;
  for (let i = N - 250; i < N - 1; i++) e[i] += c;
  const p = new Float64Array(N); p[N - 1] = last;
  for (let i = N - 1; i > 0; i--) p[i - 1] = p[i] / Math.exp(e[i]);
  return p;
}

/* ---------- market-level sample data ---------- */
const MKT = {
  date: 'Fri 20 Nov 2026',
  verdict: ['Broad rally led by ', 'PSU banks and metals', '. FIIs bought for a third straight day and breadth was the strongest in five weeks.'],
  indices: [
    {k: 'nifty', name: 'Nifty 50', v: 26142.35, c: 0.84, r1y: 9.8, vol: .009},
    {k: 'sensex', name: 'Sensex', v: 85610.20, c: 0.79, r1y: 8.9, vol: .009},
    {k: 'bank', name: 'Bank Nifty', v: 58930.10, c: 1.32, r1y: 12.4, vol: .011},
    {k: 'mid', name: 'Nifty Midcap 100', v: 61284.90, c: 1.11, r1y: 14.2, vol: .012},
    {k: 'small', name: 'Nifty Smallcap 100', v: 19412.65, c: 1.38, r1y: 11.1, vol: .014},
    {k: 'vix', name: 'India VIX', v: 12.41, c: -4.17, r1y: -14, vol: .04, neutral: true}
  ],
  breadth: {adv: 1842, dec: 1021, unch: 96, hi: 148, lo: 23, a200: 62.4, a200p: 58.9},
  flows: [[9,-1842,2310],[10,-965,1488],[11,412,690],[12,-2210,2975],[13,-1104,1622],[16,-380,905],[17,-1530,1840],[18,864,312],[19,1495,-240],[20,2184,1036]],
  mtd: {fii: -3076, dii: 12938},
  sectors: {
    'PSU Bank': [2.94, 4.81, 7.20, 18.6], 'Metal': [2.11, 3.05, 5.42, 12.1], 'Realty': [1.62, .88, -2.31, 9.4],
    'Financial Services': [1.21, 1.95, 3.10, 14.8], 'Auto': [1.08, 2.40, 4.05, 21.3], 'Private Bank': [.97, 1.62, 2.48, 10.2],
    'Energy': [.86, -.44, 1.12, -3.6], 'Infrastructure': [.71, 1.10, 2.02, 11.7], 'FMCG': [.18, -.62, -1.84, 2.1],
    'Pharma': [-.32, .54, 1.96, 16.4], 'IT': [-.61, -1.48, -3.92, -6.8], 'Media': [-1.14, -2.21, -4.60, -15.2]
  }
};
const PERIODS = ['1D', '1W', '1M', '1Y'], PSCALE = [3, 5, 8, 20];

/* sector profiles: P/E, ROE %, debt/equity (null = not meaningful for banks), dividend yield %, operating margin %, daily vol, sales growth % */
const PROF = {
  'Private Bank': [18, 15, null, .6, 30, .015, 15], 'PSU Bank': [8, 15, null, 2.2, 25, .019, 10], 'IT': [26, 28, .05, 2.5, 22, .014, 9],
  'Energy': [16, 12, .6, 2, 18, .015, 8], 'FMCG': [48, 34, .1, 1.8, 22, .011, 8], 'Auto': [28, 20, .3, 1.2, 14, .016, 14],
  'Pharma': [32, 16, .15, .7, 24, .014, 11], 'Metal': [14, 13, .8, 3, 16, .02, 7], 'Financial Services': [28, 16, 3.2, .4, 40, .016, 22],
  'Infrastructure': [32, 14, .7, .9, 18, .015, 12], 'Realty': [45, 10, .3, .3, 30, .022, 18], 'Media': [22, 7, .1, 1.5, 12, .021, 2]
};
/* slug, symbol, name, sector, approx. market cap (₹ cr), in Nifty 50 */
const U = [
  ['hdfcbank','HDFCBANK','HDFC Bank','Private Bank',1450000,1],['icicibank','ICICIBANK','ICICI Bank','Private Bank',980000,1],['kotakbank','KOTAKBANK','Kotak Mahindra Bank','Private Bank',420000,1],
  ['axisbank','AXISBANK','Axis Bank','Private Bank',360000,1],['indusindbk','INDUSINDBK','IndusInd Bank','Private Bank',60000,1],['federalbnk','FEDERALBNK','Federal Bank','Private Bank',52000,0],['idfcfirstb','IDFCFIRSTB','IDFC First Bank','Private Bank',55000,0],
  ['sbin','SBIN','State Bank of India','PSU Bank',820000,1],['bankbaroda','BANKBARODA','Bank of Baroda','PSU Bank',130000,0],['pnb','PNB','Punjab National Bank','PSU Bank',125000,0],['canbk','CANBK','Canara Bank','PSU Bank',110000,0],['unionbank','UNIONBANK','Union Bank of India','PSU Bank',105000,0],
  ['tcs','TCS','Tata Consultancy Services','IT',1150000,1],['infy','INFY','Infosys','IT',650000,1],['hcltech','HCLTECH','HCL Technologies','IT',450000,1],['wipro','WIPRO','Wipro','IT',270000,1],
  ['techm','TECHM','Tech Mahindra','IT',150000,1],['ltim','LTIM','LTIMindtree','IT',170000,0],['persistent','PERSISTENT','Persistent Systems','IT',95000,0],['coforge','COFORGE','Coforge','IT',60000,0],
  ['reliance','RELIANCE','Reliance Industries','Energy',1900000,1],['ongc','ONGC','Oil and Natural Gas Corporation','Energy',320000,1],['ntpc','NTPC','NTPC','Energy',330000,1],['powergrid','POWERGRID','Power Grid Corporation','Energy',280000,1],
  ['tatapower','TATAPOWER','Tata Power','Energy',130000,0],['adanigreen','ADANIGREEN','Adani Green Energy','Energy',160000,0],['nhpc','NHPC','NHPC','Energy',85000,0],['gujgasltd','GUJGASLTD','Gujarat Gas','Energy',32000,0],
  ['hindunilvr','HINDUNILVR','Hindustan Unilever','FMCG',560000,1],['itc','ITC','ITC','FMCG',520000,1],['nestleind','NESTLEIND','Nestle India','FMCG',230000,1],['britannia','BRITANNIA','Britannia Industries','FMCG',140000,1],
  ['dabur','DABUR','Dabur India','FMCG',90000,0],['marico','MARICO','Marico','FMCG',85000,0],['tataconsum','TATACONSUM','Tata Consumer Products','FMCG',110000,1],
  ['maruti','MARUTI','Maruti Suzuki India','Auto',400000,1],['m-and-m','M&M','Mahindra & Mahindra','Auto',380000,1],['tatamotors','TATAMOTORS','Tata Motors','Auto',250000,1],['bajaj-auto','BAJAJ-AUTO','Bajaj Auto','Auto',250000,1],
  ['eichermot','EICHERMOT','Eicher Motors','Auto',150000,1],['heromotoco','HEROMOTOCO','Hero MotoCorp','Auto',100000,1],['ashokley','ASHOKLEY','Ashok Leyland','Auto',70000,0],['bharatforg','BHARATFORG','Bharat Forge','Auto',65000,0],['tvsmotor','TVSMOTOR','TVS Motor Company','Auto',130000,0],
  ['sunpharma','SUNPHARMA','Sun Pharmaceutical','Pharma',420000,1],['cipla','CIPLA','Cipla','Pharma',120000,1],['drreddy','DRREDDY',"Dr. Reddy's Laboratories",'Pharma',105000,1],['divislab','DIVISLAB',"Divi's Laboratories",'Pharma',160000,0],
  ['lupin','LUPIN','Lupin','Pharma',95000,0],['glandpharma','GLAND','Gland Pharma','Pharma',30000,0],['jublpharma','JUBLPHARMA','Jubilant Pharmova','Pharma',18000,0],
  ['tatasteel','TATASTEEL','Tata Steel','Metal',190000,1],['jswsteel','JSWSTEEL','JSW Steel','Metal',240000,1],['hindalco','HINDALCO','Hindalco Industries','Metal',160000,1],['vedl','VEDL','Vedanta','Metal',180000,0],
  ['hindcopper','HINDCOPPER','Hindustan Copper','Metal',28000,0],['coalindia','COALINDIA','Coal India','Metal',240000,1],
  ['bajfinance','BAJFINANCE','Bajaj Finance','Financial Services',560000,1],['bajajfinsv','BAJAJFINSV','Bajaj Finserv','Financial Services',320000,1],['hdfclife','HDFCLIFE','HDFC Life Insurance','Financial Services',160000,1],
  ['sbilife','SBILIFE','SBI Life Insurance','Financial Services',180000,1],['shriramfin','SHRIRAMFIN','Shriram Finance','Financial Services',120000,1],
  ['lt','LT','Larsen & Toubro','Infrastructure',500000,1],['ultracemco','ULTRACEMCO','UltraTech Cement','Infrastructure',330000,1],['adaniports','ADANIPORTS','Adani Ports and SEZ','Infrastructure',300000,1],
  ['grasim','GRASIM','Grasim Industries','Infrastructure',180000,1],['bhartiartl','BHARTIARTL','Bharti Airtel','Infrastructure',1050000,1],['gmrairport','GMRAIRPORT','GMR Airports','Infrastructure',90000,0],['lindeindia','LINDEINDIA','Linde India','Infrastructure',55000,0],
  ['dlf','DLF','DLF','Realty',200000,0],['godrejprop','GODREJPROP','Godrej Properties','Realty',70000,0],['oberoirlty','OBEROIRLTY','Oberoi Realty','Realty',65000,0],['prestige','PRESTIGE','Prestige Estates','Realty',70000,0],
  ['zeel','ZEEL','Zee Entertainment','Media',12000,0],['suntv','SUNTV','Sun TV Network','Media',25000,0],['pvrinox','PVRINOX','PVR INOX','Media',14000,0]
];

const STOCKS = U.map(([slug, sym, name, sector, mcap, n50]) => {
  const r = rng(hash(slug)), P = PROF[sector], S = MKT.sectors[sector];
  const price = Math.round(Math.exp((mcap >= 100000 ? 5.8 : 4.8) + r() * 2.4) * 20) / 20;
  const pe = P[0] * (0.6 + 0.9 * r()), roe = P[1] * (0.6 + 0.8 * r());
  const chg = S[0] + gauss(r) * 1.1, r1y = S[3] + gauss(r) * 14;
  const p = path(hash(slug + 'p'), price, chg, r1y, P[5]);
  let hi = 0, lo = Infinity; for (let i = N - 250; i < N; i++) { hi = Math.max(hi, p[i]); lo = Math.min(lo, p[i]); }
  return {
    slug, sym, name, sector, n50: !!n50, mcap, price, chg, r1y, p, hi, lo,
    pe, pb: pe * roe / 100, roe, roce: P[2] == null ? null : roe * (1.05 + .3 * r()),
    de: P[2] == null ? null : P[2] * (0.3 + 1.4 * r()), dy: P[3] * (0.4 + 1.2 * r()),
    opm: P[4] * (0.75 + .5 * r()), g3y: P[6] * (0.4 + 1.1 * r()), del: 30 + 35 * r(),
    off52: (price / hi - 1) * 100, fv: [1, 2, 5, 10][Math.floor(r() * 4)], r
  };
});
const BY = Object.fromEntries(STOCKS.map(s => [s.slug, s]));
const BY_SYM = Object.fromEntries(STOCKS.map(s => [s.sym, s.slug]));
const capOf = s => s.mcap == null ? '' : s.mcap >= 100000 ? 'Large' : s.mcap >= 30000 ? 'Mid' : 'Small';
let MONTHLY_REAL = null;
const IDX = Object.fromEntries(MKT.indices.map(x => [x.k, Object.assign(x, {p: path(hash(x.k), x.v, x.c, x.r1y, x.vol)})]));

/* ---------- real data ----------
   The local server (serve.py) puts the night's numbers into the page as a JSON
   block the browser never runs. Without it (the published mockup) every number
   stays sample data. Parts with no real source yet stay sample and say so. */
const REAL = (() => { try { const el = document.getElementById('mm-data'); return el ? JSON.parse(el.textContent) : null; } catch (e) { return null; } })();
const SRC = {px: false, opt: false, flows: false, breadth: false};
const DAYNAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayText = iso => { const d = new Date(iso + 'T00:00:00Z'); return `${DAYNAMES[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const timeText = iso => { const o = {}; new Intl.DateTimeFormat('en-IN', {timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true}).formatToParts(new Date(iso)).forEach(x => { o[x.type] = x.value; }); return `${o.weekday} ${o.day} ${o.month} ${o.year}, ${o.hour}:${o.minute} ${String(o.dayPeriod).toUpperCase()}`; };
let SCR_ALL = null;
if (REAL && REAL.meta) applyReal();
function alignSeries(days, values) {
  /* right-align a dated series onto DATES; earlier slots stay NaN (never drawn) */
  const at = new Map(DATES.map((t, i) => [t, i])), out = new Float64Array(N).fill(NaN);
  days.forEach((d, i) => { const k = at.get(Date.parse(d + 'T00:00:00Z')); if (k != null && values[i] != null) out[k] = values[i]; });
  let last = NaN; for (let i = 0; i < N; i++) { if (Number.isFinite(out[i])) last = out[i]; else if (Number.isFinite(last)) out[i] = last; }
  return out;
}
function applyReal() {
  const ix = REAL.indices;
  if (ix && ix.days && ix.days.length) {
    /* real trading days at the end of the calendar, weekdays before them */
    const real = ix.days.slice(-N).map(d => Date.parse(d + 'T00:00:00Z')), head = N - real.length;
    const d0 = new Date(real[0]); const back = [];
    while (back.length < head) { d0.setUTCDate(d0.getUTCDate() - 1); const w = d0.getUTCDay(); if (w && w < 6) back.push(d0.getTime()); }
    back.reverse().concat(real).forEach((t, i) => { DATES[i] = t; });
    const MAP = {nifty: ['Nifty 50', 'Nifty 50'], sensex: ['Nifty 500', 'Nifty 500'], bank: ['Nifty Bank', 'Bank Nifty'], mid: ['Nifty Midcap 150', 'Nifty Midcap 150'], small: ['Nifty Smallcap 250', 'Nifty Smallcap 250'], vix: ['India VIX', 'India VIX']};
    MKT.indices.forEach(x => {
      const [src, label] = MAP[x.k] || [], col = src && ix.closes[src];
      if (!col) return;
      x.name = label; x.p = alignSeries(ix.days, col); x.real = true;
      const vals = col.filter(v => v != null); x.v = vals[vals.length - 1]; x.c = vals.length > 1 ? (x.v / vals[vals.length - 2] - 1) * 100 : 0;
    });
    SRC.px = true;
  }
  const meta = REAL.meta; if (meta.as_of) MKT.date = dayText(meta.as_of);
  const rows = (REAL.stocks && REAL.stocks.rows) || [], bySym = new Map(rows.map(r => [r.s, r]));
  STOCKS.forEach(st => {
    const r = bySym.get(st.sym); if (!r) return;
    st.real = true; st.price = r.c; st.chg = r.d1 ?? 0; st.r1y = r.y1 ?? NaN; st.hi = r.hi ?? st.hi; st.lo = r.lo ?? st.lo;
    st.del = r.dl ?? st.del; st.off52 = r.hi ? (r.c / r.hi - 1) * 100 : st.off52;
    const pts = REAL.series && REAL.series[st.sym];
    st.p = pts ? alignSeries(pts.map(p => p[0]), pts.map(p => p[1])) : alignSeries([meta.as_of], [r.c]);
  });
  if (rows.length) {
    const known = Object.fromEntries(STOCKS.map(st => [st.sym, st]));
    SCR_ALL = rows.map(r => {
      const k = known[r.s];
      return {sym: r.s, name: k ? k.name : r.s, slug: k ? k.slug : null, sector: k ? k.sector : '', n50: !!(k && k.n50),
        price: r.c, chg: r.d1, w1: r.w1, m1: r.m1, m3: r.m3, r1y: r.y1, to: r.to, del: r.dl,
        off52: r.hi ? (r.c / r.hi - 1) * 100 : null};
    });
  }
  if (rows.length) {
    const b = (REAL.context && REAL.context.breadth) || {}, L = b.latest || {}, ser = b.series || {};
    const prev200 = (ser.above_200 || []).filter(v => v != null);
    MKT.breadth = {adv: rows.filter(r => r.d1 > 0).length, dec: rows.filter(r => r.d1 < 0).length, unch: rows.filter(r => r.d1 === 0).length,
      hi: L.new_highs ?? 0, lo: L.new_lows ?? 0, a200: L.above_200 ?? null, a200p: prev200.length > 1 ? prev200[prev200.length - 2] : null};
    SRC.breadth = true;
  }
  const fl = REAL.flows;
  if (fl && fl.available) {
    const sd = fl.series.days.slice(-10);
    MKT.flows = sd.map((d, i) => [d, fl.series.fii.slice(-10)[i], fl.series.dii.slice(-10)[i]]);
    MKT.mtd = {fii: fl.fii.net_month, dii: fl.dii.net_month};
    MKT.flowsAll = fl.series.days.map((d, i) => [d, fl.series.fii[i], fl.series.dii[i]]);
    MKT.flowMeta = {fii5: fl.fii.net_5d, dii5: fl.dii.net_5d, fiiStreak: fl.fii.streak, diiStreak: fl.dii.streak, held: fl.days_held, first: fl.first_day};
    if (fl.months && fl.months.length) MONTHLY_REAL = fl.months.map(m => [MONTHS[+m.month.slice(5, 7) - 1], m.fii, m.dii]);
    SRC.flows = true;
  }
  SRC.opt = !!(REAL.options && REAL.options.NIFTY && REAL.options.NIFTY.ok);
  const n = IDX_REAL('nifty');
  if (n) {
    const up = n.c >= 0, b = MKT.breadth;
    MKT.verdict = ['Nifty 50 ', `${up ? 'rose' : 'fell'} ${fmt(Math.abs(n.c), 2)}%`, ` to ${fmt(n.v)} on ${MKT.date}.` + (SRC.breadth ? ` ${fmt(b.adv, 0)} stocks rose and ${fmt(b.dec, 0)} fell.` : '')];
  }
}
function realValuation() {
  const v = REAL && REAL.context && REAL.context.valuation;
  const n = v && v.available && (v.indices || []).find(x => x.name === 'Nifty 50');
  if (!n) return;
  ['pe', 'pb', 'dy'].forEach(k => { const m = n[k]; if (m && m.value != null) VAL[k] = [m.value, m.low, m.high, m.median]; });
}
function valSince() {
  const v = REAL && REAL.context && REAL.context.valuation, n = v && v.available && (v.indices || []).find(x => x.name === 'Nifty 50');
  const since = n && n.pe && n.pe.since;
  return since ? `Today against its range since ${dlabel(Date.parse(since + 'T00:00:00Z'), true)}` : 'Today against the last 10 years';
}
function IDX_REAL(k) { return MKT.indices.find(x => x.k === k && x.real); }

/* ---------- charts ---------- */
function niceTicks(lo, hi, n) {
  const span = hi - lo, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => span / s <= n) || mag * 10;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
  return out;
}
function spark(vals) {
  vals = Array.from(vals).filter(Number.isFinite); if (vals.length < 2) return '';
  const W = 200, H = 30, lo = Math.min(...vals), hi = Math.max(...vals), k = (hi - lo) || 1;
  const pts = Array.from(vals, (v, i) => (i * W / (vals.length - 1)).toFixed(1) + ',' + (H - 2 - (v - lo) / k * (H - 4)).toFixed(1));
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="ar" d="M0,${H} L${pts.join(' L')} L${W},${H} Z"/><polyline class="ln" vector-effect="non-scaling-stroke" points="${pts.join(' ')}"/></svg>`;
}
/* ---------- chart interaction, the feel of the EulerLab terminal chart ----------
   crosshair with price and date tags on the axes, drag to pan, pinch or ⌘/Ctrl-scroll
   to zoom, sideways trackpad scroll to pan, + / − / ⟲ buttons, double-click to reset. */
const ZC = '<div class="zc" aria-label="Zoom"><button data-z="i" aria-label="Zoom in" data-tip="Zoom in">+</button><button data-z="o" aria-label="Zoom out" data-tip="Zoom out">−</button><button data-z="r" aria-label="Reset" data-tip="Reset">⟲</button></div>';
function chartView(box, total, start, key, draw) {
  const v = box._v;
  if (!v || v.key !== key || v.total !== total) box._v = {key, total, a0: start, a: start, b: total};
  box._draw = draw; draw(box._v.a, box._v.b); chartUX(box);
}
function chartUX(box) {
  if (box._ux) return; box._ux = 1;
  const pos = ev => {
    const svg = box.querySelector('svg'), g = box._geo; if (!svg || !g) return null;
    const rc = svg.getBoundingClientRect(); return {x: (ev.clientX - rc.left) / rc.width * g.W, y: (ev.clientY - rc.top) / rc.height * g.H, g, px: rc.width * g.pw / g.W};
  };
  const redraw = () => box._draw && box._draw(box._v.a, box._v.b);
  const zoom = (f, c = 1) => {
    const v = box._v; if (!v) return;
    const span = v.b - v.a, ns = Math.max(Math.min(10, v.total), Math.min(v.total, Math.round(span * f))); if (ns === span) return;
    let a = Math.round(v.a + c * span - c * ns); a = Math.max(0, Math.min(v.total - ns, a)); v.a = a; v.b = a + ns; redraw();
  };
  const panTo = a => { const v = box._v; if (!v) return; const span = v.b - v.a; a = Math.max(0, Math.min(v.total - span, a)); if (a === v.a) return; v.a = a; v.b = a + span; redraw(); };
  const reset = () => { const v = box._v; if (v && (v.a !== v.a0 || v.b !== v.total)) { v.a = v.a0; v.b = v.total; redraw(); } };
  let drag = null, acc = 0;
  box.addEventListener('pointerdown', ev => {
    if (ev.target.closest('.zc')) return; const p = pos(ev); if (!p) return;
    if (ev.pointerType === 'mouse' && box._v) { drag = {x: ev.clientX, a: box._v.a, px: p.px}; box.classList.add('grab'); }
    box._hov && box._hov(p.x, p.y);
  });
  window.addEventListener('pointerup', () => { if (drag) { drag = null; box.classList.remove('grab'); } });
  box.addEventListener('pointermove', ev => {
    const p = pos(ev); if (!p) return;
    if (drag && box._v) { const span = box._v.b - box._v.a; panTo(drag.a - Math.round((ev.clientX - drag.x) / drag.px * span)); }
    box._hov && box._hov(p.x, p.y);
  });
  box.addEventListener('pointerleave', () => box._out && box._out());
  box.addEventListener('wheel', ev => {
    const v = box._v; if (!v) return; const p = pos(ev); if (!p) return;
    if (ev.ctrlKey || ev.metaKey) { ev.preventDefault(); zoom(ev.deltaY > 0 ? 1.12 : 1 / 1.12, Math.max(0, Math.min(1, (p.x - p.g.L) / p.g.pw))); }
    else if (Math.abs(ev.deltaX) > Math.abs(ev.deltaY) * 1.5) {
      ev.preventDefault(); acc += ev.deltaX; const per = p.px / (v.b - v.a), d = Math.trunc(acc / per);
      if (d) { acc -= d * per; panTo(v.a + d); }
    }
    box._hov && box._hov(p.x, p.y);
  }, {passive: false});
  box.addEventListener('dblclick', reset);
  box.addEventListener('click', ev => { const b = ev.target.closest('.zc button'); if (!b) return; b.dataset.z === 'r' ? reset() : zoom(b.dataset.z === 'i' ? .7 : 1 / .7, .5); });
}
/* crosshair: a vertical and a horizontal line, dots on the series, a value tag on the right axis and a date tag at the bottom */
const hovHTML = (L, T, pw, ph, R, nd = 1) => `<g class="hov" visibility="hidden" data-l="${L}" data-r="${R}" data-w="${L + pw + R}"><line class="cross" y1="${T}" y2="${T + ph}"/><line class="cross" x1="${L}" x2="${L + pw}"/>${'<circle class="dot" r="4"/>'.repeat(nd)}<g class="tag ty"><rect x="${L + pw + 2}" y="0" width="${R - 4}" height="18" rx="4"/><text x="${L + pw + 8}" y="13"></text></g><g class="tag tx"><rect x="0" y="${T + ph + 4}" width="92" height="18" rx="4"/><text x="46" y="${T + ph + 17}" text-anchor="middle"></text></g></g>`;
function setHov(svg, cx, cy, ylab, xlab, dots) {
  const g = svg.querySelector('.hov'); if (!g) return; g.setAttribute('visibility', 'visible');
  const [vl, hl] = g.querySelectorAll('.cross');
  vl.setAttribute('x1', cx); vl.setAttribute('x2', cx); hl.setAttribute('y1', cy); hl.setAttribute('y2', cy);
  g.querySelectorAll('.dot').forEach((c, k) => { const d = dots[k]; if (!d) { c.setAttribute('visibility', 'hidden'); return; } c.setAttribute('visibility', 'visible'); c.setAttribute('cx', d[0].toFixed(1)); c.setAttribute('cy', d[1].toFixed(1)); c.style.fill = d[2] || ''; });
  const ty = g.querySelector('.ty'); ty.setAttribute('transform', `translate(0,${(cy - 9).toFixed(1)})`); ty.lastElementChild.textContent = ylab;
  const W = +g.dataset.w, x0 = Math.max(+g.dataset.l, Math.min(W - +g.dataset.r - 92, cx - 46));
  const tx = g.querySelector('.tx'); tx.setAttribute('transform', `translate(${x0.toFixed(1)},0)`); tx.lastElementChild.textContent = xlab;
}
function placeTip(tip, cx, W) { tip.style.left = Math.min(Math.max(cx / W * 100, 16), 84) + '%'; tip.style.opacity = 1; }
const lineD = (v, X, Y) => { let s = '', pen = false; v.forEach((x, i) => { if (!Number.isFinite(x)) { pen = false; return; } s += (pen ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(x).toFixed(1); pen = true; }); return s; };
let GID = 0;
/* price over a window: area with a fading fill, last-price line and tag, crosshair, pan and zoom across all history held */
function lineChart(box, series, days, opts = {}) {
  box._args = [series, days, opts];
  let all = Array.from(series), ad = DATES.slice(N - all.length);
  const k0 = all.findIndex(Number.isFinite); if (k0 > 0) { all = all.slice(k0); ad = ad.slice(k0); }
  if (all.length < 2) { box._v = null; box._geo = null; box.innerHTML = '<p class="note">Not enough history held yet for this range.</p>'; return; }
  const gid = box._gid || (box._gid = 'cg' + (++GID));
  chartView(box, all.length, Math.max(0, all.length - days), (opts.label || '') + '|' + days, (a, b) => {
    const vals = all.slice(a, b), ds = ad.slice(a, b), n = vals.length, fin = vals.filter(Number.isFinite);
    const W = Math.max(300, Math.round(box.clientWidth || 720)), H = opts.h || (W < 500 ? 230 : 290), L = 8, R = 66, T = 12, B = 26, pw = W - L - R, ph = H - T - B;
    const lo0 = Math.min(...fin), hi0 = Math.max(...fin), pad = (hi0 - lo0) * .08 || 1, lo = lo0 - pad, hi = hi0 + pad;
    const X = i => L + i * pw / (n - 1), Y = v => T + (hi - v) / (hi - lo) * ph;
    const first = fin[0], last = fin[fin.length - 1], t = tone(last - first);
    box.className = 'chart-box ' + (opts.neutral ? 'n' : t === 'down' ? 'd' : 'u');
    const ticks = niceTicks(lo, hi, 4), dp = hi > 1000 ? 0 : 2, long = (ds[n - 1] - ds[0]) > 300 * 864e5;
    const xt = (W < 500 ? [0, .5, 1] : [0, .25, .5, .75, 1]).map(f => Math.round(f * (n - 1)));
    const line = lineD(vals, X, Y), li = vals.length - 1 - [...vals].reverse().findIndex(Number.isFinite), ly = Y(last);
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || 'Price chart')}">
      <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop class="gs" offset="0" stop-opacity=".26"/><stop class="gs" offset="1" stop-opacity="0"/></linearGradient></defs>
      ${ticks.map(v => `<line class="gl" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="tk" x="${W - R + 8}" y="${(Y(v) + 4).toFixed(1)}">${fmt(v, dp)}</text>`).join('')}
      ${xt.map((i, j) => `<text class="tk" x="${X(i).toFixed(1)}" y="${H - 6}" text-anchor="${j === 0 ? 'start' : j === xt.length - 1 ? 'end' : 'middle'}">${dlabel(ds[i], long)}</text>`).join('')}
      <path d="${line} L${X(li).toFixed(1)},${T + ph} L${X(vals.findIndex(Number.isFinite)).toFixed(1)},${T + ph} Z" fill="url(#${gid})"/>
      <path class="ln" d="${line}"/>
      <line class="lastl" x1="${L}" x2="${W - R}" y1="${ly.toFixed(1)}" y2="${ly.toFixed(1)}"/>
      <circle class="lastd" cx="${X(li).toFixed(1)}" cy="${ly.toFixed(1)}" r="3.5"/>
      <g class="tag lt"><rect x="${W - R + 2}" y="${(ly - 9).toFixed(1)}" width="${R - 4}" height="18" rx="4"/><text x="${W - R + 8}" y="${(ly + 4).toFixed(1)}">${fmt(last, dp)}</text></g>
      ${hovHTML(L, T, pw, ph, R)}</svg><div class="tip"></div>${ZC}`;
    const svg = box.firstElementChild, tip = box.querySelector('.tip');
    box._geo = {W, H, L, pw};
    box._hov = (x, y) => {
      const i = Math.max(0, Math.min(n - 1, Math.round((x - L) / pw * (n - 1)))); if (!Number.isFinite(vals[i])) return;
      const cx = X(i), yy = Math.max(T, Math.min(T + ph, y)), ch = (vals[i] / first - 1) * 100;
      setHov(svg, cx, yy, fmt(hi - (yy - T) / ph * (hi - lo), dp), dlabel(ds[i], true), [[cx, Y(vals[i])]]);
      tip.innerHTML = `${dlabel(ds[i], true)} &nbsp;<b>${opts.pre || ''}${fmt(vals[i], 2)}</b> &nbsp;<span class="${tone(ch)}">${sgn(ch, 2, '%')}</span>`;
      placeTip(tip, cx, W);
    };
    box._out = () => { svg.querySelector('.hov').setAttribute('visibility', 'hidden'); tip.style.opacity = 0; };
  });
}
function flowRows() {
  const all = MKT.flowsAll || MKT.flows;
  return all.slice(-Math.min(state.flowN, all.length));
}
function flowsChart(rows = flowRows(), mode = state.flowMode) {
  const W = 640, H = 230, L = 56, R = 8, T = 10, B = 28, pw = W - L - R, ph = H - T - B, n = rows.length;
  const lab = d => typeof d === 'string' ? dlabel(Date.parse(d + 'T00:00:00Z')) : d + ' Nov', every = Math.max(1, Math.ceil(n / 8));
  const series = mode === 'cum' ? (() => { let f = 0, di = 0; return rows.map(([d, a, b]) => [d, f += a, di += b]); })() : rows;
  const big = Math.max(1000, ...series.flatMap(r => [Math.abs(r[1]), Math.abs(r[2])])), raw = big / 3, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(x => x >= raw), top = Math.ceil(big / step) * step;
  const Y = v => T + (top - v) / (2 * top) * ph, gw = pw / n, bw = Math.max(1.5, gw * .32);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="FII and DII net cash flows, last ${n} sessions, rupees crore${mode === 'cum' ? ', running total' : ''}">`;
  for (let v = -top; v <= top + 1e-6; v += step) s += `<line class="${Math.abs(v) > 1e-6 ? 'gl' : 'gl0'}" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="tk" x="${L - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${Math.abs(v) > 1e-6 ? sgn(v, 0) : '0'}</text>`;
  if (mode === 'cum') {
    [[1, '#2B5CA6', 'FII'], [2, '#D7A64A', 'DII']].forEach(([k, c, name]) => {
      const pts = series.map((r, i) => `${(L + i * gw + gw / 2).toFixed(1)},${Y(r[k]).toFixed(1)}`);
      s += `<polyline points="${pts.join(' ')}" fill="none" stroke="${c}" stroke-width="2.2" stroke-linejoin="round"/>`;
      series.forEach((r, i) => { s += `<circle cx="${(L + i * gw + gw / 2).toFixed(1)}" cy="${Y(r[k]).toFixed(1)}" r="${n > 30 ? 1.5 : 3}" fill="${c}"/>`; });
    });
  } else {
    rows.forEach(([d, f, di], i) => {
      const gx = L + i * gw + gw / 2, op = i === n - 1 ? 1 : .6;
      [[f, gx - bw - .5, '#2B5CA6', 'FII'], [di, gx + .5, '#D7A64A', 'DII']].forEach(([v, x, c, k]) => {
        const a = Math.min(Y(0), Y(v)), h = Math.max(Math.abs(Y(v) - Y(0)), 1);
        s += `<rect x="${x.toFixed(1)}" y="${a.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" fill="${c}" opacity="${op}"/>`;
      });
    });
  }
  rows.forEach(([d], i) => { if ((n - 1 - i) % every === 0) s += `<text class="tk" x="${(L + i * gw + gw / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${lab(d)}</text>`; });
  series.forEach((r, i) => { s += `<rect class="col" x="${(L + i * gw).toFixed(1)}" y="${T}" width="${gw.toFixed(1)}" height="${ph}" data-tip="${esc(`<b>${lab(r[0])}${mode === 'cum' ? ' · running total' : ''}</b><br><i style=background:#2B5CA6></i>FII ${sgn(r[1], 0)} cr<br><i style=background:#D7A64A></i>DII ${sgn(r[2], 0)} cr`)}"/>`; });
  return s + '</svg>';
}
function flowsCard() {
  const rows = flowRows(), last = rows[rows.length - 1], m = MKT.flowMeta || {}, sum = k => rows.reduce((a, r) => a + r[k], 0);
  const run = v => v ? `${Math.abs(v)} ${Math.abs(v) === 1 ? 'day' : 'days'} of ${v > 0 ? 'buying' : 'selling'}` : '';
  const all = (MKT.flowsAll || MKT.flows).length, opts = [[5, '1W'], [10, '2W'], [21, '1M'], [60, '3M']].filter(([k], i) => i < 2 || all > [5, 10, 21, 60][i - 1]);
  return `<div class="card-h"><div><h2>${term('FII / DII', 'Net cash-market buying by foreign institutional investors (FII) and domestic institutions like mutual funds (DII), as NSE publishes it each evening.')} money flow</h2><div class="sub">Cash market, last ${rows.length} sessions, ₹ crore${MKT.flowMeta ? ` · ${MKT.flowMeta.held} sessions held since ${dayText(MKT.flowMeta.first)}` : ''}</div></div>
      <div class="keys"><span><i style="background:#2B5CA6"></i>FII</span><span><i style="background:#D7A64A"></i>DII</span></div></div>
    <dl class="kpi">${[['FII ' + (last ? (typeof last[0] === 'string' ? dlabel(Date.parse(last[0] + 'T00:00:00Z')) : last[0] + ' Nov') : 'today'), last && last[1], run(m.fiiStreak)], ['DII ' + (last ? (typeof last[0] === 'string' ? dlabel(Date.parse(last[0] + 'T00:00:00Z')) : last[0] + ' Nov') : 'today'), last && last[2], run(m.diiStreak)], [`FII, ${rows.length} sessions`, sum(1), ''], [`DII, ${rows.length} sessions`, sum(2), '']].map(([l, v, sub]) => `<div><dt>${l}</dt><dd class="num ${tone(v)}">${sgn(v, 0)} cr</dd>${sub ? `<small class="muted">${sub}</small>` : ''}</div>`).join('')}</dl>
    <div class="card-h" style="margin:4px 0 0">${segBtns('fn', opts, state.flowN)}${segBtns('fm', [['day', 'Daily'], ['cum', 'Running total']], state.flowMode)}</div>
    <div class="chart-box" id="flowChart">${flowsChart()}</div>`;
}
function bindFlows(root) {
  const box = root.querySelector('#flows'); if (!box) return;
  const redraw = () => { box.innerHTML = flowsCard(); stampAll && stampAll(); bindFlows(root); };
  box.querySelectorAll('[data-fn]').forEach(b => b.onclick = () => { state.flowN = +b.dataset.fn; redraw(); });
  box.querySelectorAll('[data-fm]').forEach(b => b.onclick = () => { state.flowMode = b.dataset.fm; redraw(); });
}
const heatClass = (v, sc) => 'h-' + (v >= 0 ? 'u' : 'd') + (1 + Math.min(Math.floor(Math.min(Math.abs(v) / sc, 1) * 5), 4));
const term = (w, tip) => `<button type="button" class="term" data-tip="${esc(tip)}">${esc(w)}</button>`;

/* ---------- views ---------- */
const app = $('#app');
const state = {secPer: 0, idx: 'nifty', idxDays: 250, movers: 'g', flowN: 10, flowMode: 'day'};
const F = {
  price: ['Price', 2, '₹'], chg: ['1D %', 2], mcap: ['Market cap (₹ cr)', 0], pe: ['P/E', 1], pb: ['P/B', 1], roe: ['ROE %', 1], roce: ['ROCE %', 1],
  de: ['Debt / equity', 2], dy: ['Dividend yield %', 2], r1y: ['1Y return %', 1], g3y: ['Sales growth 3Y %', 1], del: ['Delivery %', 1], off52: ['From 52W high %', 1],
  w1: ['1W %', 1], m1: ['1M %', 1], m3: ['3M %', 1], to: ['Turnover (₹ cr)', 0]
};
const scr = {q: '', sectors: new Set(), caps: new Set(), ranges: {}, near: false, n50: false, rule: '', ruleFn: null, sort: SCR_ALL ? 'to' : 'mcap', dir: -1, page: 0};

const bigIdxHTML = ix => `<span class="v num">${fmt(ix.v)}</span><span class="c num ${tone(ix.c)}">${sgn(ix.v - ix.v / (1 + ix.c / 100))} (${sgn(ix.c, 2, '%')}) today</span>`;
const tilesHTML = () => MKT.indices.map(x => `<div class="tile ${x.neutral ? 'n' : x.c >= 0 ? 'u' : 'd'}" data-k="${x.k}"><div class="nm">${esc(x.name)}</div><div class="v num">${fmt(x.v)}</div><div class="c num ${x.neutral ? 'flat' : tone(x.c)}">${sgn(x.c, 2, '%')}</div>${spark(x.p.slice(N - 60))}</div>`).join('');
function moversHTML() { const n50 = STOCKS.filter(s => s.n50).sort((a, c) => c.chg - a.chg), mv = state.movers === 'g' ? n50.slice(0, 6) : n50.slice(-6).reverse(); return mv.map(s => `<li><a href="#stock-${s.slug}"><span class="mn">${esc(s.name)}<span class="ms">${esc(s.sector)}</span></span><span class="num">\u20b9${fmt(s.price)}</span><span class="pill num ${tone(s.chg)}">${sgn(s.chg, 2, '%')}</span></a></li>`).join(''); }
const coPriceHTML = s => `<div class="v num">\u20b9${fmt(s.price)}</div><div class="c num ${tone(s.chg)}">${sgn(s.price - s.price / (1 + s.chg / 100))} (${sgn(s.chg, 2, '%')}) today</div><div class="asof">${LIVE.on ? 'Live, 15 minutes delayed' : 'Close on 20 Nov 2026, end-of-day data'}</div>`;
function viewHome() {
  const b = MKT.breadth, tot = b.adv + b.dec + b.unch, ix = IDX[state.idx];
  const n50 = STOCKS.filter(s => s.n50).sort((a, c) => c.chg - a.chg);
  const secs = Object.entries(MKT.sectors).sort((a, c) => c[1][state.secPer] - a[1][state.secPer]);
  const cal = [['Mon 23 Nov', 18, ['bharatforg', 'ashokley', 'glandpharma']], ['Tue 24 Nov', 11, ['jublpharma', 'hindcopper']], ['Wed 25 Nov', 9, ['nhpc', 'lindeindia']], ['Thu 26 Nov', 6, ['gujgasltd']], ['Fri 27 Nov', 4, ['pvrinox']]];
  app.innerHTML = `
  <section class="hero">
    <div class="hero-text">
      <span class="eyebrow">Market pulse · ${MKT.date}</span>
      <h1>${esc(MKT.verdict[0])}<span class="hl">${esc(MKT.verdict[1])}</span>${esc(MKT.verdict[2])}</h1>
      <p>Everything the Indian market did today, in plain words and clear charts. Then dig into any of ${STOCKS.length} ${REAL ? '' : 'sample '}stocks with your own filters.</p>
      <div class="hero-cta"><a class="btn" href="#stocks">Explore all stocks</a><a class="btn ghost" href="#learn">Learn stock market</a></div>
    </div>
    <div class="card">
      <div class="card-h"><div>
        <div class="seg" role="group" aria-label="Index">${['nifty', 'bank', 'mid'].map(k => `<button data-idx="${k}" aria-pressed="${state.idx === k}">${IDX[k].name}</button>`).join('')}</div>
        <div class="big-idx" id="bigIdx" style="margin-top:10px">${bigIdxHTML(ix)}</div></div>
        <div class="seg" role="group" aria-label="Period">${[['1M', 21], ['6M', 125], ['1Y', 250], ['5Y', 1250]].map(([l, d]) => `<button data-days="${d}" aria-pressed="${state.idxDays === d}">${l}</button>`).join('')}</div>
      </div>
      <div id="idxChart"></div>
    </div>
  </section>
  <section class="tiles" id="tiles" aria-label="Indices">${tilesHTML()}</section>
  <section class="explore">${[...(REAL ? [] : [['brief', 'Market brief', 'Today in plain words, 3 minutes']]), ['market', 'Market analysis', 'Trend, breadth, VIX, valuation'], ['sectors', 'Sector analysis', 'Returns, strength, rotation'], ['options', 'Options data', 'Open interest, PCR, volatility'], ['stocks', 'All stocks', 'Filter and research yourself']].map(([h, t, d]) => `<a class="card ex" href="#${h}"><b>${t} →</b><span>${d}</span></a>`).join('')}</section>
  <div class="grid">
    <section class="card c8" id="home-sectors">
      <div class="card-h"><div><h2>Sector moves</h2><div class="sub">NSE sector indices. Tap a sector to see more.</div></div>
        <div class="seg" role="group" aria-label="Period">${PERIODS.map((p, i) => `<button data-per="${i}" aria-pressed="${state.secPer === i}">${p}</button>`).join('')}</div></div>
      <ul class="heat">${secs.map(([n, v]) => `<li><button class="cell ${heatClass(v[state.secPer], PSCALE[state.secPer])}" data-sector="${esc(n)}"><span class="cn">${esc(n)}</span><span class="cv num">${sgn(v[state.secPer], 2, '%')}</span></button></li>`).join('')}</ul>
      <div class="cardlink"><a href="#sectors">Full sector analysis →</a></div>
    </section>
    <section class="card c4" id="breadth">
      <div class="card-h"><div><h2>${term('Breadth', 'How many stocks rose versus fell. Strong breadth means the move was broad, not carried by a few heavyweights.')}</h2><div class="sub">All NSE stocks</div></div></div>
      <div class="brow num"><span class="up">${fmt(b.adv, 0)} up</span><span class="muted">${b.unch}</span><span class="down">${fmt(b.dec, 0)} down</span></div>
      <div class="bbar"><i style="width:${b.adv / tot * 100}%;background:var(--up)"></i><i style="width:${b.unch / tot * 100}%;background:var(--line-strong)"></i><i style="width:${b.dec / tot * 100}%;background:var(--down)"></i></div>
      <ul class="stats">
        <li><span>Advance / decline ratio</span><b class="num">${xx(b.adv / b.dec, 2)}</b></li>
        <li><span>52-week highs / lows</span><b class="num"><span class="up">${b.hi}</span> / <span class="down">${b.lo}</span></b></li>
        <li><span>${term('Above 200-day average', 'Share of Nifty 500 stocks trading above their 200-day moving average, a gauge of the longer trend.')}</span><b class="num">${b.a200 == null ? '<span class="muted">needs 200 sessions</span>' : fmt(b.a200, 1) + '%' + (b.a200p == null ? '' : ` <span class="${tone(b.a200 - b.a200p)}">${sgn(b.a200 - b.a200p, 1)}</span>`)}</b></li>
      </ul>
    </section>
    <section class="card c5" id="movers">
      <div class="card-h"><div><h2>Biggest moves in Nifty 50</h2><div class="sub">End-of-day change. Facts, not tips.</div></div>
        <div class="seg" role="group" aria-label="Show">${[['g', 'Gainers'], ['l', 'Losers']].map(([k, l]) => `<button data-mv="${k}" aria-pressed="${state.movers === k}">${l}</button>`).join('')}</div></div>
      <ul class="movers" id="moversList">${moversHTML()}</ul>
    </section>
    <section class="card c7" id="flows">${flowsCard()}
    </section>
    ${REAL ? homeCalCard() : `<section class="card c7" id="results">
      <div class="card-h"><div><h2>Results calendar</h2><div class="sub">Quarterly results due next week</div></div></div>
      <ul class="cal">${cal.map(([d, n, ss]) => `<li><span class="day">${d}</span><span class="co">${ss.map(k => `<a href="#stock-${k}">${esc(BY[k].name)}</a>`).join(', ')} and others</span><span class="pill flat num">${n} companies</span></li>`).join('')}</ul>
    </section>`}
    ${REAL ? '' : `    <section class="card c5 cta-card">
      <h2>Do your own research</h2>
      <p class="muted" style="margin:0">Filter every stock by valuation, quality, growth and returns, or write your own rule like <code style="background:var(--sunk);padding:1px 5px;border-radius:4px">roe &gt; 18 and pe &lt; 25</code>.</p>
      <ul><li>Choose every filter yourself</li><li>Sort by any column</li><li>Open any company for its results, peers and shareholding</li></ul>
      <div><a class="btn" href="#stocks">Open the stock screener</a></div>
    </section>`}
    <div id="homeLearn" class="c12" hidden></div>
    ${newsWrap([officialCard(6)], headlinesCard(3))}
  </div>`;
  LEARN.mountHome(document.getElementById('homeLearn'));
  lineChart($('#idxChart'), ix.p, state.idxDays, {label: ix.name + ' price', neutral: false});
  app.querySelectorAll('[data-idx]').forEach(b => b.onclick = () => { state.idx = b.dataset.idx; viewHome(); });
  app.querySelectorAll('[data-days]').forEach(b => b.onclick = () => { state.idxDays = +b.dataset.days; viewHome(); });
  app.querySelectorAll('[data-per]').forEach(b => b.onclick = () => { state.secPer = +b.dataset.per; viewHome(); });
  bindFlows(app);
  app.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { state.movers = b.dataset.mv; viewHome(); });
  app.querySelectorAll('[data-sector]').forEach(b => b.onclick = () => { const n = b.dataset.sector; if (!PROF[n]) { location.hash = 'sectors'; return; } resetScr(); scr.sectors.add(n); location.hash = 'stocks'; });
  drawHomeCal();
  bindMore(app); app.querySelectorAll('[data-news-all]').forEach(a => a.onclick = () => { state.mTab = 'news'; });
}

/* ---------- screener ---------- */
const ALIAS = {pe: 'pe', pb: 'pb', roe: 'roe', roce: 'roce', de: 'de', debt_equity: 'de', dy: 'dy', dividend_yield: 'dy', mcap: 'mcap', market_cap: 'mcap', price: 'price', r1y: 'r1y', return_1y: 'r1y', chg: 'chg', change: 'chg', g3y: 'g3y', sales_growth: 'g3y', del: 'del', delivery: 'del', off52: 'off52', w1: 'w1', m1: 'm1', m3: 'm3', to: 'to', turnover: 'to', return_1w: 'w1', return_1m: 'm1', return_3m: 'm3'};
function parseRule(src) {
  const toks = []; const re = /\s*(>=|<=|!=|==|=|>|<|\(|\)|[A-Za-z_][A-Za-z0-9_]*|-?\d+(?:\.\d+)?)/y; let m, pos = 0;
  src = src.trim(); if (!src) return null;
  while (pos < src.length) { re.lastIndex = pos; m = re.exec(src); if (!m) throw new Error(`I don't understand "${src.slice(pos).trim().split(/\s/)[0]}". Use fields, numbers, > < >= <= =, and, or, brackets.`); toks.push(m[1]); pos = re.lastIndex; while (pos < src.length && src[pos] === ' ') pos++; }
  let i = 0; const peek = () => toks[i], next = () => toks[i++];
  const val = () => { const t = next(); if (t == null) throw new Error('The rule ends too early.'); if (/^-?\d/.test(t)) return () => +t; const k0 = ALIAS[t.toLowerCase()], k = SCR_ALL && !RANGES_R.includes(k0) ? null : k0; if (!k) throw new Error(`Unknown field "${t}". Try: ${SCR_ALL ? RANGES_R.join(', ') : 'pe, pb, roe, roce, de, dy, mcap, price, r1y, chg, g3y, del'}.`); return s => s[k]; };
  const OPS = {'>': (a, b) => a > b, '<': (a, b) => a < b, '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '=': (a, b) => a === b, '==': (a, b) => a === b, '!=': (a, b) => a !== b};
  const cmp = () => {
    if (peek() === '(') { next(); const e = or(); if (next() !== ')') throw new Error('A bracket is not closed.'); return e; }
    const a = val(), op = next(); if (!OPS[op]) throw new Error(`Expected a comparison like > or < after a field.`); const b = val(), f = OPS[op];
    return s => { const x = a(s), y = b(s); return x != null && y != null && f(x, y); };
  };
  const and = () => { let l = cmp(); while ((peek() || '').toLowerCase() === 'and') { next(); const r = cmp(), ll = l; l = s => ll(s) && r(s); } return l; };
  const or = () => { let l = and(); while ((peek() || '').toLowerCase() === 'or') { next(); const r = and(), ll = l; l = s => ll(s) || r(s); } return l; };
  const fn = or(); if (i < toks.length) throw new Error(`Unexpected "${toks[i]}". Join conditions with "and" or "or".`); return fn;
}
function resetScr() { scr.q = ''; scr.sectors.clear(); scr.caps.clear(); scr.ranges = {}; scr.near = false; scr.n50 = false; scr.rule = ''; scr.ruleFn = null; scr.page = 0; }
function filtered() {
  const q = scr.q.trim().toLowerCase();
  return scrList().filter(s => {
    if (q && !s.name.toLowerCase().includes(q) && !s.sym.toLowerCase().includes(q)) return false;
    if (scr.sectors.size && !scr.sectors.has(s.sector)) return false;
    if (scr.caps.size && !scr.caps.has(capOf(s))) return false;
    if (scr.n50 && !s.n50) return false;
    if (scr.near && s.off52 < -5) return false;
    for (const [k, [lo, hi]] of Object.entries(scr.ranges)) { const v = s[k]; if ((lo !== '' && lo != null) || (hi !== '' && hi != null)) { if (v == null) return false; if (lo !== '' && lo != null && v < +lo) return false; if (hi !== '' && hi != null && v > +hi) return false; } }
    if (scr.ruleFn && !scr.ruleFn(s)) return false;
    return true;
  }).sort((a, b) => { const x = a[scr.sort], y = b[scr.sort]; if (typeof x === 'string') return scr.dir * x.localeCompare(y); return scr.dir * ((x ?? -1e15) - (y ?? -1e15)); });
}
const scrList = () => SCR_ALL || STOCKS;
const COLS_S = ['name', 'price', 'chg', 'mcap', 'pe', 'roe', 'de', 'dy', 'g3y', 'r1y', 'del'];
const RANGES_S = ['pe', 'pb', 'roe', 'roce', 'de', 'dy', 'g3y', 'r1y', 'del'];
const COLS_R = ['name', 'price', 'chg', 'm1', 'r1y', 'mcap', 'pe', 'roe', 'de', 'dy', 'to', 'del'];
const RANGES_R = ['price', 'chg', 'w1', 'm1', 'm3', 'r1y', 'off52', 'mcap', 'pe', 'pb', 'roe', 'roce', 'de', 'dy', 'g3y', 'to', 'del'];
const PAGE = 25;
function viewStocks() {
  const R = !!SCR_ALL, COLS = R ? COLS_R : COLS_S, RANGES = R ? RANGES_R : RANGES_S, ALL = scrList();
  if (R && !CO.rows) loadCo().then(() => { if (location.hash === '#stocks') viewStocks(); });
  const SECS = R ? [...new Set(SCR_ALL.map(s => s.sector).filter(Boolean))].sort() : Object.keys(PROF).sort();
  const fields = R ? RANGES_R : ['pe', 'pb', 'roe', 'roce', 'de', 'dy', 'mcap', 'price', 'r1y', 'chg', 'g3y', 'del'];
  app.innerHTML = `
  <div class="page-h"><div><h1>All stocks</h1><p class="keep">Pick your own filters. Nothing here is a recommendation: you set every condition, we only show the numbers.</p></div>
    <button class="btn ghost ftoggle" id="ftog" aria-expanded="false" aria-controls="filters">Filters</button></div>
  <div class="scr">
    <aside class="card filters" id="filters" data-open="false" aria-label="Filters">
      <div class="card-h" style="margin-bottom:4px"><h3>Filters</h3><button class="chip" id="reset">Clear all</button></div>
      <div class="fgroup"><label class="flabel" for="fq">Name or symbol</label><input class="fsearch" id="fq" placeholder="e.g. Tata, INFY" value="${esc(scr.q)}"></div>
      ${R && !SECS.length ? `<div class="fgroup"><label class="toggle"><input type="checkbox" id="fn50" ${scr.n50 ? 'checked' : ''}>Only Nifty 50 members</label></div>` : `<div class="fgroup"><span class="flabel">Sector</span><div class="chips scroll">${SECS.map(s => `<button class="chip" data-sec="${esc(s)}" aria-pressed="${scr.sectors.has(s)}">${esc(s)}</button>`).join('')}</div></div>
      <div class="fgroup"><span class="flabel">Company size (market cap)</span><div class="chips">${[['Large', '≥ ₹1 lakh cr'], ['Mid', '₹30k–1 lakh cr'], ['Small', '< ₹30k cr']].map(([c, t]) => `<button class="chip" data-cap="${c}" aria-pressed="${scr.caps.has(c)}" data-tip="${t}">${c}</button>`).join('')}</div>
        <label class="toggle" style="margin-top:10px"><input type="checkbox" id="fn50" ${scr.n50 ? 'checked' : ''}>Only Nifty 50 members</label></div>`}
      <div class="fgroup"><span class="flabel">Ranges (leave blank to ignore)</span>
        ${RANGES.map(k => { const [lo, hi] = scr.ranges[k] || ['', '']; return `<div class="range"><label for="r-${k}-lo">${F[k][0]}</label><input id="r-${k}-lo" data-r="${k}" data-e="0" inputmode="decimal" placeholder="min" value="${lo}"><input id="r-${k}-hi" data-r="${k}" data-e="1" inputmode="decimal" placeholder="max" value="${hi}" aria-label="${F[k][0]} max"></div>`; }).join('')}
        <label class="toggle" style="margin-top:8px"><input type="checkbox" id="fnear" ${scr.near ? 'checked' : ''}>Within 5% of 52-week high</label></div>
      <div class="fgroup rule"><label class="flabel" for="frule" style="margin:0">Or write your own rule</label>
        <textarea id="frule" spellcheck="false" placeholder="${R ? 'm3 > 10 and to > 50 and off52 > -5' : 'roe > 18 and (pe < 25 or dy > 2)'}">${esc(scr.rule)}</textarea><div id="rmsg" class="help">Fields: ${fields.map(f => `<code>${f}</code>`).join(' ')}</div></div>
    </aside>
    <section class="card" style="padding:16px" aria-live="polite" data-upd="px">
      <div class="results-h"><span class="count" id="count"></span><div class="active" id="active"></div></div>
      <div class="tbl-wrap"><table class="scr-tbl"><thead><tr>${COLS.map(c => `<th data-sort="${c}" scope="col" class="col-${c}">${c === 'name' ? 'Company' : F[c][0]}</th>`).join('')}</tr></thead><tbody id="rows"></tbody></table></div>
      <div class="pager"><span id="pinfo"></span><span><button class="chip" id="prev">Previous</button> <button class="chip" id="next">Next</button></span></div>
    </section>
  </div>`;
  const draw = () => {
    const rows = filtered(), pages = Math.max(1, Math.ceil(rows.length / PAGE)); scr.page = Math.min(scr.page, pages - 1);
    $('#count').textContent = `${fmt(rows.length, 0)} of ${fmt(ALL.length, 0)} stocks`;
    let shown; try { shown = API.page(rows.slice(scr.page * PAGE), PAGE); } catch (e) { $('#rows').innerHTML = `<tr><td colspan="${COLS.length}" style="text-align:left;padding:24px">${RATE_MSG}</td></tr>`; return; }
    $('#rows').innerHTML = shown.map(s => R ? `<tr><td><a href="${coHref(s)}">${esc(s.name)}</a><small>${esc(s.sym)}${s.sector ? ' · ' + esc(s.sector) : ''}</small></td>
      <td>${rs(s.price)}</td>${['chg', 'm1', 'r1y'].map(k => `<td class="${tone(s[k])}">${spc(s[k], k === 'chg' ? 2 : 1)}</td>`).join('')}<td>${nar(crs(s.mcap), s.mcap)}</td><td>${nar(xx(s.pe), s.pe)}</td><td>${nar(pc(s.roe), s.roe)}</td><td>${nar(xx(s.de, 2), s.de)}</td><td>${nar(pc(s.dy, 2), s.dy)}</td><td>${crs(s.to)}</td><td>${pc(s.del)}</td></tr>` : `<tr><td><a href="#stock-${s.slug}">${esc(s.name)}</a><small>${esc(s.sym)} · ${esc(s.sector)}</small></td>
      <td>${rs(s.price)}</td><td class="${tone(s.chg)}">${spc(s.chg, 2)}</td><td>${crs(s.mcap)}</td><td>${xx(s.pe)}</td><td>${pc(s.roe)}</td><td>${nar(xx(s.de, 2), s.de)}</td><td>${pc(s.dy, 2)}</td><td>${spc(s.g3y)}</td><td class="${tone(s.r1y)}">${spc(s.r1y)}</td><td>${pc(s.del)}</td></tr>`).join('') || `<tr><td colspan="${COLS.length}" style="text-align:left;padding:24px" class="muted">No stocks match. Loosen a filter or clear all.</td></tr>`;
    $('#rows').querySelectorAll('tr').forEach(tr => { if (tr.children.length === COLS.length) [...tr.children].forEach((td, i) => { td.classList.add('col-' + COLS[i]); if (i) td.dataset.l = F[COLS[i]][0]; }); });
    $('#pinfo').textContent = `Page ${scr.page + 1} of ${pages}`;
    $('#prev').disabled = scr.page === 0; $('#next').disabled = scr.page >= pages - 1;
    app.querySelectorAll('th[data-sort]').forEach(th => { if (th.dataset.sort === scr.sort) th.setAttribute('aria-sort', scr.dir > 0 ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort'); });
    const act = [];
    scr.sectors.forEach(s => act.push([s, () => scr.sectors.delete(s)]));
    scr.caps.forEach(c => act.push([c + ' cap', () => scr.caps.delete(c)]));
    if (scr.n50) act.push(['Nifty 50', () => { scr.n50 = false; }]);
    if (scr.near) act.push(['Near 52W high', () => { scr.near = false; }]);
    for (const [k, [lo, hi]] of Object.entries(scr.ranges)) if (lo !== '' || hi !== '') act.push([`${F[k][0]} ${lo !== '' ? '≥ ' + lo : ''}${lo !== '' && hi !== '' ? ', ' : ''}${hi !== '' ? '≤ ' + hi : ''}`, () => { delete scr.ranges[k]; }]);
    if (scr.ruleFn) act.push(['Your rule', () => { scr.rule = ''; scr.ruleFn = null; }]);
    $('#active').innerHTML = act.map((a, i) => `<button data-a="${i}" aria-label="Remove ${esc(a[0])}">${esc(a[0])}</button>`).join('');
    $('#active').querySelectorAll('button').forEach(b => b.onclick = () => { act[+b.dataset.a][1](); viewStocks(); });
  };
  $('#fq').oninput = e => { scr.q = e.target.value; scr.page = 0; draw(); };
  app.querySelectorAll('[data-sec]').forEach(b => b.onclick = () => { const s = b.dataset.sec; scr.sectors.has(s) ? scr.sectors.delete(s) : scr.sectors.add(s); b.setAttribute('aria-pressed', scr.sectors.has(s)); scr.page = 0; draw(); });
  app.querySelectorAll('[data-cap]').forEach(b => b.onclick = () => { const s = b.dataset.cap; scr.caps.has(s) ? scr.caps.delete(s) : scr.caps.add(s); b.setAttribute('aria-pressed', scr.caps.has(s)); scr.page = 0; draw(); });
  app.querySelectorAll('[data-r]').forEach(inp => inp.oninput = () => { const k = inp.dataset.r, r = scr.ranges[k] || ['', '']; r[+inp.dataset.e] = inp.value.trim().replace(/[^\d.\-]/g, ''); scr.ranges[k] = r; scr.page = 0; draw(); });
  $('#fn50').onchange = e => { scr.n50 = e.target.checked; draw(); };
  $('#fnear').onchange = e => { scr.near = e.target.checked; draw(); };
  $('#frule').oninput = e => {
    scr.rule = e.target.value; const msg = $('#rmsg');
    try { scr.ruleFn = parseRule(scr.rule); msg.className = scr.ruleFn ? 'ok' : 'help'; msg.textContent = scr.ruleFn ? 'Rule applied.' : ''; }
    catch (err) { scr.ruleFn = null; msg.className = 'err'; msg.textContent = err.message; }
    scr.page = 0; draw();
  };
  $('#reset').onclick = () => { resetScr(); viewStocks(); };
  $('#prev').onclick = () => { scr.page--; draw(); };
  $('#next').onclick = () => { scr.page++; draw(); };
  $('#ftog').onclick = () => { const f = $('#filters'), o = f.dataset.open !== 'true'; f.dataset.open = o; $('#ftog').setAttribute('aria-expanded', o); };
  app.querySelectorAll('th[data-sort]').forEach(th => th.onclick = () => { const k = th.dataset.sort; if (scr.sort === k) scr.dir = -scr.dir; else { scr.sort = k; scr.dir = k === 'name' ? 1 : -1; } draw(); });
  draw();
}


/* ---------- results calendar: board meetings announced on NSE (no estimates) ---------- */
const CAL = {rows: null, p: null, note: ''};
function loadCal() {
  if (CAL.rows) return Promise.resolve(CAL.rows);
  if (!REAL) { CAL.rows = []; return Promise.resolve(CAL.rows); }
  return CAL.p || (CAL.p = Promise.all([getJSON('/v1/calendar.json'), loadCo()]).then(([j]) => { CAL.rows = (j && j.available && j.rows) || []; CAL.note = (j && j.note) || ''; CAL.by = {}; CAL.rows.forEach(r => { if (r.status === 'upcoming' && !CAL.by[r.s]) CAL.by[r.s] = r; }); return CAL.rows; }));
}
const dayLong = iso => dlabel(Date.parse(iso + 'T00:00:00Z'), true);
const STATUS = {upcoming: 'Upcoming', reported: 'Reported', held: 'Meeting held'};
const calRows = () => (CAL.rows || []).map(r => ({...r, row: SCR_ALL && realRow(r.s)})).filter(r => r.row);
const TODAY_ISO = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
function homeCalCard() {
  return `<section class="card c12" id="results" data-upd="px"><div class="card-h"><h2>Results this week</h2></div><div id="calHome"><div class="skel" style="height:120px"></div></div><div class="cardlink"><a href="#market" id="calAll">Full calendar →</a></div></section>`;
}
function drawHomeCal() {
  const box = $('#calHome'); if (!box) return;
  if (!REAL) { box.innerHTML = '<p class="muted">Needs the nightly data build.</p>'; return; }
  loadCal().then(() => {
    if (!$('#calHome')) return;
    const t = TODAY_ISO(), wk = new Date(Date.parse(t + 'T00:00:00Z') + 7 * 864e5).toISOString().slice(0, 10), big = r => -(r.row.mcap || 0);
    const up = calRows().filter(r => r.status === 'upcoming' && r.day <= wk).sort((a, b) => big(a) - big(b)).slice(0, 8);
    const done = calRows().filter(r => r.status === 'reported').sort((a, b) => big(a) - big(b)).slice(0, 4);
    const li = r => `<li><span class="day">${dayLong(r.day)}</span><span class="co"><a href="${coHref(r.row)}">${esc(r.row.name)}</a></span><span class="pill ${r.status === 'upcoming' ? 'acc' : r.status === 'reported' ? 'up' : 'flat'}">${r.status === 'upcoming' ? 'NSE' : STATUS[r.status]}</span></li>`;
    const later = calRows().filter(r => r.status === 'upcoming' && r.day > wk).sort((a, b) => a.day.localeCompare(b.day))[0];
    box.innerHTML = `<div class="cal2"><div><h3 class="h3">Coming up</h3>${up.length ? `<ul class="cal">${up.map(li).join('')}</ul>` : `<p class="muted" style="margin:0 0 8px">No results meetings announced on NSE for the next 7 days.${later ? ` Next: ${esc(later.row.name)} on ${dayLong(later.day)}.` : ''}</p>`}</div>`
      + (done.length ? `<div><h3 class="h3">Reported this week</h3><ul class="cal">${done.map(li).join('')}</ul></div>` : '') + '</div>'
      + `<p class="credit">Board meetings announced on NSE to approve financial results.</p>`;
  });
  const a = $('#calAll'); if (a) a.onclick = () => { state.mTab = 'results'; };
}
const calState = {week: '', sec: '', n50: false, st: '', n: 40};
function marketCalCard() {
  return REAL ? `<section class="card c12" id="calFull" data-upd="px"><div class="card-h"><h2>Results calendar</h2><span class="muted" style="font-size:12px">Board meetings announced on NSE</span></div><div id="calBox"><div class="skel" style="height:160px"></div></div></section>` : '';
}
function drawMarketCal() {
  const box = $('#calBox'); if (!box) return;
  loadCal().then(() => {
    if (!$('#calBox')) return;
    const all = calRows(), monday = iso => { const d = new Date(iso + 'T00:00:00Z'), k = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - k); return d.toISOString().slice(0, 10); };
    const weeks = [...new Set(all.map(r => monday(r.day)))].sort();
    const secs = [...new Set(all.map(r => r.row.sector).filter(Boolean))].sort();
    const rows = all.filter(r => (!calState.week || monday(r.day) === calState.week) && (!calState.sec || r.row.sector === calState.sec) && (!calState.n50 || r.row.n50) && (!calState.st || r.status === calState.st))
      .sort((a, b) => a.day.localeCompare(b.day) || (b.row.mcap || 0) - (a.row.mcap || 0));
    const wk = w => { const d = new Date(w + 'T00:00:00Z'); return 'Week of ' + d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()]; };
    box.innerHTML = all.length ? `<div class="calf">${segBtns('cw', [['', 'All weeks'], ...weeks.map(w => [w, wk(w)])], calState.week)}${segBtns('cs', [['', 'All'], ['upcoming', 'Upcoming'], ['reported', 'Reported']], calState.st)}
        <label class="calsel">Sector <select id="calSec"><option value="">All sectors</option>${secs.map(s => `<option${s === calState.sec ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
        <label class="toggle"><input type="checkbox" id="calN50"${calState.n50 ? ' checked' : ''}>Nifty 50 only</label></div>
      <p class="muted" style="margin:8px 0">${fmt(rows.length, 0)} companies</p>
      <div class="tbl-wrap"><table class="stack"><thead><tr><th>Company</th><th>Sector</th><th>Board meeting</th><th>Purpose</th><th>Status</th><th>Announced</th></tr></thead><tbody>${rows.slice(0, calState.n).map(r => `<tr><td><a href="${coHref(r.row)}">${esc(r.row.name)}</a></td><td>${esc(r.row.sector || '—')}</td><td>${dayLong(r.day)}</td><td>${esc(r.purpose)}</td><td><span class="pill ${r.status === 'upcoming' ? 'acc' : r.status === 'reported' ? 'up' : 'flat'}">${STATUS[r.status]}</span></td><td>${r.exchange}, ${dayLong(r.announced)}</td></tr>`).join('')}</tbody></table></div>
      ${rows.length > calState.n ? `<button class="chip" id="calMore" style="margin-top:10px">Show ${fmt(Math.min(40, rows.length - calState.n), 0)} more</button>` : ''}` : '<p class="muted">No results meetings announced on NSE right now.</p>';
    stackLabels(box);
    box.querySelectorAll('[data-cw]').forEach(b => b.onclick = () => { calState.week = b.dataset.cw; calState.n = 40; drawMarketCal(); });
    box.querySelectorAll('[data-cs]').forEach(b => b.onclick = () => { calState.st = b.dataset.cs; calState.n = 40; drawMarketCal(); });
    if ($('#calSec')) $('#calSec').onchange = e => { calState.sec = e.target.value; calState.n = 40; drawMarketCal(); };
    if ($('#calN50')) $('#calN50').onchange = e => { calState.n50 = e.target.checked; calState.n = 40; drawMarketCal(); };
    if ($('#calMore')) $('#calMore').onclick = () => { calState.n += 40; drawMarketCal(); };
  });
}

/* ---------- news: PIB titles and links, GDELT counts and tone (never publisher headlines) ---------- */
const NEWS = REAL && REAL.news;
const gdeltCredit = () => `<a class="credit" href="https://www.gdeltproject.org/" target="_blank" rel="noopener">Data: The GDELT Project</a>`;
function officialCard(n = 8) {
  const o = NEWS && NEWS.official; if (!o || !o.available || !o.items.length) return '';
  return `<section class="card c6" id="official"><div class="card-h"><h2>Official news</h2><span class="tag src">Source: PIB</span></div>
    <ul class="newslist">${o.items.slice(0, n).map(i => `<li><a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.title)}</a><small>${dlabel(Date.parse(i.day + 'T00:00:00Z'), true)} · PIB</small></li>`).join('')}</ul>
    <p class="credit">Press releases of the Government of India, from the Press Information Bureau.</p></section>`;
}
function pulseNewsCard() {
  const p = NEWS && NEWS.pulse; if (!p || !p.available) return '';
  return `<section class="card c6" id="newsPulse"><div class="card-h"><h2>${term('News pulse', 'How many articles in Indian outlets mentioned the Sensex or Nifty each day, coloured by their average media tone (green warmer, red cooler). Descriptive only.')}</h2>${gdeltCredit()}</div><div id="npChart"></div></section>`;
}
function trendingCard() {
  const t = NEWS && NEWS.trending, rows = t && t.available ? t.items.filter(r => r.change > 0) : []; if (!rows.length) return '';
  return `<section class="card c6" id="trendingNews"><div class="card-h"><h2>${term('Trending in the news', 'Large companies whose news mentions this week rose most against their usual week (the four weeks before). Media tone is the average tone of that coverage: descriptive, not a signal.')}</h2>${gdeltCredit()}</div>
    <div class="tbl-wrap"><table class="stack"><thead><tr><th>Company</th><th>Mentions this week</th><th>vs usual</th><th>Media tone</th></tr></thead><tbody>${rows.map(r => { const s = SCR_ALL && realRow(r.symbol); return `<tr><td>${s ? `<a href="${coHref(s)}">${esc(r.name)}</a>` : esc(r.name)}</td><td>${fmt(r.week, 0)}</td><td class="${tone(r.change)}">${sgn(r.change, 0, '%')}</td><td class="${tone(r.tone)}">${sgn(r.tone, 1)}</td></tr>`; }).join('')}</tbody></table></div></section>`;
}
function drawNewsPulse() {
  const p = NEWS && NEWS.pulse, box = $('#npChart'); if (!box || !p || !p.available) return;
  barChart(box, p.days.map((d, i) => ({label: dlabel(Date.parse(d + 'T00:00:00Z')), v: p.volume[i], tone: p.tone[i], color: p.tone[i] == null ? '#B9C6DD' : p.tone[i] >= 0 ? '#2E8B6E' : '#C0612B'})), {dp: 0, h: 190, label: 'Daily news volume', tip: r => `<b>${fmt(r.v, 0)}</b> articles${r.tone != null ? `<br>Media tone ${sgn(r.tone, 2)}` : ''}`});
}

/* NewsData.io headlines: headline, source, date, link only; shown only when the build had a key */
const ndCredit = () => `<a class="credit" href="https://newsdata.io" target="_blank" rel="noopener">Powered by NewsData.io</a>`;
/* headlines that pass on a buy/sell call, target or trade idea are never shown (same pattern as ADVICE in engine news.py) */
const ADVICE = /\b(?:buy|sell(?![- ]?off)|accumulate|stocks? to (?:watch|bet on)|to watch|stocks? in focus|top picks?|picks?|targets?|stop[- ]?loss|trading (?:plan|strategy|ideas?|calls?)|should you|multibagger|recommend\w*|bullish on|bearish on|book profits?|technical calls?)\b/i;
const noAdvice = items => (items || []).filter(i => !ADVICE.test(i.title || ''));
const newsNote = () => `<p class="newsnote">Headlines are from third-party publishers via NewsData.io and link to the original. InsideMarket has not checked them and does not endorse any view in them.</p>`;
const headItem = i => `<li><a href="${esc(i.url)}" target="_blank" rel="noopener nofollow">${esc(i.title)}</a><small>${esc(i.source || '')}${i.source ? ' · ' : ''}${dlabel(Date.parse(i.day + 'T00:00:00Z'), true)}</small></li>`;
/* a headline list that shows `n` and opens to all of them in place (no scrolling box) */
const moreList = (id, items, n) => `<ul class="newslist" id="${id}">${items.map((i, k) => headItem(i).replace('<li>', k < n ? '<li>' : '<li hidden>')).join('')}</ul>${items.length > n ? `<button class="chip more-news" data-more="${id}" type="button">Show all ${items.length} headlines</button>` : ''}`;
function bindMore(root = document) { root.querySelectorAll('[data-more]').forEach(b => b.onclick = () => { const ul = document.getElementById(b.dataset.more); const open = b.dataset.open !== '1'; ul.querySelectorAll('li').forEach((li, k) => { if (k >= +ul.dataset.n) li.hidden = !open; }); b.dataset.open = open ? '1' : ''; b.textContent = open ? 'Show fewer' : `Show all ${ul.children.length} headlines`; }); root.querySelectorAll('ul.newslist[id]').forEach(ul => { if (!ul.dataset.n) ul.dataset.n = [...ul.children].filter(li => !li.hidden).length; }); }
/* news layout: headlines on the right, the other news cards stacked on the left, each card only as tall as its content; on phones headlines come first */
function newsWrap(left, right) {
  left = left.filter(Boolean);
  if (!left.length && !right) return '';
  if (!left.length || !right) return `<div class="c12 newswrap one"><div class="col">${left.join('')}${right || ''}</div></div>`;
  return `<div class="c12 newswrap"><div class="col left">${left.join('')}</div><div class="col right">${right}</div></div>`;
}
function headlinesCard(n = 10, cls = 'c6') {
  const h = NEWS && NEWS.headlines, items = h && h.available ? noAdvice(h.items) : []; if (!items.length) return '';
  const home = n <= 3;
  return `<section class="card ${cls}" id="headlines${n}"><div class="card-h"><h2>Market headlines</h2>${ndCredit()}</div>${home ? `<ul class="newslist">${items.slice(0, n).map(headItem).join('')}</ul>${newsNote()}${items.length > n ? `<div class="cardlink"><a href="#market" data-news-all>All news →</a></div>` : ''}` : moreList('hl' + n, items, n) + newsNote()}</section>`;
}
function companyHeadlines(sym) {
  const h = NEWS && NEWS.headlines, list = noAdvice(h && h.available && h.companies && h.companies[sym]);
  return list.length ? `<section class="card c12 sec" id="s-news" data-t="News"><div class="card-h"><h2>In the news</h2>${ndCredit()}</div>${moreList('coNews', list, 5)}${newsNote()}</section>` : '';
}
function companyNewsLine(sym) {
  const c = NEWS && NEWS.companies && NEWS.companies[sym]; if (!c) return '';
  const [week, usual, tn] = c;
  return `<p class="newsline">In the news this week: <b>${fmt(week, 0)}</b> mentions (usual ${fmt(usual, 0)})${tn != null ? `, media tone <b class="${tone(tn)}">${sgn(tn, 1)}</b>` : ''} · ${gdeltCredit()}</p>`;
}

/* ---------- every NSE stock on real data ----------
   companies.json (names, NSE sectors, yearly financials from EulerLab) loads once,
   on the first visit to the screener, a company page or the search box. Ratios that
   need a price (P/E, P/B, market cap, dividend yield) are worked out here on the close. */
const CO = {rows: null, p: null, src: ''};
const getJSON = path => fetch(path, {credentials: 'same-origin'}).then(r => r.ok ? r.json() : null).catch(() => null);
function loadCo() {
  if (CO.rows) return Promise.resolve(CO.rows);
  if (!REAL) { CO.rows = {}; return Promise.resolve(CO.rows); }
  return CO.p || (CO.p = getJSON('/v1/companies.json').then(j => { CO.rows = (j && j.rows) || {}; CO.src = (j && j.source) || ''; coEnrich(); return CO.rows; }));
}
function coEnrich() {
  if (!SCR_ALL || !CO.rows) return;
  SCR_ALL.forEach(s => {
    const c = CO.rows[s.sym]; if (!c) return;
    s.co = c; if (!s.slug && c.n) s.name = c.n; s.sector = c.sec || s.sector; s.ind = c.ind || '';
    s.mcap = c.sh ? s.price * c.sh : null; s.pe = c.eps > 0 ? s.price / c.eps : null; s.pb = c.bv > 0 ? s.price / c.bv : null;
    s.roe = c.roe ?? null; s.roce = c.roce ?? null; s.de = c.de ?? null; s.opm = c.opm ?? null;
    s.dy = c.dps != null && s.price ? c.dps / s.price * 100 : null; s.g3y = c.g3 ?? null; s.p3 = c.p3 ?? null;
  });
}
const coHref = s => '#stock-' + (s.slug || encodeURIComponent(s.sym));
const realRow = sym => SCR_ALL && SCR_ALL.find(x => x.sym === sym);
/* ---------- financial tables that never scroll sideways ----------
   Show the newest periods that fit the card; "Show all" stacks the older ones
   underneath in blocks of the same width instead of adding a scrollbar. */
const PLABL = p => { const [y, m] = p.split('-'); return MONTHS[+m - 1] + ' ' + y; };
const PLAB = p => { const [y, m] = p.split('-'); return MONTHS[+m - 1] + ' ' + y.slice(2); };
function finTable(box, sec, opts = {}) {
  const P = sec.periods, rows = sec.rows, w = box.clientWidth || 700, lw = w < 560 ? 74 : 190, cw = w < 560 ? 64 : 78;
  const fit = opts.fit ? Math.min(opts.fit, P.length) : Math.max(2, Math.min(P.length, Math.floor((w - lw) / cw)));
  const all = !!box._all, blocks = [];
  for (let end = P.length; end > 0; end -= fit) { blocks.push([Math.max(0, end - fit), end]); if (!all) break; }
  const small = w < 560, short = v => { const a = Math.abs(v); return a >= 1e5 ? fmt(v / 1e5, a >= 1e6 ? 0 : 1) + 'L' : a >= 1e4 ? fmt(v / 1e3, 0) + 'k' : a >= 1e3 ? fmt(v / 1e3, 1) + 'k' : fmt(v, 0); };
  /* units by row: % for rates and holdings, d for days, ₹ for EPS, ₹ … for crore amounts, plain only for counts */
  const kind = label => opts.unit === '%' && !/count/i.test(label) ? 'pct' : /count/i.test(label) ? 'count' : /%|growth|EBITDA/i.test(label) ? 'pct' : /Days|Cycle/i.test(label) ? 'days' : /EPS|₹/.test(label) ? 'eps' : 'money';
  const money = v => (v < 0 ? '−₹' : '₹') + (small ? short(Math.abs(v)) : fmt(Math.abs(v), 0));
  const cell = (label, v) => { if (v == null) return '<span class="muted">—</span>'; v = v === 0 ? 0 : v;
    const k = kind(label); return k === 'pct' ? fmt(v, Math.abs(v) < 10 ? 1 : 0) + '%' : k === 'days' ? fmt(v, 0) + ' d' : k === 'eps' ? rs(v, small ? 1 : 2) : k === 'count' ? (small ? short(v) : fmt(v, 0)) : money(v); };
  box.innerHTML = blocks.map(([a, b]) => `<table class="fin"><colgroup><col style="width:${lw}px">${P.slice(a, b).map(() => '<col>').join('')}</colgroup><thead><tr><th>${opts.unit || '₹ crore'}</th>${P.slice(a, b).map(p => `<th>${small ? PLAB(p).replace(' ', '<br>') : PLAB(p)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([lab, vals]) => `<tr class="${/^(Sales|Revenue|Net Profit|Total Assets|Operating Profit|Total Liabilities|Net Cash Flow|Promoters)$/.test(lab) ? 'strong' : ''}"><td>${esc(lab)}</td>${vals.slice(a, b).map(v => `<td>${cell(lab, v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`).join('')
    + (P.length > fit ? `<button class="chip more" type="button">${all ? 'Show fewer' : `Show all ${P.length} ${opts.what || 'periods'}`}</button>` : '');
  box._fin = [sec, opts];
  const b = box.querySelector('.more'); if (b) b.onclick = () => { box._all = !all; finTable(box, sec, opts); };
}
const rowOf = (sec, lab) => { const r = sec && sec.rows.find(x => x[0] === lab); return r ? r[1] : null; };
/* returns over standard windows from a close series (Float64Array on DATES) */
function returnsStrip(ser) {
  const last = N - 1, at = d => { const i = last - d; return i >= 0 && Number.isFinite(ser[i]) ? ser[i] : null; };
  const R = [['1W', 5], ['1M', 21], ['3M', 63], ['6M', 125], ['1Y', 250], ['2Y', 500]].map(([l, d]) => { const p = at(d); return [l, p ? (ser[last] / p - 1) * 100 : null]; }).filter(r => r[1] != null);
  const rets = []; for (let i = Math.max(1, last - 249); i <= last; i++) if (Number.isFinite(ser[i]) && Number.isFinite(ser[i - 1])) rets.push(Math.log(ser[i] / ser[i - 1]));
  const m = rets.reduce((a, b) => a + b, 0) / (rets.length || 1), vol = rets.length > 20 ? Math.sqrt(rets.reduce((a, b) => a + (b - m) ** 2, 0) / (rets.length - 1) * 250) * 100 : null;
  const ma = n => { let s = 0, k = 0; for (let i = last - n + 1; i <= last; i++) if (i >= 0 && Number.isFinite(ser[i])) { s += ser[i]; k++; } return k === n ? s / n : null; };
  const m50 = ma(50), m200 = ma(200);
  return `<div class="rstrip">${R.map(([l, v]) => `<div><span>${l}</span><b class="${tone(v)}">${sgn(v, 1, '%')}</b></div>`).join('')}${vol != null ? `<div><span>${term('Volatility', 'Annualised standard deviation of daily returns over the last year.')}</span><b>${fmt(vol, 1)}%</b></div>` : ''}${m50 ? `<div><span>vs 50-day avg</span><b class="${tone(ser[last] - m50)}">${sgn((ser[last] / m50 - 1) * 100, 1, '%')}</b></div>` : ''}${m200 ? `<div><span>vs 200-day avg</span><b class="${tone(ser[last] - m200)}">${sgn((ser[last] / m200 - 1) * 100, 1, '%')}</b></div>` : ''}</div>`;
}
function viewCompanyReal(sym) {
  const s = realRow(sym);
  if (!s) { app.innerHTML = `<div class="card"><h2>We couldn't find ${esc(sym)}</h2><p class="muted">Search for it above, or <a href="#stocks">browse all stocks</a>.</p></div>`; return; }
  if (!CO.rows) { app.innerHTML = skeleton(); loadCo().then(() => { if (location.hash.slice(1).startsWith('stock-')) route(); }); return; }
  const c = s.co || {}, cap = s.mcap ? capOf(s) : '';
  const peers = SCR_ALL.filter(x => x.co && x !== s && ((c.ind && x.ind === c.ind) || (!c.ind && x.sector === s.sector && s.sector))).sort((a, b) => (b.mcap || 0) - (a.mcap || 0)).slice(0, 9);
  const peerRows = [s, ...peers].sort((a, b) => (b.mcap || 0) - (a.mcap || 0));
  app.innerHTML = `
  <nav class="crumbs" aria-label="Breadcrumb"><a href="#stocks">All stocks</a>${s.sector ? ` / <a href="#stocks" id="crumbSec">${esc(s.sector)}</a>` : ''} / ${esc(s.name)}</nav>
  <header class="co-head">
    <div><h1>${esc(s.name)}</h1><div class="co-tags" id="coTags"><span class="tag">NSE: ${esc(s.sym)}</span>${s.sector ? `<span class="tag">${esc(s.sector)}</span>` : ''}${c.ind && c.ind !== s.sector ? `<span class="tag">${esc(c.ind)}</span>` : ''}${cap ? `<span class="tag">${cap} cap</span>` : ''}</div></div>
    <div class="co-price"><div class="v num">₹${fmt(s.price)}</div><div class="c num ${tone(s.chg)}">${sgn(s.price - s.price / (1 + (s.chg || 0) / 100))} (${sgn(s.chg, 2, '%')}) today</div><div class="asof">Close on ${MKT.date}</div></div>
  </header>
  <div class="tabs" role="tablist" aria-label="Sections" id="coTabs"></div>
  <div class="grid" id="coGrid">
    <section class="card c12 sec" id="s-key" data-t="Key numbers" data-upd="px"><div class="card-h"><h2>Key numbers</h2></div><dl class="metrics" id="coKey"></dl><div id="co52"></div></section>
    <section class="card c12 sec" id="s-chart" data-t="Chart"><div class="card-h"><h2>Price chart</h2>
      <div class="seg" role="group" aria-label="Period">${[['1M', 21], ['6M', 125], ['1Y', 250], ['All', 1250]].map(([l, d]) => `<button data-cd="${d}" aria-pressed="${d === 250}">${l}</button>`).join('')}</div></div>
      <div id="coRet"></div><div id="coChart"><div class="skel" style="height:240px"></div></div></section>
    ${companyHeadlines(s.sym)}
    <div id="coMore" style="display:contents"><section class="card c12"><div class="skel" style="height:180px"></div></section></div>
    <section class="card c12 sec" id="s-peers" data-t="Peers" data-upd="px"><div class="card-h"><h2>Peers</h2>${c.ind ? `<span class="muted" style="font-size:12px">${esc(c.ind)}</span>` : ''}</div>
      ${peers.length ? `<div class="tbl-wrap"><table class="stack"><thead><tr><th>Company</th><th>Price</th><th>Mcap (₹ cr)</th><th>P/E</th><th>P/B</th><th>ROE %</th><th>Div yield %</th><th>1Y %</th></tr></thead><tbody>${peerRows.map(p => `<tr${p === s ? ' class="me"' : ''}><td><a href="${coHref(p)}">${esc(p.name)}</a></td><td>${rs(p.price)}</td><td>${nar(crs(p.mcap), p.mcap)}</td><td>${nar(xx(p.pe), p.pe)}</td><td>${nar(xx(p.pb), p.pb)}</td><td>${nar(pc(p.roe), p.roe)}</td><td>${nar(pc(p.dy, 2), p.dy)}</td><td class="${tone(p.r1y)}">${spc(p.r1y)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No listed peers in the same industry.</p>'}</section>
  </div>
  <p class="facts">Facts only, no ratings or calls. Prices and delivery: NSE end-of-day. ${esc(CO.src)}</p>`;
  let lastFacts = null;
  const key = fv => {
    lastFacts = fv;
    const pos = s.hi && s.lo ? Math.max(0, Math.min(100, (s.price - s.lo) / ((s.hi - s.lo) || 1) * 100)) : null, bv = (fv && fv.book_value) || c.bv;
    const M = [['Market cap', s.mcap ? crs(s.mcap) : null], ['Current price', '₹' + fmt(s.price)], ['52-week high / low', s.hi ? `₹${fmt(s.hi)} / ${fmt(s.lo)}` : null], ['P/E', s.pe != null ? xx(s.pe) : null],
      ['P/B', s.pb != null ? xx(s.pb) : bv ? xx(s.price / bv) : null], ['Book value', bv ? '₹' + fmt(bv, 0) : null], ['Dividend yield', s.dy != null ? fmt(s.dy, 2) + '%' : null], ['Face value', fv && fv.face_value != null ? '₹' + fmt(fv.face_value, 2) : c.fv != null ? '₹' + fmt(c.fv, 2) : null],
      ['ROE', c.roe != null ? fmt(c.roe, 1) + '%' : null], ['ROCE', c.roce != null ? fmt(c.roce, 1) + '%' : null], ['Debt / equity', c.de != null ? xx(c.de, 2) : null], ['Operating margin', c.opm != null ? fmt(c.opm, 1) + '%' : null],
      ['Sales growth, 3Y', c.g3 != null ? sgn(c.g3, 1, '%/yr') : null], ['Profit growth, 3Y', c.p3 != null ? sgn(c.p3, 1, '%/yr') : null], ['EPS (FY ' + (c.fy || '').slice(0, 4) + ')', c.eps != null ? '₹' + fmt(c.eps, 2) : null],
      ['Next results', CAL.by && CAL.by[s.sym] ? `${dayLong(CAL.by[s.sym].day)} <small class="muted">(board meeting announced on NSE)</small>` : null], ['Turnover, 20-day median', s.to != null ? crs(s.to) : null], ['Delivery', s.del != null ? fmt(s.del, 1) + '%' : null]].filter(m => m[1] != null);
    $('#coKey').innerHTML = M.map(([k, v]) => `<div><dt>${k}</dt><dd class="num">${v}</dd></div>`).join('');
    $('#co52').innerHTML = pos != null ? `<div class="r52"><div class="ends"><span>52-week low ₹${fmt(s.lo)}</span><span>52-week high ₹${fmt(s.hi)}</span></div><div class="bar"><i style="left:${pos}%"></i></div><div>${s.off52 != null && s.off52 > -0.05 ? 'At its 52-week high.' : `${fmt(Math.abs(s.off52 ?? 0), 1)}% below its 52-week high.`}</div></div>` : '';
  };
  key(null);
  loadCal().then(() => { if ($('#coKey')) key(lastFacts); });
  bindMore(app);
  let days = 250, ser = null;
  const draw = () => { if (ser) lineChart($('#coChart'), ser, days, {label: s.name + ' price', pre: '₹'}); };
  app.querySelectorAll('[data-cd]').forEach(b => b.onclick = () => { days = +b.dataset.cd; app.querySelectorAll('[data-cd]').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); });
  const pts = REAL.series && REAL.series[s.sym];
  (pts ? Promise.resolve({points: pts}) : getJSON('/v1/px/' + encodeURIComponent(s.sym) + '.json')).then(j => {
    if (!$('#coChart')) return;
    if (!j || !j.points) { $('#coChart').innerHTML = '<p class="muted">No price history held for this stock yet.</p>'; return; }
    ser = alignSeries(j.points.map(p => p[0]), j.points.map(p => p[1])); draw(); $('#coRet').innerHTML = returnsStrip(ser) + companyNewsLine(s.sym);
  });
  getJSON('/v1/fin/' + encodeURIComponent(s.sym) + '.json').then(j => {
    const more = $('#coMore'); if (!more) return;
    j = j || {};
    if (j.facts) key(j.facts);
    if (j.indices && j.indices.length) $('#coTags').insertAdjacentHTML('beforeend', j.indices.filter(x => /^Nifty/.test(x)).slice(0, 4).map(x => `<span class="tag">${esc(x)}</span>`).join(''));
    if (!j['profit-loss'] && j.years && j.years.length) {
      const Y = j.years; j['profit-loss'] = {periods: Y.map(y => y[0]), rows: [['Sales', Y.map(y => y[1])], ['Operating Profit', Y.map(y => y[2])], ['Net Profit', Y.map(y => y[3])], ['EPS (₹)', Y.map(y => y[4])]].filter(r => r[1].some(v => v != null))};
      j['cash-flow'] = {periods: Y.map(y => y[0]), rows: [['Cash from Operating Activity', Y.map(y => y[5])]]};
    }
    const S = [['quarters', 'Quarterly', 'quarters', 'q'], ['profit-loss', 'Profit & loss', 'years', 'pl'], ['balance-sheet', 'Balance sheet', 'periods', 'bs'], ['cash-flow', 'Cash flow', 'years', 'cf'], ['ratios', 'Ratios', 'years', 'rt']];
    /* one Financials card: the last 6 periods, a tab per statement (owner, 2026-11-22) */
    const sh = j.shareholding;
    const FT = [...S.filter(([k]) => j[k] && j[k].rows.length).map(([k, t]) => [k, t]), ...(sh && sh.rows.length ? [['shareholding', 'Shareholding']] : [])];
    let html = FT.length ? `<section class="card c12 sec" id="s-fin" data-t="Financials" data-upd="px"><div class="card-h"><h2>Financials</h2><span class="muted fin-note" id="finNote"></span></div>
      <div class="fin-tabs">${segBtns('ft', FT, FT[0][0])}</div><div id="finChart"></div><div id="shBars"></div><div class="fin-box" id="finTable"></div></section>` : '';
    if (j.delivery && j.delivery.length > 1) html += `<section class="card c12 sec" id="s-dl" data-t="Delivery" data-upd="px"><div class="card-h"><h2>${term('Delivery', 'Share of traded shares taken into demat accounts rather than squared off the same day.')} and volume</h2><span class="muted" style="font-size:12px">last ${j.delivery.length} sessions</span></div><div class="two"><div><h3 class="h3">Delivery %</h3><div id="c-dl"></div></div><div><h3 class="h3">Shares traded</h3><div id="c-vol"></div></div></div></section>`;
    more.innerHTML = html;
    const showFin = k => {
      const sec = k === 'shareholding' ? sh : j[k], P = sec.periods.slice(-6), cut = sec.periods.length - P.length;
      const last = P[P.length - 1];
      $('#finNote').textContent = (k === 'quarters' ? 'Quarters to ' : k === 'balance-sheet' || k === 'shareholding' ? 'As of ' : 'Years to ') + PLABL(last) + (k === 'ratios' || k === 'shareholding' ? '' : ' · ₹ crore') + ((k === 'ratios' || k === 'shareholding') || ($('#finTable').clientWidth || 700) >= 560 ? '' : ' (k thousand, L lakh)');
      finTable($('#finTable'), {periods: P, rows: sec.rows.map(([l, v]) => [l, v.slice(cut)])}, {unit: k === 'shareholding' ? '%' : '', fit: 6});
      const sales = rowOf(sec, 'Sales') || rowOf(sec, 'Revenue'), np = rowOf(sec, 'Net Profit'), box = $('#finChart');
      box.innerHTML = ''; box.className = ''; $('#shBars').innerHTML = '';
      if ((k === 'quarters' || k === 'profit-loss') && np) {
        box.insertAdjacentHTML('beforeend', '');
        barChart(box, P.map((p, i) => ({label: PLAB(p), a: sales ? sales[cut + i] : null, b: np[cut + i]})), {group: true, colors: ['#2B5CA6', '#2E8B6E'], names: ['Sales', 'Net profit'], suf: ' cr', h: 190, label: 'Sales and net profit'});
      }
      if (k === 'shareholding') {
        const g = lab => (rowOf(sh, lab) || []).slice(cut), K = [['Promoters', 'k-pro'], ['FIIs', 'k-fii'], ['DIIs', 'k-dii'], ['Government', 'k-gov'], ['Public', 'k-pub']].filter(([l]) => g(l).some(v => v != null));
        $('#shBars').innerHTML = `<div class="sh-bars">${P.map((p, i) => `<div class="sh-row"><span class="muted">${PLAB(p)}</span><div class="sh-stack" data-tip="${esc(K.map(([l]) => `${l} <b>${fmt(g(l)[i], 2)}%</b>`).join('<br>'))}">${K.map(([l, cl]) => `<i class="${cl}" style="width:${g(l)[i] || 0}%"></i>`).join('')}</div></div>`).join('')}</div>`
          + `<div class="keys" style="margin:8px 0 12px">${K.map(([l, cl]) => `<span><i class="${cl}"></i>${l}</span>`).join('')}</div>`;
      }
      app.querySelectorAll('[data-ft]').forEach(b => b.setAttribute('aria-pressed', b.dataset.ft === k));
    };
    if (FT.length) { app.querySelectorAll('[data-ft]').forEach(b => b.onclick = () => showFin(b.dataset.ft)); showFin(FT[0][0]); }
    if (j.delivery && $('#c-dl')) {
      const D = j.delivery;
      barChart($('#c-dl'), D.map(d => ({label: dlabel(Date.parse(d[0] + 'T00:00:00Z')), v: d[3], color: '#2B5CA6'})), {dp: 0, suf: '%', h: 180, tip: r => 'Delivery <b>' + fmt(r.v, 1) + '%</b>', label: 'Delivery percent'});
      barChart($('#c-vol'), D.map(d => ({label: dlabel(Date.parse(d[0] + 'T00:00:00Z')), a: d[2] / 1e5, b: (d[1] - d[2]) / 1e5})), {group: true, colors: ['#2E8B6E', '#B9C6DD'], names: ['Delivered', 'Squared off'], dp: 1, suf: 'L', h: 180, label: 'Shares traded, lakh'});
    }
    /* section tabs, from what is actually on the page */
    const secs = [...app.querySelectorAll('#coGrid .sec')].filter(x => x.offsetParent !== null);
    const tabs = $('#coTabs'); tabs.innerHTML = secs.map((x, i) => `<button data-go="${x.id}" class="${i ? '' : 'on'}">${x.dataset.t}</button>`).join('');
    tabs.querySelectorAll('[data-go]').forEach(b => b.onclick = () => $('#' + b.dataset.go).scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'}));
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) tabs.querySelectorAll('[data-go]').forEach(t => t.classList.toggle('on', t.dataset.go === e.target.id)); }), {rootMargin: '-140px 0px -60% 0px'});
    secs.forEach(x => io.observe(x));
    stackLabels(app);
  });
  const goSec = () => { resetScr(); if (s.sector) scr.sectors.add(s.sector); };
  if ($('#crumbSec')) $('#crumbSec').onclick = goSec;
  stackLabels(app);
}
/* phones: tables marked .stack show each row as label/value pairs */
function stackLabels(root) { root.querySelectorAll('.tbl-wrap table:not(.chain):not(.fin):not(.legs):not(.legs2):not(.scr-tbl)').forEach(t => t.classList.add('stack')); root.querySelectorAll('table.stack').forEach(t => { const H = [...t.querySelectorAll('thead th')].map(th => th.textContent.trim()); t.querySelectorAll('tbody tr').forEach(tr => [...tr.children].forEach((td, i) => { if (H[i]) td.dataset.l = H[i]; })); }); }

/* ---------- company ---------- */
function financials(s) {
  const r = rng(hash(s.slug + 'f')), profitA = s.mcap / s.pe, npm = s.sector.includes('Bank') ? .2 : s.opm * .55 / 100;
  const salesA = profitA / npm, shares = s.mcap / s.price, g = 1 + s.g3y / 100;
  const qs = ['Dec 2024', 'Mar 2025', 'Jun 2025', 'Sep 2025', 'Dec 2025', 'Mar 2026', 'Jun 2026', 'Sep 2026'];
  const Q = qs.map((l, i) => { const k = 7 - i, sales = salesA / 4 * Math.pow(g, -k / 4) * (1 + .05 * gauss(r)), opm = s.opm * (1 + .08 * gauss(r)) / 100, op = sales * opm, np = sales * npm * (1 + .1 * gauss(r)); return {l, sales, exp: sales - op, op, opm: opm * 100, np, eps: np / shares}; });
  const Y = ['Mar 2022', 'Mar 2023', 'Mar 2024', 'Mar 2025', 'Mar 2026'].map((l, i) => { const k = 4 - i + .5, sales = salesA * Math.pow(g, -k) * (1 + .03 * gauss(r)), opm = s.opm * (1 + .06 * gauss(r)) / 100, np = sales * npm * (1 + .08 * gauss(r)); return {l, sales, op: sales * opm, opm: opm * 100, np, eps: np / shares, div: s.dy / 100 * s.price * (.8 + .1 * i)}; });
  let pro = s.sector.includes('PSU') || ['ongc', 'ntpc', 'powergrid', 'coalindia', 'nhpc', 'hindcopper'].includes(s.slug) ? 55 + 20 * r() : s.sector === 'Private Bank' ? (r() < .5 ? 0 : 15 + 15 * r()) : 30 + 40 * r();
  let fii = 10 + 20 * r(), dii = 8 + 18 * r();
  const SH = ['Dec 2025', 'Mar 2026', 'Jun 2026', 'Sep 2026'].map(l => { fii += gauss(r) * .8; dii += .3 + gauss(r) * .5; const pub = 100 - pro - fii - dii; return {l, pro, fii, dii, pub}; });
  return {Q, Y, SH};
}
function viewCompany(slug) {
  if (REAL && SCR_ALL) return viewCompanyReal(BY[slug] ? BY[slug].sym : decodeURIComponent(slug));
  const s = BY[slug]; if (!s) { app.innerHTML = `<div class="card"><h2>We couldn't find that company</h2><p class="muted">Search for it above, or <a href="#stocks">browse all stocks</a>.</p></div>`; return; }
  const fin = financials(s), peers = STOCKS.filter(x => x.sector === s.sector).sort((a, b) => b.mcap - a.mcap);
  const pos = Math.max(0, Math.min(100, (s.price - s.lo) / ((s.hi - s.lo) || 1) * 100));
  const qrow = (lab, k, dp = 0, suf = '') => `<tr><td>${lab}</td>${fin.Q.map(q => `<td>${fmt(q[k], dp)}${suf}</td>`).join('')}</tr>`;
  const yrow = (lab, k, dp = 0, suf = '') => `<tr><td>${lab}</td>${fin.Y.map(q => `<td>${fmt(q[k], dp)}${suf}</td>`).join('')}</tr>`;
  const cagr = (a, b, n) => (Math.pow(b / a, 1 / n) - 1) * 100;
  const sh = fin.SH[fin.SH.length - 1];
  const del = Array.from({length: 10}, (_, i) => Math.max(15, Math.min(85, s.del + gauss(rng(hash(s.slug + i))) * 6)));
  app.innerHTML = `
  <nav class="crumbs" aria-label="Breadcrumb"><a href="#stocks">All stocks</a> / <a href="#stocks" id="crumbSec">${esc(s.sector)}</a> / ${esc(s.name)}</nav>
  <header class="co-head">
    <div><h1>${esc(s.name)}</h1><div class="co-tags"><span class="tag">NSE: ${esc(s.sym)}</span><span class="tag">${esc(s.sector)}</span><span class="tag">${capOf(s)} cap</span>${s.n50 ? '<span class="tag">Nifty 50</span>' : ''}</div></div>
    <div class="co-price" id="coPrice" data-slug="${s.slug}">${coPriceHTML(s)}</div>
  </header>
  <div class="tabs" role="tablist" aria-label="Sections">${[['ov', 'Overview'], ['ch', 'Chart'], ['pe', 'Peers'], ['qr', 'Quarterly results'], ['pl', 'Profit & loss'], ['sh', 'Shareholding'], ['dl', 'Delivery']].map(([k, l], i) => `<button data-go="${k}" class="${i ? '' : 'on'}">${l}</button>`).join('')}</div>
  <div class="grid">
    <section class="card c12 sec" id="s-ov"><div class="card-h"><h2>Key numbers</h2><span class="sub">Ratios on trailing 12 months</span></div>
      <dl class="metrics">${[['Market cap', '₹' + fmt(s.mcap, 0) + ' cr'], ['Price / earnings (P/E)', fmt(s.pe, 1)], ['Price / book (P/B)', fmt(s.pb, 1)], ['Dividend yield', fmt(s.dy, 2) + '%'], ['Return on equity (ROE)', fmt(s.roe, 1) + '%'], ['Return on capital (ROCE)', na(s.roce, 1, '%')], ['Debt / equity', na(s.de, 2)], ['Sales growth, 3 years', fmt(s.g3y, 1) + '%/yr'], ['1-year return', `<span class="${tone(s.r1y)}">${sgn(s.r1y, 1, '%')}</span>`], ['Face value', '₹' + s.fv]].map(([k, v]) => `<div><dt>${k}</dt><dd class="num">${v}</dd></div>`).join('')}</dl>
      <div class="r52"><div class="ends"><span>52-week low ₹${fmt(s.lo)}</span><span>52-week high ₹${fmt(s.hi)}</span></div><div class="bar"><i style="left:${pos}%"></i></div><div>Today's close is ${fmt(Math.abs(s.off52), 1)}% below its 52-week high.</div></div>
      <p class="about">${esc(s.name)} is listed on NSE in the ${esc(s.sector)} sector.</p>
    </section>
    <section class="card c12 sec" id="s-ch"><div class="card-h"><div><h2>Price chart</h2><div class="sub">Daily close. Hover or tap the chart to read a date.</div></div>
      <div class="seg" role="group" aria-label="Period">${[['1M', 21], ['6M', 125], ['1Y', 250], ['5Y', 1250]].map(([l, d]) => `<button data-cd="${d}" aria-pressed="${d === 250}">${l}</button>`).join('')}</div></div>
      <div id="coChart"></div></section>
    <section class="card c12 sec" id="s-pe"><div class="card-h"><div><h2>Peer comparison</h2><div class="sub">${esc(s.sector)} companies by market cap</div></div><a class="chip" href="#stocks" id="allPeers">See all in screener</a></div>
      <div class="tbl-wrap"><table><thead><tr><th>Company</th><th>Price</th><th>Market cap (₹ cr)</th><th>P/E</th><th>ROE %</th><th>Div yield %</th><th>1Y return %</th></tr></thead><tbody>
      ${peers.slice(0, 8).map(p => `<tr${p === s ? ' style="background:var(--marker)"' : ''}><td><a href="#stock-${p.slug}" style="font-weight:600;color:var(--ink)">${esc(p.name)}</a></td><td>${fmt(p.price)}</td><td>${fmt(p.mcap, 0)}</td><td>${fmt(p.pe, 1)}</td><td>${fmt(p.roe, 1)}</td><td>${fmt(p.dy, 2)}</td><td class="${tone(p.r1y)}">${sgn(p.r1y, 1)}</td></tr>`).join('')}</tbody></table></div></section>
    <section class="card c12 sec" id="s-qr"><div class="card-h"><div><h2>Quarterly results</h2><div class="sub">Consolidated, ₹ crore. Oldest to newest.</div></div></div>
      <div class="tbl-wrap"><table><thead><tr><th></th>${fin.Q.map(q => `<th>${q.l}</th>`).join('')}</tr></thead><tbody>
      ${qrow('Sales', 'sales')}${qrow('Expenses', 'exp')}${qrow('Operating profit', 'op')}${qrow('Operating margin', 'opm', 1, '%')}${qrow('Net profit', 'np')}${qrow('EPS (₹)', 'eps', 2)}</tbody></table></div></section>
    <section class="card c7 sec" id="s-pl"><div class="card-h"><div><h2>Profit & loss</h2><div class="sub">Yearly, ₹ crore</div></div></div>
      <div class="tbl-wrap"><table><thead><tr><th></th>${fin.Y.map(q => `<th>${q.l}</th>`).join('')}</tr></thead><tbody>
      ${yrow('Sales', 'sales')}${yrow('Operating profit', 'op')}${yrow('Operating margin', 'opm', 1, '%')}${yrow('Net profit', 'np')}${yrow('EPS (₹)', 'eps', 2)}${yrow('Dividend per share (₹)', 'div', 2)}</tbody></table></div>
      <dl class="kpi" style="margin-top:14px"><div><dt>Sales growth, 4 years</dt><dd class="num">${fmt(cagr(fin.Y[0].sales, fin.Y[4].sales, 4), 1)}%/yr</dd></div><div><dt>Profit growth, 4 years</dt><dd class="num">${fmt(cagr(fin.Y[0].np, fin.Y[4].np, 4), 1)}%/yr</dd></div></dl></section>
    <section class="card c5 sec" id="s-sh"><div class="card-h"><div><h2>Shareholding</h2><div class="sub">Who owns the company, % of shares</div></div></div>
      <div class="sh-bars">${fin.SH.map(q => `<div class="sh-row"><span class="muted">${q.l}</span><div class="sh-stack" role="img" aria-label="${q.l}: promoters ${q.pro.toFixed(1)}%, FII ${q.fii.toFixed(1)}%, DII ${q.dii.toFixed(1)}%, public ${q.pub.toFixed(1)}%"><i class="k-pro" style="width:${q.pro}%"></i><i class="k-fii" style="width:${q.fii}%"></i><i class="k-dii" style="width:${q.dii}%"></i><i class="k-pub" style="width:${q.pub}%"></i></div></div>`).join('')}</div>
      <ul class="stats">${[['k-pro', 'Promoters', sh.pro], ['k-fii', 'Foreign institutions (FII)', sh.fii], ['k-dii', 'Domestic institutions (DII)', sh.dii], ['k-pub', 'Public', sh.pub]].map(([c, l, v]) => `<li><span><i class="${c}" style="display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:8px"></i>${l}</span><b class="num">${fmt(v, 1)}%</b></li>`).join('')}</ul></section>
    <section class="card c12 sec" id="s-dl"><div class="card-h"><div><h2>${term('Delivery', 'Share of traded shares taken into demat accounts rather than squared off the same day. Higher delivery suggests longer-term buying.')} over 10 sessions</h2><div class="sub">% of traded volume</div></div></div>
      <div style="display:flex;align-items:flex-end;gap:8px;height:120px">${del.map((v, i) => `<div style="flex:1;display:grid;gap:4px;justify-items:center;font-size:11.5px" class="num"><span class="muted">${fmt(v, 0)}</span><div style="width:100%;max-width:44px;height:${v * 0.9}px;background:${i === 9 ? 'var(--accent)' : 'var(--accent-soft)'};border-radius:4px 4px 0 0"></div><span class="muted">${MKT.flows[i][0]}</span></div>`).join('')}</div></section>
  </div>
  <p class="facts">Facts only. InsideMarket shows no ratings, target prices or buy/sell calls for any company. Figures on this page are sample data for the mockup.</p>`;
  let days = 250; const draw = () => lineChart($('#coChart'), s.p, days, {label: s.name + ' price', pre: '₹'});
  draw();
  app.querySelectorAll('[data-cd]').forEach(b => b.onclick = () => { days = +b.dataset.cd; app.querySelectorAll('[data-cd]').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); });
  const tabs = [...app.querySelectorAll('[data-go]')];
  tabs.forEach(b => b.onclick = () => $('#s-' + b.dataset.go).scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'}));
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) tabs.forEach(t => t.classList.toggle('on', 's-' + t.dataset.go === e.target.id)); }), {rootMargin: '-140px 0px -60% 0px'});
  app.querySelectorAll('.sec').forEach(x => io.observe(x));
  const goSec = () => { resetScr(); scr.sectors.add(s.sector); };
  $('#crumbSec').onclick = goSec; $('#allPeers').onclick = goSec;
}

/* ---------- analytics on the sample data ---------- */
const SECLVL = {'PSU Bank': 7480, 'Metal': 10210, 'Realty': 1012, 'Financial Services': 27340, 'Auto': 27150, 'Private Bank': 28960, 'Energy': 36410, 'Infrastructure': 9620, 'FMCG': 56120, 'Pharma': 23050, 'IT': 37880, 'Media': 1612};
const SHORT = {'Financial Services': 'Fin. services', 'Infrastructure': 'Infra', 'Private Bank': 'Pvt bank', 'PSU Bank': 'PSU bank'};
const COLORS = ['#2B5CA6', '#C0612B', '#2E8B6E', '#8A4FB0', '#B0892B'];
const ret = (p, d) => (p[N - 1] / p[N - 1 - d] - 1) * 100;
function sma(p, n) { const o = new Float64Array(p.length).fill(NaN); let s = 0, k = 0; for (let i = 0; i < p.length; i++) { if (!Number.isFinite(p[i])) { s = 0; k = 0; continue; } s += p[i]; k++; if (k > n) { s -= p[i - n]; k = n; } if (k === n) o[i] = s / n; } return o; }
const SEC = Object.keys(PROF).map(name => {
  const v = MKT.sectors[name], p = path(hash('sec' + name), SECLVL[name], v[0], v[3], PROF[name][5] * .7);
  const s = {name, p, r: {d1: ret(p, 1), w1: ret(p, 5), m1: ret(p, 21), m3: ret(p, 63), m6: ret(p, 125), y1: ret(p, 250)}};
  MKT.sectors[name] = [s.r.d1, s.r.w1, s.r.m1, s.r.y1];
  return s;
});
if (REAL && REAL.indices && REAL.indices.closes) realSectors();
function realSectors() {
  /* every NSE sector index the build holds, in place of the sample sectors */
  const ix = REAL.indices, skip = new Set(['India VIX', 'Nifty 10 yr Benchmark G-Sec', 'Nifty 50', 'Nifty 500', 'Nifty Midcap 150', 'Nifty Smallcap 250']);
  const list = Object.keys(ix.closes).filter(n => !skip.has(n)).map(src => {
    const name = src.replace(/^Nifty /, '').replace(/ Index$/, ''), p = alignSeries(ix.days, ix.closes[src]);
    return {name, src, real: true, p, r: {d1: ret(p, 1), w1: ret(p, 5), m1: ret(p, 21), m3: ret(p, 63), m6: ret(p, 125), y1: ret(p, 250)}, a50: NaN, pe: NaN, pe5: NaN, n: 0};
  }).filter(x => Number.isFinite(x.p[N - 1]));
  if (!list.length) return;
  SEC.length = 0; SEC.push(...list);
  Object.keys(MKT.sectors).forEach(k => { delete MKT.sectors[k]; });
  SEC.forEach(x => { MKT.sectors[x.name] = [x.r.d1, x.r.w1, x.r.m1, x.r.y1]; });
  SRC.sec = true;
}
let AN = null;
function analytics() {
  if (AN) return AN;
  const W = 250, i0 = N - W;
  STOCKS.forEach(s => { s.ma200 = sma(s.p, 200); s.ma50 = sma(s.p, 50); });
  const a200 = [], adl = [], hi = [], lo = []; let cum = 0;
  for (let i = i0 - 1; i < N; i++) {
    let up = 0, dn = 0, ab = 0, h = 0, l = 0;
    for (const s of STOCKS) {
      const p = s.p;
      if (p[i] > p[i - 1]) up++; else if (p[i] < p[i - 1]) dn++;
      if (p[i] > s.ma200[i]) ab++;
      let mx = -Infinity, mn = Infinity; for (let j = i - 251; j < i; j++) { if (p[j] > mx) mx = p[j]; if (p[j] < mn) mn = p[j]; }
      if (p[i] >= mx) h++; if (p[i] <= mn) l++;
    }
    cum += up - dn; a200.push(ab / STOCKS.length * 100); adl.push(cum); hi.push(h); lo.push(l);
  }
  const pad = arr => { const o = new Float64Array(N).fill(NaN); arr.slice(1).forEach((v, k) => { o[i0 + k] = v; }); return o; };
  const nif = IDX.nifty.p;
  SEC.forEach(sc => {
    if (!sc.real) {
      const st = STOCKS.filter(x => x.sector === sc.name); sc.n = st.length;
      sc.a50 = st.filter(x => x.p[N - 1] > x.ma50[N - 1]).length / st.length * 100;
      const pes = st.map(x => x.pe).sort((a, b) => a - b); sc.pe = pes[Math.floor(pes.length / 2)];
      sc.pe5 = sc.pe * (0.82 + 0.36 * rng(hash('pe5' + sc.name))());
    }
    const rs = Array.from({length: N}, (_, i) => sc.p[i] / nif[i]), m = sma(rs, 50), ratio = rs.map((x, i) => 100 * x / m[i]);
    sc.rrg = [20, 15, 10, 5, 0].map(b => { const i = N - 1 - b; return [ratio[i], 100 * ratio[i] / ratio[i - 10]]; });
  });
  AN = {a200: pad(a200), adl: pad(adl), hi: hi.slice(-30), lo: lo.slice(-30), ma50: sma(nif, 50), ma200: sma(nif, 200)};
  const rb = REAL && REAL.context && REAL.context.breadth;
  if (rb && rb.series && rb.series.days) {
    const sd = rb.series.days;
    AN.a200 = alignSeries(sd, rb.series.above_200); AN.real = true;
    const H = rb.series.new_highs.slice(-30), Lw = rb.series.new_lows.slice(-30);
    AN.hi = H.map(v => v ?? 0); AN.lo = Lw.map(v => v ?? 0); AN.hlDays = sd.slice(-30);
  }
  const ad = REAL && REAL.context && REAL.context.adline;
  if (ad && ad.days) { let c = 0; AN.adl = alignSeries(ad.days, ad.net.map(v => (c += v))); }
  return AN;
}

/* ---------- generic charts sized to their box ---------- */
function frame(box) { const W = Math.max(300, Math.round(box.clientWidth || 640)); return {W, small: W < 500}; }
function multiChart(box, list, days, opts = {}) {
  box._margs = [list, days, opts];
  const all = DATES.slice(N - days);
  const ser0 = list.map(s => Object.assign({}, s, {v: Array.from(s.vals.slice(s.vals.length - days))}));
  const gid = box._gid || (box._gid = 'cg' + (++GID));
  chartView(box, days, 0, (opts.label || '') + '|' + days + '|' + list.map(s => s.name).join(','), (a, b) => {
    box.className = 'chart-box';
    const {W, small} = frame(box), H = opts.h || (small ? 210 : 260), L = 8, R = 56, T = 10, B = 26, pw = W - L - R, ph = H - T - B;
    const ds = all.slice(a, b), n = ds.length;
    const ser = ser0.map(s => { let v = s.v.slice(a, b); if (opts.rebase) { const r = v.find(x => Number.isFinite(x)); v = v.map(x => x / r * 100); } return Object.assign({}, s, {v}); });
    let lo = Infinity, hi = -Infinity; ser.forEach(s => s.v.forEach(x => { if (Number.isFinite(x)) { lo = Math.min(lo, x); hi = Math.max(hi, x); } }));
    if (opts.ref != null) { lo = Math.min(lo, opts.ref); hi = Math.max(hi, opts.ref); }
    if (!Number.isFinite(lo)) { box.innerHTML = '<p class="muted">Not enough history held yet.</p>'; box._geo = null; return; }
    const pad = (hi - lo) * .06 || 1; lo -= pad; hi += pad;
    const X = i => L + i * pw / Math.max(1, n - 1), Y = v => T + (hi - v) / (hi - lo) * ph;
    const dp = opts.dp != null ? opts.dp : hi >= 100 ? 0 : 1, ticks = niceTicks(lo, hi, 4), long = (ds[n - 1] - ds[0]) > 300 * 864e5;
    const xt = (small ? [0, .5, 1] : [0, .25, .5, .75, 1]).map(f => Math.round(f * (n - 1)));
    const legend = list.length > 1 ? `<div class="legend">${ser.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
    const one = ser.length === 1 && !opts.ref ? ser[0] : null, d1 = one ? lineD(one.v, X, Y) : '';
    const fi = one ? one.v.findIndex(Number.isFinite) : 0, la = one ? one.v.length - 1 - [...one.v].reverse().findIndex(Number.isFinite) : 0;
    box.innerHTML = legend + `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || 'Chart')}">
      ${one ? `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${one.color}" stop-opacity=".22"/><stop offset="1" stop-color="${one.color}" stop-opacity="0"/></linearGradient></defs>` : ''}
      ${ticks.map(v => `<line class="gl" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="tk" x="${W - R + 8}" y="${(Y(v) + 4).toFixed(1)}">${fmt(v, dp)}${opts.suf || ''}</text>`).join('')}
      ${opts.ref != null ? `<line class="gl0" stroke-dasharray="4 4" x1="${L}" x2="${W - R}" y1="${Y(opts.ref)}" y2="${Y(opts.ref)}"/>` : ''}
      ${xt.map((i, j) => `<text class="tk" x="${X(i).toFixed(1)}" y="${H - 6}" text-anchor="${j === 0 ? 'start' : j === xt.length - 1 ? 'end' : 'middle'}">${dlabel(ds[i], long)}</text>`).join('')}
      ${one && d1 ? `<path d="${d1} L${X(la).toFixed(1)},${T + ph} L${X(fi).toFixed(1)},${T + ph} Z" fill="url(#${gid})"/>` : ''}
      ${ser.map(s => `<path d="${lineD(s.v, X, Y)}" fill="none" stroke="${s.color}" stroke-width="${s.w || 1.8}" ${s.dash ? 'stroke-dasharray="5 4"' : ''} stroke-linejoin="round" stroke-linecap="round"/>`).join('')}
      ${hovHTML(L, T, pw, ph, R, ser.length)}</svg><div class="tip"></div>${ZC}`;
    const svg = box.querySelector('svg'), tip = box.querySelector('.tip');
    box._geo = {W, H, L, pw};
    box._hov = (x, y) => {
      const i = Math.max(0, Math.min(n - 1, Math.round((x - L) / pw * (n - 1)))), cx = X(i), yy = Math.max(T, Math.min(T + ph, y));
      setHov(svg, cx, yy, fmt(hi - (yy - T) / ph * (hi - lo), dp) + (opts.suf || ''), dlabel(ds[i], true), ser.map(s => Number.isFinite(s.v[i]) ? [cx, Y(s.v[i]), s.color] : null));
      tip.innerHTML = `${dlabel(ds[i], true)}` + ser.map(s => !Number.isFinite(s.v[i]) ? '' : `<br><i style="background:${s.color}"></i>${esc(s.name)} <b>${fmt(s.v[i], opts.tdp != null ? opts.tdp : dp + 1)}${opts.suf || ''}</b>`).join('');
      tip.style.top = (legend ? 30 : 0) + 'px'; placeTip(tip, cx, W);
    };
    box._out = () => { svg.querySelector('.hov').setAttribute('visibility', 'hidden'); tip.style.opacity = 0; };
  });
}
/* vertical bars; rows: [{label, v, color}] or grouped: [{label, a, b}] */
function barChart(box, rows, opts = {}) {
  box._bargs = [rows, opts]; box.className = 'chart-box';
  const {W, small} = frame(box), H = opts.h || (small ? 200 : 230), L = 8, R = 52, T = 10, B = 26, pw = W - L - R, ph = H - T - B;
  const vals = rows.flatMap(r => opts.group ? [r.a, r.b] : [r.v]).filter(Number.isFinite);
  if (!vals.length) { box.innerHTML = '<p class="muted">Not enough history held yet.</p>'; return; }
  let lo = opts.floor != null ? opts.floor : Math.min(0, ...vals), hi = Math.max(0, ...vals); if (hi === lo) hi = lo + 1; const pad = (hi - lo) * .06; hi += pad; if (lo < 0 && opts.floor == null) lo -= pad; const base = opts.floor != null ? lo : 0;
  const Y = v => T + (hi - v) / (hi - lo) * ph, gw = pw / rows.length, ticks = niceTicks(lo, hi, 4);
  const every = Math.ceil(rows.length / (small ? 6 : 12));
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || 'Bar chart')}">`;
  ticks.filter(v => v >= lo).forEach(v => { s += `<line class="${v ? 'gl' : 'gl0'}" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="tk" x="${W - R + 8}" y="${(Y(v) + 4).toFixed(1)}">${fmt(v, opts.dp || 0)}${opts.suf || ''}</text>`; });
  if (opts.marker != null) { const mi = rows.findIndex(r => r.label === opts.marker); if (mi >= 0) { const mx = L + mi * gw + gw / 2; s += `<line x1="${mx}" x2="${mx}" y1="${T}" y2="${T + ph}" stroke="var(--ink)" stroke-dasharray="3 3"/><text class="tk" x="${mx + 4}" y="${T + 10}" style="fill:var(--ink);font-weight:600">${esc(opts.markerLabel || '')}</text>`; } }
  rows.forEach((r, i) => {
    const gx = L + i * gw;
    const bars = opts.group ? [[r.a, opts.colors[0], gx + gw * .14], [r.b, opts.colors[1], gx + gw * .5]] : [[r.v, r.color || (r.v >= 0 ? 'var(--up)' : 'var(--down)'), gx + gw * .2]];
    const bw = opts.group ? gw * .36 : gw * .6;
    bars.forEach(([v, c, x]) => { if (!Number.isFinite(v)) return; const a = Math.min(Y(base), Y(v)), h = Math.max(Math.abs(Y(v) - Y(base)), 1); s += `<rect x="${x.toFixed(1)}" y="${a.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${c}"></rect>`; });
    if (i % every === 0 || (i === rows.length - 1 && i % every > every / 2)) s += `<text class="tk" x="${(gx + gw / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(r.label)}</text>`;
    const tv = v => `${fmt(v, opts.dp || 0)}${opts.suf || ''}`, nm = opts.names || ['', ''];
    s += `<rect class="col" x="${gx.toFixed(1)}" y="${T}" width="${gw.toFixed(1)}" height="${ph}" data-tip="${esc(`<b>${esc(r.label)}</b><br>` + (opts.tip ? opts.tip(r) : opts.group ? `<i style=background:${opts.colors[0]}></i>${nm[0]} ${tv(opts.absB ? r.a : r.a)}<br><i style=background:${opts.colors[1]}></i>${nm[1]} ${tv(opts.absB ? Math.abs(r.b) : r.b)}` : tv(r.v)))}"/>`;
  });
  box.innerHTML = s + '</svg>';
}
function rangeBar(label, v, lo, hi, mid, dp, suf = '') {
  const pos = x => Math.max(0, Math.min(100, (x - lo) / (hi - lo) * 100)), pct = Math.round(pos(v));
  return `<div class="rb"><div class="rb-h"><span>${label}</span><b class="num">${fmt(v, dp)}${suf}</b></div>
    <div class="rb-bar"><span class="rb-mid" style="left:${pos(mid)}%"></span><i style="left:${pos(v)}%"></i></div>
    <div class="rb-ends num"><span>10Y low ${fmt(lo, dp)}${suf}</span><span>median ${fmt(mid, dp)}${suf}</span><span>high ${fmt(hi, dp)}${suf}</span></div>
    <div class="rb-note">Higher than ${pct}% of the 10-year range</div></div>`;
}
const segBtns = (attr, items, cur) => `<div class="seg" role="group">${items.map(([v, l]) => `<button data-${attr}="${v}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join('')}</div>`;

/* ---------- market analysis ---------- */
const MONTHLY = [['Dec', -16200, 24100], ['Jan', -21400, 31800], ['Feb', -9800, 19400], ['Mar', 4200, 12100], ['Apr', 11800, 6900], ['May', 7400, 9800], ['Jun', -3100, 17600], ['Jul', -12600, 26300], ['Aug', -18900, 29400], ['Sep', -6400, 21200], ['Oct', 2900, 15800], ['Nov', -3076, 12938]];
const VAL = {pe: [22.4, 17.1, 28.6, 21.8], pb: [3.62, 2.55, 4.41, 3.35], dy: [1.24, 0.98, 1.71, 1.29]};
function viewMarket() {
  let EX = '';
  if (REAL && !VAL._r) { realValuation(); VAL._r = 1; }
  const A = analytics(), nif = IDX.nifty, last = nif.p[N - 1], m200 = A.ma200[N - 1], m50 = A.ma50[N - 1];
  const vix = Array.from(IDX.vix.p.slice(N - 250)).filter(Number.isFinite), vlo = Math.min(...vix), vhi = Math.max(...vix), vpct = (IDX.vix.v - vlo) / (vhi - vlo) * 100;
  const f10 = MKT.flows.reduce((a, r) => a + r[1], 0), a200 = A.a200[N - 1];
  const a200txt = Number.isFinite(a200) ? fmt(a200, 0) + '% above 200-day' : 'Needs 200 sessions';
  const reg = [
    Number.isFinite(m200) ? ['Trend', last > m200 ? 'Above 200-day avg' : 'Below 200-day avg', `Nifty is ${sgn((last / m200 - 1) * 100, 1, '%')} from its 200-day average and ${sgn((last / m50 - 1) * 100, 1, '%')} from its 50-day.`, last > m200 ? 'up' : 'down'] : ['Trend', 'Needs 200 sessions', 'The 200-day average appears once 200 sessions of Nifty closes are held.', 'flat'],
    ['Breadth', a200txt, `Share of stocks above their own 200-day average. Above 50% means most stocks are in longer uptrends.`, a200 >= 50 ? 'up' : 'down'],
    ['Volatility', 'VIX ' + fmt(IDX.vix.v, 2), `India VIX is in the ${vpct < 33 ? 'lower' : vpct < 66 ? 'middle' : 'upper'} third of its 1-year range (${fmt(vlo, 1)} to ${fmt(vhi, 1)}).`, 'flat'],
    ['Valuation', 'P/E ' + fmt(VAL.pe[0], 1), `Nifty P/E is ${VAL.pe[0] > VAL.pe[3] ? 'above' : 'below'} its 10-year median of ${fmt(VAL.pe[3], 1)}.`, 'flat'],
    ['FII flows', sgn(f10, 0) + ' cr', 'Net FII cash buying over the last 10 sessions.', tone(f10)]
  ];
  app.innerHTML = `
  <div class="page-h"><div><h1>Market analysis</h1><p>The whole market in one place: trend, breadth, volatility, valuation and money flows. Updated every evening.</p></div></div>
  <div class="learn-rel" id="learnRel"></div>
  ${(EX = marketExtras(), marketExtras.top ? `<div class="grid">${marketExtras.top}</div><div style="height:18px"></div>` : `<section class="regime">${reg.map(([k, v, d, t]) => `<div class="card rg"><span class="eyebrow">${k}</span><b class="${t === 'flat' ? '' : t}">${v}</b><p>${d}</p></div>`).join('')}</section>`)}
  <div class="mtabs" id="mTabs"></div>
  <div class="grid" id="mGrid">
    <section class="card c12"><div class="card-h"><div><h2>Nifty 50 and its moving averages</h2><div class="sub">Daily close with 50-day and 200-day averages</div></div>${segBtns('mt', [[125, '6M'], [250, '1Y'], [750, '3Y']], 250)}</div><div id="mTrend"></div></section>
    <section class="card c6"><div class="card-h"><div><h2>${term('Stocks above 200-day average', 'Share of stocks trading above their own 200-day moving average. Rising means the uptrend is spreading.')}</h2><div class="sub">% of stocks, last 12 months</div></div></div><div id="mA200"></div></section>
    <section class="card c6"><div class="card-h"><div><h2>${term('Advance-decline line', 'Running total of rising stocks minus falling stocks each day. If it rises with the index, the rally is broad.')}</h2><div class="sub">Cumulative, last 12 months</div></div></div><div id="mAdl"></div></section>
    <section class="card c6"><div class="card-h"><div><h2>New 52-week highs and lows</h2><div class="sub">Number of stocks, last 30 sessions</div></div><div class="keys"><span><i style="background:var(--up)"></i>Highs</span><span><i style="background:var(--down)"></i>Lows</span></div></div><div id="mHL"></div></section>
    <section class="card c6"><div class="card-h"><div><h2>${term('India VIX', 'Expected Nifty volatility over the next 30 days, from option prices. Often called the fear gauge.')}</h2><div class="sub">Last 12 months</div></div></div><div id="mVix"></div></section>
    <section class="card c6"><div class="card-h"><div><h2>Nifty 50 valuation</h2><div class="sub">${valSince()}</div></div></div>
      ${rangeBar('Price / earnings (P/E)', ...VAL.pe.slice(0, 3), VAL.pe[3], 1, '×')}${rangeBar('Price / book (P/B)', ...VAL.pb.slice(0, 3), VAL.pb[3], 2, '×')}${rangeBar('Dividend yield', ...VAL.dy.slice(0, 3), VAL.dy[3], 2, '%')}</section>
    <section class="card c6"><div class="card-h"><div><h2>FII and DII, month by month</h2><div class="sub">Net cash-market flows, ₹ crore, last 12 months</div></div><div class="keys"><span><i style="background:#2B5CA6"></i>FII</span><span><i style="background:#D7A64A"></i>DII</span></div></div><div id="mMon"></div></section>
    ${EX}
    ${newsWrap([officialCard(10), pulseNewsCard(), trendingCard()], headlinesCard(10))}${marketCalCard()}
  </div>
  <p class="facts">${REAL ? 'Index, breadth, VIX, valuation and flow numbers come from NSE end-of-day files.' : `Breadth charts in this mockup are worked out from the ${STOCKS.length} sample stocks. The live site uses every NSE stock. All numbers are sample data.`}</p>`;
  const trend = d => multiChart($('#mTrend'), [{name: 'Nifty 50', vals: nif.p, color: '#24272B'}, {name: '50-day average', vals: A.ma50, color: '#2B5CA6', w: 1.4}, {name: '200-day average', vals: A.ma200, color: '#C0612B', w: 1.4}], d, {label: 'Nifty 50 with moving averages'});
  trend(250);
  app.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => { app.querySelectorAll('[data-mt]').forEach(x => x.setAttribute('aria-pressed', x === b)); trend(+b.dataset.mt); });
  multiChart($('#mA200'), [{name: '% above 200-day', vals: A.a200, color: '#2B5CA6'}], 249, {ref: 50, suf: '%', dp: 0, tdp: 1, label: 'Percent of stocks above 200-day average'});
  multiChart($('#mAdl'), [{name: 'A/D line', vals: A.adl, color: '#2E8B6E'}], 249, {label: 'Advance-decline line', dp: 0, tdp: 0});
  barChart($('#mHL'), A.hi.map((h, i) => ({label: A.hlDays ? dlabel(Date.parse(A.hlDays[i] + 'T00:00:00Z')) : dlabel(DATES[N - A.hi.length + i]), a: h, b: -A.lo[i]})), {group: true, colors: ['var(--up)', 'var(--down)'], names: ['New highs', 'New lows'], absB: true, label: 'New highs and lows'});
  multiChart($('#mVix'), [{name: 'India VIX', vals: IDX.vix.p, color: '#8A4FB0'}], 250, {dp: 0, tdp: 2, label: 'India VIX'});
  drawMarketExtras();
  barChart($('#mMon'), (MONTHLY_REAL || MONTHLY).map(([m, f, d]) => ({label: m, a: f, b: d})), {group: true, colors: ['#2B5CA6', '#D7A64A'], names: ['FII', 'DII'], suf: ' cr', label: 'Monthly FII and DII flows'});
  drawNewsPulse();
  drawMarketCal();
  bindMore(app);
  marketTabs();
}
/* the Market page shows one group of cards at a time, under the pulse */
const MGROUPS = [['trend', 'Trend'], ['breadth', 'Breadth'], ['money', 'Money flows'], ['risk', 'Volatility & valuation'], ['results', 'Results'], ['news', 'News']];
function mGroupOf(sec) {
  const t = ((sec.querySelector('h2') || {}).textContent || '').toLowerCase();
  if (/results calendar/.test(t)) return 'results';
  if (/news|headlines/.test(t)) return 'news';
  if (/moving average|index returns/.test(t)) return 'trend';
  if (/200-day|advance-decline|52-week|participation/.test(t)) return 'breadth';
  if (/fii|who is long|delivery/.test(t)) return 'money';
  return 'risk';
}
function marketTabs() {
  const grid = $('#mGrid'), bar = $('#mTabs'); if (!grid || !bar) return;
  const secs = [...grid.children]; secs.forEach(s => { s.dataset.g = mGroupOf(s); });
  const have = MGROUPS.filter(([k]) => secs.some(s => s.dataset.g === k));
  if (!have.some(([k]) => k === state.mTab)) state.mTab = have[0][0];
  bar.innerHTML = segBtns('mg', have, state.mTab);
  const show = () => {
    secs.forEach(s => { s.hidden = s.dataset.g !== state.mTab; });
    bar.querySelectorAll('[data-mg]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mg === state.mTab));
    redrawCharts(grid);
  };
  bar.querySelectorAll('[data-mg]').forEach(b => b.onclick = () => { state.mTab = b.dataset.mg; show(); });
  show();
}



/* ---------- market pulse gauges (after EulerLab's) ---------- */
function dialSVG(v, zones, cols, labels) {
  const r = 40, cx = 50, cy = 50, at = x => { const a = Math.PI * (1 - Math.min(100, Math.max(0, x)) / 100); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; };
  const arc = (f, t) => { const [x1, y1] = at(f), [x2, y2] = at(t); return `M${x1.toFixed(2)},${y1.toFixed(2)}A${r},${r} 0 0 1 ${x2.toFixed(2)},${y2.toFixed(2)}`; };
  const [nx, ny] = at(v), b = [[0, zones[0]], [zones[0], zones[1]], [zones[1], 100]];
  return `<figure class="dial"><svg viewBox="0 0 100 58" role="img" aria-label="${fmt(v, 0)} of 100">${b.map(([f, t], k) => t > f ? `<path class="dz ${cols[k]}" d="${arc(f, t)}"/>` : '').join('')}<line class="dn" x1="${cx}" y1="${cy}" x2="${nx.toFixed(2)}" y2="${ny.toFixed(2)}"/><circle class="dh" cx="${cx}" cy="${cy}" r="3"/></svg><figcaption>${labels.map(l => `<span>${l}</span>`).join('')}</figcaption></figure>`;
}
function sparkAvg(vals, avg, tone, h = 52) {
  vals = (vals || []).filter(Number.isFinite); if (vals.length < 2) return '';
  const all = [...vals, ...(avg || []).filter(Number.isFinite)], lo = Math.min(...all), hi = Math.max(...all), sp = hi - lo || 1;
  const X = (i, n) => i / (n - 1) * 100, Yv = v => 4 + (1 - (v - lo) / sp) * 92, line = a => a.map((v, i) => `${i ? 'L' : 'M'}${X(i, a.length).toFixed(2)},${Yv(v).toFixed(2)}`).join('');
  return `<svg class="spk ${tone}" viewBox="0 0 100 100" preserveAspectRatio="none" style="height:${h}px" aria-hidden="true"><path class="sa" d="${line(vals)}L100,100L0,100Z"/>${avg && avg.length > 1 ? `<path class="sv" d="${line(avg.filter(Number.isFinite))}"/>` : ''}<path class="sl" d="${line(vals)}"/></svg>`;
}
function splitBar(share, usual) {
  const L = Math.max(0, Math.min(100, share * 100));
  return `<div class="split" data-tip="${esc(`<b>${fmt(L, 0)} of 100</b> futures long${usual != null ? `<br>Usual ${fmt(usual * 100, 0)}` : ''}`)}"><i class="lg" style="width:${L}%">${L >= 9 ? fmt(L, 0) : ''}</i><i class="sh" style="width:${100 - L}%">${100 - L >= 9 ? fmt(100 - L, 0) : ''}</i>${usual != null ? `<b style="left:${(usual * 100).toFixed(1)}%"></b>` : ''}</div>`;
}
function pulseCard(c) {
  const AR = {up: '↑', down: '↓', flat: '→'}, T = {good: 'up', bad: 'down', neutral: 'neutral'}[c.tone] || 'neutral';
  const f = (l, v, cls = '') => `<span>${l} <b class="${cls}">${v}</b></span>`;
  let g = '';
  if (c.key === 'trend') g = `${c.badge ? `<span class="pill down">${esc(c.badge)}</span>` : ''}${sparkAvg(c.spark, c.spark_average, T)}<div class="facts2">${f('vs 10M avg', sgn(c.value * 100, 1, '%'), tone(c.value))}${f('Off 52W high', c.drawdown == null ? '—' : sgn(c.drawdown * 100, 1, '%'), 'down')}</div><div class="facts2">${f('Month-end', c.month_end ? c.month_end.slice(0, 7) : '—')}${f('10M avg', fmt(c.average, 0))}</div>`;
  else if (c.key === 'participation') g = `${c.tag ? `<span class="pill ${c.tag === 'Stretched' ? 'up' : 'down'}">${esc(c.tag)}</span>` : ''}${dialSVG(c.value, c.zones || [50, 50], ['bad', 'mid', 'good'], ['0', '50', '100'])}<div class="facts2">${f('Above 200D', fmt(c.value, 0) + '%')}${f('H-L index', fmt(c.high_low, 0))}</div><div class="facts2">${f('Above 50D', c.above_50 == null ? '—' : fmt(c.above_50, 0) + '%')}<span>Highs <b class="up">${c.new_highs ?? '—'}</b> · Lows <b class="down">${c.new_lows ?? '—'}</b></span></div>`;
  else if (c.key === 'fear') g = `${dialSVG(c.value, c.zones || [30, 70], ['good', 'mid', 'bad'], ['Calm', 'Normal', 'Elevated'])}<div class="facts2">${f('VIX', fmt(c.level, 2))}${f('1Y median', fmt(c.median, 2))}${f('Rank', fmt(c.value, 0))}</div>`;
  else if (c.key === 'money') g = `${splitBar(c.value, c.usual)}${sparkAvg(c.spark, null, 'neutral', 40)}<div class="facts2">${f('FII long', fmt(c.value * 100, 0) + '/100')}${f('Rank', fmt(c.percentile, 0))}</div>`;
  return `<article class="pcard ${T}"><div class="pcard-h"><span class="eyebrow">${term(c.title, c.info)}</span></div><b class="pword"><i aria-hidden="true">${AR[c.direction]}</i> ${esc(c.word)}</b>${g}</article>`;
}

/* ---------- market indicators from the build (real mode only) ---------- */
const pct1 = v => v == null ? '—' : sgn(v * 100, 1, '%');
function gaugeBar(v, lo, hi, mark, cls = '') {
  const w = x => Math.max(0, Math.min(100, (x - lo) / (hi - lo) * 100));
  return `<div class="gbar ${cls}"><i style="width:${w(v).toFixed(1)}%"></i>${mark != null ? `<b style="left:${w(mark).toFixed(1)}%"></b>` : ''}</div>`;
}
function marketExtras() {
  const C = REAL && REAL.context; if (!C) return '';
  const out = [], H = (t, sub, tip, extra = '') => `<div class="card-h"><div><h2>${tip ? term(t, tip) : esc(t)}</h2>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${extra}</div>`;
  const p = C.pulse;
  if (p && p.available && p.cards.length) {
    const AR = {up: '↑', down: '↓', flat: '→'}, TN = {good: 'up', bad: 'down', neutral: ''};
    out.top = `<section class="card c12">${H('Market pulse', '', p.note)}<div class="pulse">${p.cards.map(pulseCard).join('')}</div></section>`;
  }
  const st = C.strip;
  if (st && st.available) {
    const HZ = [['1d', '1D', 1.5], ['1w', '1W', 3], ['1m', '1M', 6], ['3m', '3M', 10], ['1y', '1Y', 20]];
    const nm = {'Nifty Bank': 'Bank Nifty', 'Nifty 10 yr Benchmark G-Sec': '10Y G-Sec (price index)'};
    out.push(`<section class="card c12">${H('Index returns', 'Close and change over each period', st.gsec_note)}
      <div class="tbl-wrap"><table class="sec-tbl"><thead><tr><th>Index</th><th>Close</th>${HZ.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${st.indices.map(x => `<tr><td><b>${esc(nm[x.name] || x.name)}</b></td><td class="num">${fmt(x.close, 2)}</td>${HZ.map(([k, , sc]) => { const v = x.change[k]; return `<td>${v == null ? '—' : `<span class="hc ${x.name === 'India VIX' ? '' : heatClass(v * 100, sc)}">${pct1(v)}</span>`}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div></section>`);
  }
  const b = C.breadth;
  if (b && b.available) {
    const L = b.latest, row = (lab, v, tip) => `<li><span>${term(lab, tip)}</span>${v == null ? '<span class="muted">needs more history</span>' : `${gaugeBar(v, 0, 100, 50, v >= 50 ? 'g' : 'r')}<b class="num">${fmt(v, 0)}%</b>`}</li>`;
    out.push(`<section class="card c6">${H('Participation', `${fmt(b.stocks, 0)} NSE stocks, ${dayText(b.as_of)}`, b.note)}
      <ul class="glist">${row('Above 20-day average', L.above_20, 'Share of stocks above their 20-day average: the short-term trend.')}${row('Above 50-day average', L.above_50, 'Share of stocks above their 50-day average: the medium-term trend.')}${row('Above 200-day average', L.above_200, 'Share of stocks above their 200-day average: the long-term trend.')}${row('High-Low index', L.high_low_index, 'New highs as a share of new highs plus new lows, smoothed over 10 days. Above 50 means more stocks are making new highs than new lows.')}</ul>
      <dl class="kpi" style="margin-top:12px"><div><dt>New 52-week highs</dt><dd class="num up">${fmt(L.new_highs, 0)}</dd></div><div><dt>New 52-week lows</dt><dd class="num down">${fmt(L.new_lows, 0)}</dd></div>${L.record_high_percent != null ? `<div><dt>Highs as % of highs + lows</dt><dd class="num">${fmt(L.record_high_percent, 0)}%</dd></div>` : ''}</dl></section>`);
    const names = (list, cls) => list.length ? `<ul class="nlist">${list.slice(0, 12).map(n => { const k = BY_SYM && BY_SYM[n.symbol]; return `<li>${k ? `<a href="#stock-${k}">${esc(n.symbol)}</a>` : `<b>${esc(n.symbol)}</b>`}<span class="num">₹${fmt(n.close, 1)}</span><span class="num ${cls}">${sgn(n.change_1d == null ? NaN : n.change_1d * 100, 1, '%')}</span></li>`; }).join('')}</ul>` : '<p class="muted">None today.</p>';
    out.push(`<section class="card c6">${H('New 52-week highs and lows', 'Most traded names first')}
      <div class="two"><div><h3 class="h3 up">Highs</h3>${names(b.new_high_names || [], 'up')}</div><div><h3 class="h3 down">Lows</h3>${names(b.new_low_names || [], 'down')}</div></div></section>`);
  }
  const ps = C.positioning;
  if (ps && ps.available) {
    const WHO = {FII: 'Foreign institutions', DII: 'Domestic institutions', Pro: 'Brokers (own book)', Client: 'Individuals and others'};
    out.push(`<section class="card c6">${H('Who is long index futures', `Share of each group's Nifty and Bank Nifty futures that are long, ${dayText(ps.as_of)}. Tick = their usual level.`, ps.note)}
      <div class="splits"><div class="splits-k"><span><i class="lg"></i>Long</span><span><i class="sh"></i>Short</span><span><b></b>Usual</span></div>${ps.participants.map(x => `<div class="srow"><span>${WHO[x.participant] || x.participant}</span>${x.index_futures_long_share == null ? '—' : splitBar(x.index_futures_long_share, x.usual)}<small class="num ${tone(x.change_1d)}">${x.change_1d == null ? '' : sgn(x.change_1d * 100, 1) + ' pts'}</small></div>`).join('')}</div>
      <div id="mPos" style="margin-top:10px"></div></section>`);
  }
  const o = C.options;
  if (o && o.available) {
    const em = o.expected_move;
    out.push(`<section class="card c6">${H('Nifty options snapshot', `Nearest expiry ${dayText(o.expiry)}${o.days_to_expiry != null ? `, ${o.days_to_expiry} days away` : ''}`, 'From the end-of-day option chain. See the Options page for the full chain.')}
      <dl class="kpi"><div><dt>${term('Put-call ratio', 'Open interest in puts divided by calls. Above 1 means more puts are open than calls.')}</dt><dd class="num">${xx(o.pcr_oi, 2)}</dd><small class="muted">was ${xx(o.pcr_oi_before, 2)} on ${dayText(o.since)}</small></div>
        <div><dt>${term('Max pain', 'The strike where option buyers as a group would lose the most at expiry.')}</dt><dd class="num">${fmt(o.max_pain, 0)}</dd></div>
        <div><dt>${term('ATM implied volatility', 'Volatility priced into the at-the-money options, per year.')}</dt><dd class="num">${o.atm_iv == null ? '—' : fmt(o.atm_iv * 100, 1) + '%'}</dd><small class="muted">was ${o.atm_iv_before == null ? '—' : fmt(o.atm_iv_before * 100, 1) + '%'}</small></div>
        ${em ? `<div><dt>${term('Expected move to expiry', 'The at-the-money straddle price: the range the options market prices for the Nifty by expiry. Not a forecast.')}</dt><dd class="num">±${fmt(em.points, 0)}</dd><small class="muted">${fmt(em.low, 0)} to ${fmt(em.high, 0)}</small></div>` : ''}</dl><div class="cardlink"><a href="#options">Options page →</a></div></section>`);
  }
  const d = C.delivery;
  if (d && d.available && d.stocks.length) {
    out.push(`<section class="card c6">${H('Delivery spikes', `Stocks where far more shares changed hands for keeps than usual, ${dayText(d.as_of)}`, d.note)}
      <div class="tbl-wrap"><table class="sec-tbl"><thead><tr><th>Stock</th><th>Delivery</th><th>Usual</th><th>Change</th></tr></thead><tbody>${d.stocks.slice(0, 10).map(x => { const k = BY_SYM && BY_SYM[x.symbol]; return `<tr><td>${k ? `<a href="#stock-${k}">${esc(x.symbol)}</a>` : `<b>${esc(x.symbol)}</b>`}</td><td class="num">${fmt(x.delivery_pct, 0)}%</td><td class="num">${fmt(x.usual_pct, 0)}%</td><td class="num ${tone(x.change_1d)}">${sgn(x.change_1d == null ? NaN : x.change_1d * 100, 1, '%')}</td></tr>`; }).join('')}</tbody></table></div></section>`);
  }
  marketExtras.top = out.top || '';
  return out.join('');
}
function drawMarketExtras() {
  const ps = REAL && REAL.context && REAL.context.positioning, box = $('#mPos');
  if (!box || !ps || !ps.available || !ps.series) return;
  const cols = [['FII', '#2B5CA6'], ['DII', '#D7A64A'], ['Pro', '#8A4FB0'], ['Client', '#2E8B6E']];
  const n = Math.min(ps.series.days.length, 250);
  if (n < 2) return;
  multiChart(box, cols.map(([k, c]) => ({name: k, vals: alignSeries(ps.series.days, ps.series[k].map(v => v == null ? null : v * 100)), color: c, w: 1.6})), n, {suf: '%', dp: 0, tdp: 1, ref: 50, h: 190, label: 'Index futures long share by participant'});
}

/* ---------- sector analysis ---------- */
const secState = {sort: 'm1', dir: -1, pick: null, days: 125};
function viewSectors() {
  analytics();
  if (!secState.pick || [...secState.pick].some(n => !SEC.find(x => x.name === n))) { const by = [...SEC].filter(x => Number.isFinite(x.r.m1)).sort((a, b) => b.r.m1 - a.r.m1); if (by.length < 3) by.push(...SEC); secState.pick = new Set([by[0].name, by[1].name, by[by.length - 1].name]); }
  const cols = [['d1', '1D', 3], ['w1', '1W', 5], ['m1', '1M', 8], ['m3', '3M', 12], ['m6', '6M', 16], ['y1', '1Y', 20]];
  const val = (s, k) => k === 'a50' ? s.a50 : k === 'pe' ? s.pe : k === 'name' ? s.name : s.r[k];
  const rows = [...SEC].sort((a, b) => { const x = val(a, secState.sort), y = val(b, secState.sort); return typeof x === 'string' ? secState.dir * x.localeCompare(y) : secState.dir * (x - y); });
  const thS = (k, l) => `<th data-ss="${k}" ${secState.sort === k ? `aria-sort="${secState.dir > 0 ? 'ascending' : 'descending'}"` : ''}>${l}</th>`;
  const real = !!(SEC[0] && SEC[0].real), link = s => PROF[s.name] ? `<a href="#stocks" data-goto="${esc(s.name)}">${esc(s.name)}</a>` : `<b>${esc(s.name)}</b>`;
  const phase = s => { const q = s.rrg && s.rrg.length ? s.rrg[s.rrg.length - 1] : null; if (!q || !q.every(Number.isFinite)) return ''; return q[0] >= 100 ? (q[1] >= 100 ? 'Leading' : 'Weakening') : (q[1] >= 100 ? 'Improving' : 'Lagging'); };
  const PH = {Leading: 'up', Weakening: 'warn', Improving: 'acc', Lagging: 'down'};
  app.innerHTML = `
  <div class="page-h"><div><h1>Sector analysis</h1><p>How each sector is doing, how it compares with the Nifty${real ? '' : ', and whether it is cheap or expensive against its own history'}.</p></div></div>
  <div class="learn-rel" id="learnRel"></div>
  <div class="grid">
    <section class="card c12"><div class="card-h"><div><h2>Sector returns</h2><div class="sub">${real ? `${SEC.length} NSE sector indices. Tap a column to sort.` : 'NSE sector indices. Tap a column to sort, tap a sector to see its stocks.'}</div></div></div>
      <div class="tbl-wrap"><table class="sec-tbl sortable"><thead><tr>${thS('name', 'Sector')}${cols.map(([k, l]) => thS(k, l)).join('')}${real ? '<th>Rotation</th>' : `${thS('a50', '% above 50-day')}${thS('pe', 'Median P/E')}<th>vs 5Y avg P/E</th>`}</tr></thead><tbody>
      ${rows.map(s => `<tr><td>${link(s)}${real ? '' : `<small>${s.n} stocks in sample</small>`}</td>${cols.map(([k, , sc]) => `<td><span class="hc ${Number.isFinite(s.r[k]) ? heatClass(s.r[k], sc) : ''}">${spc(s.r[k])}</span></td>`).join('')}${real ? `<td>${phase(s) ? `<span class="pill ${PH[phase(s)]}">${phase(s)}</span>` : '—'}</td>` : `<td>${pc(s.a50, 0)}</td><td>${xx(s.pe)}</td><td class="${s.pe > s.pe5 ? 'down' : 'up'}">${sgn((s.pe / s.pe5 - 1) * 100, 0, '%')}</td>`}</tr>`).join('')}</tbody></table></div></section>
    <section class="card c12"><div class="card-h"><div><h2>${term('Rotation map', 'Each sector by its strength against the Nifty (left to right) and whether that strength is rising (up) or fading (down). The tail shows the last four weeks. Sectors usually move clockwise: improving, leading, weakening, lagging.')}</h2><div class="sub">Relative strength vs momentum, against the Nifty 50. Weekly points, last 4 weeks.</div></div></div><div id="sRRG"></div></section>
    <section class="card c12"><div class="card-h"><div><h2>${term('Relative strength vs Nifty', 'Each sector rebased to 100 at the start of the period. Above the Nifty line means the sector did better than the market.')}</h2><div class="sub">Pick up to 4 sectors. Rebased to 100.</div></div>${segBtns('sd', [[63, '3M'], [125, '6M'], [250, '1Y'], [750, '3Y']], secState.days)}</div>
      <div class="chips" style="margin-bottom:12px">${SEC.map(s => `<button class="chip" data-pk="${esc(s.name)}" aria-pressed="${secState.pick.has(s.name)}">${esc(s.name)}</button>`).join('')}</div><div id="sRS"></div></section>
    ${real ? '' : `<section class="card c6"><div class="card-h"><div><h2>Valuation by sector</h2><div class="sub">Median P/E today, tick = 5-year average</div></div></div>
      <ul class="hbars">${[...SEC].sort((a, b) => b.pe - a.pe).map(s => `<li><span>${esc(s.name)}</span><div class="hb"><i style="width:${s.pe / 70 * 100}%"></i><b style="left:${s.pe5 / 70 * 100}%"></b></div><span class="num">${xx(s.pe)}</span></li>`).join('')}</ul></section>
    <section class="card c6"><div class="card-h"><div><h2>Breadth by sector</h2><div class="sub">% of the sector's stocks above their 50-day average</div></div></div>
      <ul class="hbars">${[...SEC].sort((a, b) => b.a50 - a.a50).map(s => `<li><span>${esc(s.name)}</span><div class="hb"><i class="${s.a50 >= 50 ? 'g' : 'r'}" style="width:${s.a50}%"></i><b style="left:50%"></b></div><span class="num">${fmt(s.a50, 0)}%</span></li>`).join('')}</ul></section>`}
  </div>
  <p class="facts">Sector figures describe the past. They are not a forecast or a recommendation.${real ? ' From NSE sector index closes.' : ' All numbers are sample data.'}</p>`;
  const rs = () => multiChart($('#sRS'), [{name: 'Nifty 50', vals: IDX.nifty.p, color: '#24272B', w: 2.4, dash: true}, ...[...secState.pick].map((n, i) => ({name: n, vals: SEC.find(s => s.name === n).p, color: COLORS[i]}))], secState.days, {rebase: true, ref: 100, label: 'Sector relative strength'});
  rs(); rrgChart($('#sRRG'));
  app.querySelectorAll('[data-sd]').forEach(b => b.onclick = () => { secState.days = +b.dataset.sd; app.querySelectorAll('[data-sd]').forEach(x => x.setAttribute('aria-pressed', x === b)); rs(); });
  app.querySelectorAll('[data-pk]').forEach(b => b.onclick = () => { const n = b.dataset.pk; if (secState.pick.has(n)) secState.pick.delete(n); else { if (secState.pick.size >= 4) return; secState.pick.add(n); } b.setAttribute('aria-pressed', secState.pick.has(n)); rs(); });
  app.querySelectorAll('[data-ss]').forEach(th => th.onclick = () => { const k = th.dataset.ss; if (secState.sort === k) secState.dir = -secState.dir; else { secState.sort = k; secState.dir = k === 'name' ? 1 : -1; } viewSectors(); });
  app.querySelectorAll('[data-goto]').forEach(a => a.onclick = () => { resetScr(); scr.sectors.add(a.dataset.goto); });
}
function rrgChart(box) {
  box._rrg = true; box.className = 'chart-box';
  const {W, small} = frame(box), H = small ? Math.max(300, Math.min(W, 420)) : Math.min(560, Math.max(380, W * .5)), P = 30;
  SEC.forEach(s => { s.rrg = s.rrg.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)); });
  if (!SEC.some(s => s.rrg.length)) { box.innerHTML = '<p class="muted">Not enough history held yet.</p>'; return; }
  let dx = 1, dy = 1; SEC.forEach(s => s.rrg.forEach(([x, y]) => { dx = Math.max(dx, Math.abs(x - 100)); dy = Math.max(dy, Math.abs(y - 100)); }));
  dx *= 1.15; dy *= 1.15;
  const X = v => P + (v - (100 - dx)) / (2 * dx) * (W - 2 * P), Y = v => P + ((100 + dy) - v) / (2 * dy) * (H - 2 * P), cx = X(100), cy = Y(100);
  const q = [['Improving', P, P, '#2B5CA6'], ['Leading', cx, P, 'var(--up)'], ['Lagging', P, cy, 'var(--down)'], ['Weakening', cx, cy, '#B07A1E']];
  let s = `<svg class="rrg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sector rotation map">`;
  q.forEach(([n, x, y, c]) => { s += `<rect x="${x}" y="${y}" width="${(W - 2 * P) / 2}" height="${(H - 2 * P) / 2}" fill="${c}" opacity=".06"/><text x="${x + (x === P ? 6 : (W - 2 * P) / 2 - 6)}" y="${y + (y === P ? 16 : (H - 2 * P) / 2 - 8)}" text-anchor="${x === P ? 'start' : 'end'}" class="tk" style="fill:${c};font-weight:700">${n}</text>`; });
  s += `<line class="gl0" x1="${cx}" x2="${cx}" y1="${P}" y2="${H - P}"/><line class="gl0" x1="${P}" x2="${W - P}" y1="${cy}" y2="${cy}"/>`;
  s += `<text class="tk" x="${W / 2}" y="${H - 6}" text-anchor="middle">Weaker ← strength vs Nifty → stronger</text>`;
  const placed = [];
  const PHC = {Leading: 'var(--up)', Weakening: '#B07A1E', Improving: '#2B5CA6', Lagging: 'var(--down)'};
  const ph = ([x, y]) => x >= 100 ? (y >= 100 ? 'Leading' : 'Weakening') : (y >= 100 ? 'Improving' : 'Lagging');
  SEC.map((sc, i) => [sc, i]).filter(([sc]) => sc.rrg.length).sort((a, b) => Y(a[0].rrg.at(-1)[1]) - Y(b[0].rrg.at(-1)[1])).forEach(([sc, i]) => {
    const last = sc.rrg.at(-1), c = PHC[ph(last)], pts = sc.rrg.map(([x, y]) => [X(x), Y(y)]), [lx, ly0] = pts[pts.length - 1];
    let ly = ly0; placed.forEach(([px, py]) => { if (Math.abs(px - lx) < 70 && Math.abs(py - ly) < 12) ly = py + 12; }); placed.push([lx, ly]);
    const tip = esc(`<b>${esc(sc.name)}</b> · ${ph(last)}<br>Strength vs Nifty ${fmt(last[0], 1)}<br>Momentum ${fmt(last[1], 1)}<br>1M ${sgn(sc.r.m1, 1, '%')} · 3M ${sgn(sc.r.m3, 1, '%')}`);
    s += `<g class="rrg-s" data-name="${esc(sc.name)}"><polyline points="${pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${c}" stroke-width="1.6" opacity=".55"/>${pts.slice(0, -1).map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2" fill="${c}" opacity=".5"/>`).join('')}<circle cx="${lx.toFixed(1)}" cy="${ly0.toFixed(1)}" r="5.5" fill="${c}" stroke="#fff" stroke-width="1.5" data-tip="${tip}"/>`;
    s += `<text x="${(lx + 8).toFixed(1)}" y="${(ly + 4).toFixed(1)}" class="tk" style="fill:var(--ink);font-size:11.5px;font-weight:600" data-tip="${tip}">${esc(SHORT[sc.name] || sc.name)}</text></g>`;
  });
  box.innerHTML = s + '</svg>';
}

/* ---------- options ---------- */
const optState = {k: 'nifty', view: 'oi'};
function chain(k) {
  const R = REAL && REAL.options && REAL.options[k === 'nifty' ? 'NIFTY' : 'BANKNIFTY'];
  if (R && R.ok) return realChain(k, R, REAL.optionHistory && REAL.optionHistory[k === 'nifty' ? 'NIFTY' : 'BANKNIFTY']);
  const c = k === 'nifty' ? {spot: IDX.nifty.v, step: 100, cPk: 26500, pPk: 25900, w: 550, sc: 1.6, iv: 11.8, name: 'Nifty 50', exp: 'Tue 24 Nov 2026 (weekly)', days: 4, lot: 75} : {spot: IDX.bank.v, step: 500, cPk: 60000, pPk: 58500, w: 2200, sc: .9, iv: 13.6, name: 'Bank Nifty', exp: 'Tue 24 Nov 2026 (monthly)', days: 4, lot: 35};
  const r = rng(hash('opt' + k)), atm = Math.round(c.spot / c.step) * c.step, rows = [];
  for (let i = -9; i <= 9; i++) {
    const s = atm + i * c.step, rb = s % (c.step * 5) === 0 ? 1.35 : 1, m = (s - c.spot) / c.spot;
    const call = c.sc * (.15 + Math.exp(-(((s - c.cPk) / c.w) ** 2))) * rb * (.85 + .3 * r()), put = c.sc * 1.1 * (.15 + Math.exp(-(((s - c.pPk) / c.w) ** 2))) * rb * (.85 + .3 * r());
    rows.push({s, call, put, dc: call * (s > c.spot ? .12 : -.06) * (1 + gauss(r) * .6), dp: put * (s < c.spot ? .14 : -.05) * (1 + gauss(r) * .6), iv: c.iv + 2000 * m * m - 25 * m + gauss(r) * .15});
  }
  const tc = rows.reduce((a, x) => a + x.call, 0), tp = rows.reduce((a, x) => a + x.put, 0);
  let mp = rows[0].s, best = Infinity; rows.forEach(X => { const pain = rows.reduce((a, x) => a + x.call * Math.max(0, X.s - x.s) + x.put * Math.max(0, x.s - X.s), 0); if (pain < best) { best = pain; mp = X.s; } });
  const pcr = tp / tc, rr = rng(hash('pcr' + k)), trend = [pcr]; for (let i = 1; i < 30; i++) trend.unshift(Math.max(.6, trend[0] - gauss(rr) * .05));
  return Object.assign(c, {rows, tc, tp, mp, pcr, atm, trend, atmIv: rows.find(x => x.s === atm).iv});
}

/* ---------- options tools, ported from EulerLab (options/iv.py, PayoffBuilder.tsx, market_pulse.expected_move) ---------- */
const ncdf = x => { const z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + .3275911 * z), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-z * z); return x >= 0 ? .5 * (1 + y) : .5 * (1 - y); };  // erf-based, erf(x/√2)
const npdf = x => Math.exp(-.5 * x * x) / Math.sqrt(2 * Math.PI);
function b76(F, K, T, v, D, right) { if (T <= 0 || v <= 0) return D * Math.max(right === 'CE' ? F - K : K - F, 0); const st = Math.sqrt(T), d1 = (Math.log(F / K) + .5 * v * v * T) / (v * st), d2 = d1 - v * st; return right === 'CE' ? D * (F * ncdf(d1) - K * ncdf(d2)) : D * (K * ncdf(-d2) - F * ncdf(-d1)); }
function greeks(F, K, T, v, D, right) {
  if (T <= 0 || v <= 0 || F <= 0 || K <= 0) return null;
  const st = Math.sqrt(T), d1 = (Math.log(F / K) + .5 * v * v * T) / (v * st), pdf = npdf(d1), r = D > 0 ? -Math.log(D) / T : 0;
  return {delta: right === 'CE' ? D * ncdf(d1) : -D * ncdf(-d1), gamma: D * pdf / (F * v * st), vega: D * F * pdf * st / 100, theta: (r * b76(F, K, T, v, D, right) - D * F * pdf * v / (2 * st)) / 365};
}
function impliedVol(price, F, K, T, D, right) {
  if (price <= 0 || T <= 0) return null; if (price < D * Math.max(right === 'CE' ? F - K : K - F, 0) - 1e-9 || price > b76(F, K, T, 5, D, right)) return null;
  let lo = 1e-4, hi = 5; for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (b76(F, K, T, m, D, right) < price) lo = m; else hi = m; } return (lo + hi) / 2;
}
const payoffAt = (legs, settle) => legs.reduce((a, l) => { const v = l.right === 'CE' ? Math.max(settle - l.strike, 0) : Math.max(l.strike - settle, 0); return a + (l.side === 'buy' ? v - l.prem : l.prem - v) * l.lots; }, 0);
function payoffChart(box, legs, c) {
  const W = Math.max(300, Math.round(box.clientWidth || 720)), H = W < 500 ? 220 : 260, L = 8, R = 66, T = 12, B = 26, lo = c.rows[0].s, hi = c.rows[c.rows.length - 1].s, n = 120;
  const xs = Array.from({length: n + 1}, (_, i) => lo + (hi - lo) * i / n), ys = xs.map(x => payoffAt(legs, x) * c.lot);
  const y0 = Math.min(0, ...ys), y1 = Math.max(0, ...ys), pad = (y1 - y0) * .1 || 1, ylo = y0 - pad, yhi = y1 + pad, pw = W - L - R, ph = H - T - B;
  const X = x => L + (x - lo) / (hi - lo) * pw, Y = v => T + (yhi - v) / (yhi - ylo) * ph, ticks = niceTicks(ylo, yhi, 4);
  const pts = xs.map((x, i) => X(x).toFixed(1) + ',' + Y(ys[i]).toFixed(1)).join(' ');
  const be = []; for (let i = 1; i <= n; i++) if (Math.sign(ys[i]) !== Math.sign(ys[i - 1]) && ys[i - 1] !== 0) be.push(xs[i - 1] + (xs[i] - xs[i - 1]) * (-ys[i - 1]) / (ys[i] - ys[i - 1]));
  box.className = 'chart-box n';
  box.innerHTML = legs.length ? `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Payoff at expiry">
    <defs><clipPath id="pUp"><rect x="0" y="0" width="${W}" height="${Y(0)}"/></clipPath><clipPath id="pDn"><rect x="0" y="${Y(0)}" width="${W}" height="${H}"/></clipPath></defs>
    ${ticks.map(v => `<line class="gl" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="tk" x="${W - R + 8}" y="${(Y(v) + 4).toFixed(1)}">${v < 0 ? '−' : ''}₹${fmt(Math.abs(v) / 1000, 0)}k</text>`).join('')}
    ${(W < 500 ? [0, .5, 1] : [0, .25, .5, .75, 1]).map((f, j, a) => `<text class="tk" x="${X(lo + f * (hi - lo)).toFixed(1)}" y="${H - 6}" text-anchor="${j === 0 ? 'start' : j === a.length - 1 ? 'end' : 'middle'}">${fmt(lo + f * (hi - lo), 0)}</text>`).join('')}
    <polygon points="${X(lo)},${Y(0)} ${pts} ${X(hi)},${Y(0)}" fill="var(--up)" opacity=".14" clip-path="url(#pUp)"/>
    <polygon points="${X(lo)},${Y(0)} ${pts} ${X(hi)},${Y(0)}" fill="var(--down)" opacity=".14" clip-path="url(#pDn)"/>
    <line x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--ink)" stroke-width="1"/>
    <line x1="${X(c.spot)}" x2="${X(c.spot)}" y1="${T}" y2="${T + ph}" stroke="var(--muted)" stroke-dasharray="4 4"/><text class="tk" x="${X(c.spot) + 4}" y="${T + 10}">Spot</text>
    <polyline points="${pts}" fill="none" stroke="var(--ink)" stroke-width="2"/></svg>` : '<p class="note">Add a leg to see its payoff.</p>';
  box._pay = [legs, c];
  const z = payoffAt(legs, 0) * c.lot, up = ys[n] - ys[n - 1];
  return {maxP: Math.max(z, ...ys), maxL: Math.min(z, ...ys), openUp: legs.length > 0 && up > 1e-9, openDn: legs.length > 0 && up < -1e-9, be};
}
const PRESETS = {
  call: c => [{side: 'buy', right: 'CE', strike: c.atm, lots: 1}],
  put: c => [{side: 'buy', right: 'PE', strike: c.atm, lots: 1}],
  bull: c => [{side: 'buy', right: 'CE', strike: c.atm, lots: 1}, {side: 'sell', right: 'CE', strike: c.atm + 2 * c.step, lots: 1}],
  straddle: c => [{side: 'buy', right: 'CE', strike: c.atm, lots: 1}, {side: 'buy', right: 'PE', strike: c.atm, lots: 1}],
  condor: c => [{side: 'sell', right: 'PE', strike: c.atm - 2 * c.step, lots: 1}, {side: 'buy', right: 'PE', strike: c.atm - 4 * c.step, lots: 1}, {side: 'sell', right: 'CE', strike: c.atm + 2 * c.step, lots: 1}, {side: 'buy', right: 'CE', strike: c.atm + 4 * c.step, lots: 1}],
};
function optionTools(c) {
  const T = c.days / 365, D = Math.exp(-.065 * T), prem = (k, r) => { const row = c.rows.find(x => x.s === k); if (c.real && row) { const px = r === 'CE' ? row.cp : row.pp; if (px != null) return px; } const iv = row && Number.isFinite(row.iv) ? row.iv : c.atmIv; return b76(c.spot, k, T, iv / 100, D, r); };
  const straddle = prem(c.atm, 'CE') + prem(c.atm, 'PE');
  if (!optState.legs || optState.legsFor !== c.name) { optState.legs = PRESETS.straddle(c); optState.legsFor = c.name; optState.preset = 'straddle'; }
  const strikeOpts = sel => c.rows.map(x => `<option value="${x.s}"${x.s === sel ? ' selected' : ''}>${fmt(x.s, 0)}</option>`).join('');
  const box = $('#oTools');
  box.innerHTML = `
  <section class="card c12"><div class="card-h"><div><h2>${term('Expected move', 'The at-the-money straddle price: the call plus the put at the strike nearest spot. Option prices imply the market expects a move of roughly this size by expiry, in either direction.')} to expiry</h2><div class="sub">What the at-the-money straddle prices in. It says how big a move, not which way.</div></div></div>
    <dl class="kpi"><div><dt>Straddle at ${fmt(c.atm, 0)}</dt><dd class="num">₹${fmt(straddle, 1)}</dd></div><div><dt>As % of spot</dt><dd class="num">±${fmt(straddle / c.spot * 100, 2)}%</dd></div><div><dt>Implied range by expiry</dt><dd class="num">${fmt(c.spot - straddle, 0)} to ${fmt(c.spot + straddle, 0)}</dd></div><div><dt>Days to expiry</dt><dd class="num">${c.days} d</dd></div></dl></section>
  <section class="card c7"><div class="card-h"><div><h2>Payoff at expiry</h2><div class="sub">Build a position from the chain and see what it pays at each closing level. Learning tool, not a trade idea.</div></div>
    ${segBtns('op', [['call', 'Long call'], ['put', 'Long put'], ['bull', 'Bull spread'], ['straddle', 'Straddle'], ['condor', 'Iron condor']], optState.preset)}</div>
    <div id="oPay"></div>
    <dl class="kpi" id="oPayK" style="margin-top:10px"></dl>
    <div class="tbl-wrap"><table class="legs"><thead><tr><th>Side</th><th>Type</th><th>Strike</th><th>Lots</th><th>Premium</th><th></th></tr></thead><tbody>${optState.legs.map((l, i) => `<tr data-leg="${i}">
      <td><select data-f="side" aria-label="Buy or sell"><option value="buy"${l.side === 'buy' ? ' selected' : ''}>Buy</option><option value="sell"${l.side === 'sell' ? ' selected' : ''}>Sell</option></select></td>
      <td><select data-f="right" aria-label="Call or put"><option value="CE"${l.right === 'CE' ? ' selected' : ''}>Call</option><option value="PE"${l.right === 'PE' ? ' selected' : ''}>Put</option></select></td>
      <td><select data-f="strike" aria-label="Strike">${strikeOpts(l.strike)}</select></td>
      <td><input data-f="lots" type="number" min="1" max="20" value="${l.lots}" aria-label="Lots"></td>
      <td class="num">₹${fmt(prem(l.strike, l.right), 1)}</td><td><button class="chip" data-del="${i}" type="button" aria-label="Remove leg">Remove</button></td></tr>`).join('')}</tbody></table></div>
    <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="btn ghost" id="addLeg" type="button"${optState.legs.length >= 6 ? ' disabled' : ''}>Add a leg</button><span class="note">Lot size ${c.lot}. ${c.real ? 'Premiums are the closing prices on ' + dlabel(Date.parse(c.day + 'T00:00:00Z'), true) + '.' : 'Premiums are priced from the smile above.'}</span></div></section>
  <section class="card c5"><div class="card-h"><div><h2>Option price and Greeks</h2><div class="sub">Black-76, the model NSE uses for index options</div></div></div>
    <div class="calc">
      <label>Type<select id="gR"><option value="CE">Call</option><option value="PE">Put</option></select></label>
      <label>Strike<select id="gK">${strikeOpts(c.atm)}</select></label>
      <label>Spot<input id="gF" type="number" step="any" value="${c.spot.toFixed(2)}"></label>
      <label>Days to expiry<input id="gT" type="number" min="0" max="400" value="${c.days}"></label>
      <label>Implied vol %<input id="gV" type="number" step="0.1" min="0.1" max="300" value="${c.atmIv.toFixed(1)}"></label>
      <label>Or a market price<input id="gP" type="number" step="any" placeholder="Solve for vol"></label>
    </div>
    <dl class="kpi" id="gOut" style="margin-top:14px"></dl>
    <p class="note">${term('Delta', 'How much the option price moves for a 1 point move in the index.')}, ${term('gamma', 'How fast delta changes as the index moves.')}, ${term('vega', 'Price change for a 1 point change in implied volatility.')} and ${term('theta', 'Price lost per calendar day if nothing else changes.')} are per unit of the index.</p></section>`;
  const leg = () => optState.legs.map(l => ({...l, prem: prem(l.strike, l.right)}));
  const drawPay = () => {
    const r = payoffChart($('#oPay'), leg(), c), cash = leg().reduce((a, l) => a + (l.side === 'buy' ? -l.prem : l.prem) * l.lots, 0) * c.lot;
    $('#oPayK').innerHTML = optState.legs.length ? `<div><dt>${cash < 0 ? 'Premium paid' : 'Premium received'}</dt><dd class="num">₹${fmt(Math.abs(cash), 0)}</dd></div><div><dt>Max profit</dt><dd class="num up">${r.openUp ? 'Unlimited' : '₹' + fmt(r.maxP, 0)}</dd></div><div><dt>Max loss</dt><dd class="num down">${r.openDn ? 'Unlimited' : '₹' + fmt(Math.abs(r.maxL), 0)}</dd></div><div><dt>Break-even</dt><dd class="num">${r.be.length ? r.be.map(x => fmt(x, 0)).join(' / ') : 'None'}</dd></div>` : '';
  };
  drawPay();
  const redraw = () => optionTools(c);
  box.querySelectorAll('[data-op]').forEach(b => b.onclick = () => { optState.preset = b.dataset.op; optState.legs = PRESETS[b.dataset.op](c); redraw(); });
  box.querySelectorAll('tr[data-leg] [data-f]').forEach(el => el.onchange = () => { const l = optState.legs[+el.closest('tr').dataset.leg], f = el.dataset.f; l[f] = f === 'strike' ? +el.value : f === 'lots' ? Math.max(1, Math.min(20, Math.round(+el.value) || 1)) : el.value; optState.preset = ''; redraw(); });
  box.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { optState.legs.splice(+b.dataset.del, 1); optState.preset = ''; redraw(); });
  $('#addLeg').onclick = () => { optState.legs.push({side: 'buy', right: 'CE', strike: c.atm, lots: 1}); optState.preset = ''; redraw(); };
  const calc = () => {
    const R = $('#gR').value, K = +$('#gK').value, F = +$('#gF').value, d = Math.max(0, +$('#gT').value), t = d / 365, Df = Math.exp(-.065 * t), P = +$('#gP').value;
    let v = +$('#gV').value / 100, solved = '';
    if (P > 0) { const iv = impliedVol(P, F, K, t, Df, R); if (iv === null) { $('#gOut').innerHTML = '<div><dt>Implied vol</dt><dd>No volatility fits that price</dd></div>'; return; } v = iv; solved = `<div><dt>Implied vol</dt><dd class="num">${fmt(iv * 100, 2)}%</dd></div>`; }
    const g = greeks(F, K, t, v, Df, R), px = b76(F, K, t, v, Df, R);
    $('#gOut').innerHTML = solved + `<div><dt>Model price</dt><dd class="num">₹${fmt(px, 2)}</dd></div>` + (g ? `<div><dt>Delta</dt><dd class="num">${g.delta.toFixed(3)}</dd></div><div><dt>Gamma</dt><dd class="num">${g.gamma.toFixed(5)}</dd></div><div><dt>Vega</dt><dd class="num">${g.vega.toFixed(2)}</dd></div><div><dt>Theta / day</dt><dd class="num">${g.theta.toFixed(2)}</dd></div>` : '<div><dt>Greeks</dt><dd>Not defined at expiry</dd></div>');
  };
  ['#gR', '#gK', '#gF', '#gT', '#gV', '#gP'].forEach(id => $(id).addEventListener('input', calc));
  calc();
}
function realChain(k, R, H) {
  const name = k === 'nifty' ? 'Nifty 50' : 'Bank Nifty', step = R.strikes.length > 1 ? R.strikes[1].strike - R.strikes[0].strike : 50;
  const atm = R.atm_strike, spot = R.forward, exp = R.expiry;
  /* a ±9-strike window around the money, like the sample view */
  const i0 = R.strikes.findIndex(x => x.strike === atm), win = R.strikes.slice(Math.max(0, i0 - 9), i0 + 10);
  const lot = (R.strikes.find(x => x.lot_size) || {}).lot_size || (k === 'nifty' ? 75 : 35);
  /* the bhavcopy counts open interest in units; contracts are units over the lot size */
  const lakh = v => (v || 0) / lot / 1e5, ivOf = x => { const v = x.strike >= spot ? x.call_iv : x.put_iv; return v == null ? (x.call_iv ?? x.put_iv) : v; };
  const rows = win.map(x => ({s: x.strike, call: lakh(x.call_oi), put: lakh(x.put_oi), dc: 0, dp: 0, iv: (ivOf(x) ?? NaN) * 100,
    cp: x.call_price, pp: x.put_price}));
  const pcr = R.put_call_ratio.by_open_interest, tc = lakh(R.put_call_ratio.call_open_interest), tp = lakh(R.put_call_ratio.put_open_interest);
  const pts = (H && H.ok && H.points) || [], trend = pts.map(p => p.pcr_oi).filter(v => v != null);
  const ed = new Date(exp + 'T00:00:00Z');
  const atmRow = rows.find(x => x.s === atm) || rows[0];
  return {spot, step, name, real: true, exp: `${DAYNAMES[ed.getUTCDay()]} ${ed.getUTCDate()} ${MONTHS[ed.getUTCMonth()]} ${ed.getUTCFullYear()} (nearest expiry)`,
    days: Math.max(1, R.days_to_expiry), lot,
    rows, tc, tp, mp: R.max_pain ? R.max_pain.strike : atm, pcr, atm, trend: trend.length ? trend : [pcr], trendDays: pts.map(p => p.day),
    atmIv: atmRow ? atmRow.iv : NaN, day: R.day};
}
function fiiFut() {
  const ps = REAL && REAL.context && REAL.context.positioning;
  if (ps && ps.available && ps.series && ps.series.FII) return ps.series.days.slice(-10).map((d, i) => [dlabel(Date.parse(d + 'T00:00:00Z')), Math.round(ps.series.FII.slice(-10)[i] * 1000) / 10]);
  return FIIFUT.map(([d, l]) => [d + ' Nov', l]);
}
const FIIFUT = [[9, 31], [10, 30], [11, 32], [12, 29], [13, 31], [16, 33], [17, 34], [18, 37], [19, 40], [20, 43]];
/* ---------- strategy builder: legs across expiries, payoff at the first expiry and at any date before it ---------- */
/* payoff-math:start */
const PM = (() => {
  const ncdf = x => { const z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + .3275911 * z), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-z * z); return x >= 0 ? .5 * (1 + y) : .5 * (1 - y); };  // erf-based, erf(x/√2)
  /* Black-76 on the underlying level S (used as the forward), discount 1 */
  function b76(S, K, T, v, right) {
    if (T <= 0 || v <= 0) return Math.max(right === 'CE' ? S - K : K - S, 0);
    const st = Math.sqrt(T), d1 = (Math.log(S / K) + .5 * v * v * T) / (v * st), d2 = d1 - v * st;
    return right === 'CE' ? S * ncdf(d1) - K * ncdf(d2) : K * ncdf(-d2) - S * ncdf(-d1);
  }
  /* one leg's value per unit at level S, `days` after today */
  function value(leg, S, days, ivShift = 0) {
    if (leg.type === 'FUT') return S;
    const T = Math.max(0, leg.days - days) / 365;
    return b76(S, leg.k, T, Math.max(1e-4, (leg.iv || 0) + ivShift), leg.type);
  }
  /* position P&L in rupees: side (+1 buy / -1 sell) x (value - entry) x units */
  const legPnl = (leg, S, days, ivShift = 0) => leg.side * (value(leg, S, days, ivShift) - leg.px) * leg.units;
  const pnl = (legs, S, days, ivShift = 0) => legs.reduce((a, l) => l.on === false ? a : a + legPnl(l, S, days, ivShift), 0);
  function curve(legs, lo, hi, days, ivShift = 0, n = 240) {
    const xs = [], ys = [];
    for (let i = 0; i <= n; i++) { const S = lo + (hi - lo) * i / n; xs.push(S); ys.push(pnl(legs, S, days, ivShift)); }
    return {xs, ys};
  }
  function breakevens({xs, ys}) {
    const out = [];
    for (let i = 1; i < xs.length; i++) if ((ys[i - 1] < 0 && ys[i] >= 0) || (ys[i - 1] > 0 && ys[i] <= 0)) out.push(xs[i - 1] + (xs[i] - xs[i - 1]) * (-ys[i - 1]) / (ys[i] - ys[i - 1]));
    return out;
  }
  /* max profit / loss, "unlimited" when the payoff still slopes away at the far ends of a wide range */
  function extremes(legs, S0, days, ivShift = 0) {
    const wide = curve(legs, S0 * .02, S0 * 3, days, ivShift, 600), n = wide.ys.length;
    const up = wide.ys[n - 1] - wide.ys[n - 2], dn = wide.ys[1] - wide.ys[0];
    return {maxProfit: up > 1e-6 ? Infinity : Math.max(...wide.ys), maxLoss: up < -1e-6 || dn > 1e-6 ? -Infinity : Math.min(...wide.ys),
      maxProfitDown: dn < -1e-6};
  }
  /* position Greeks today, in rupees: Δ per 1 point, Γ per point², Θ per day, ν per 1 vol point */
  function greeks(legs, S0, days = 0, ivShift = 0) {
    const h = Math.max(1, S0 * 1e-3), f = (S, d = days, iv = ivShift) => pnl(legs, S, d, iv);
    return {delta: (f(S0 + h) - f(S0 - h)) / (2 * h), gamma: (f(S0 + h) - 2 * f(S0) + f(S0 - h)) / (h * h),
      theta: f(S0, days + 1) - f(S0), vega: (f(S0, days, ivShift + .01) - f(S0)) };
  }
  return {b76, value, legPnl, pnl, curve, breakevens, extremes, greeks, ncdf};
})();
/* payoff-math:end */

const OB = {terms: null, legs: [], ivShift: 0, tgt: 0, span: 8};
/* The builder never uses market prices (SEBI review item 2, owner 2026-11-27): it runs on a made-up index so it
   stays education, not a trade idea on today's chain. Prices are Black-76 at a flat 14% IV. */
const OB_EX = {spot: 24000, iv: .14, lot: 75, step: 100, days: [7, 14, 35]};
function obTerms() {
  if (OB.terms) return Promise.resolve(OB.terms);
  const {spot, iv, lot, step, days} = OB_EX, today = Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  OB.terms = days.map(d => ({expiry: new Date(today + d * 864e5).toISOString().slice(0, 10), days: d, forward: spot, atm: spot, lot,
    rows: Array.from({length: 41}, (_, i) => spot + (i - 20) * step).map(k => [k, PM.b76(spot, k, d / 365, iv, 'CE'), iv, PM.b76(spot, k, d / 365, iv, 'PE'), iv])}));
  OB.legs = [];
  return Promise.resolve(OB.terms);
}
const obStep = t => t.rows.length > 1 ? t.rows[1][0] - t.rows[0][0] : 50;
const obRow = (t, k) => t.rows.find(r => r[0] === k) || t.rows.reduce((a, r) => Math.abs(r[0] - k) < Math.abs(a[0] - k) ? r : a, t.rows[0]);
function obLeg(ti, type, k, side, lots = 1) {
  const t = OB.terms[ti], r = type === 'FUT' ? null : obRow(t, k), px = type === 'FUT' ? t.forward : type === 'CE' ? r[1] : r[3], iv = type === 'FUT' ? 0 : (type === 'CE' ? r[2] : r[4]) ?? (r[2] ?? r[4] ?? .15);
  return {on: true, side, type, ti, k: type === 'FUT' ? t.forward : r[0], lots, px: px ?? PM.b76(t.forward, r[0], t.days / 365, iv, type), iv, days: t.days, units: lots * (t.lot || 1)};
}
const OPRESETS = {
  'Long straddle': t => [['CE', 0, 1], ['PE', 0, 1]],
  'Short straddle': t => [['CE', 0, -1], ['PE', 0, -1]],
  'Long strangle': t => [['CE', 2, 1], ['PE', -2, 1]],
  'Short strangle': t => [['CE', 2, -1], ['PE', -2, -1]],
  'Iron condor': t => [['PE', -4, 1], ['PE', -2, -1], ['CE', 2, -1], ['CE', 4, 1]],
  'Iron fly': t => [['PE', -4, 1], ['PE', 0, -1], ['CE', 0, -1], ['CE', 4, 1]],
  'Bull call spread': t => [['CE', 0, 1], ['CE', 2, -1]],
  'Bear put spread': t => [['PE', 0, 1], ['PE', -2, -1]],
  'Butterfly': t => [['CE', -2, 1], ['CE', 0, -1, 2], ['CE', 2, 1]],
  'Ratio spread': t => [['CE', 0, 1], ['CE', 2, -1, 2]],
  'Calendar spread': t => [['CE', 0, -1, 1, 0], ['CE', 0, 1, 1, 1]],
  'Diagonal spread': t => [['CE', 2, -1, 1, 0], ['CE', 0, 1, 1, 1]],
};
function obPreset(name) {
  const t0 = OB.terms[0], step = obStep(t0), atm = t0.atm ?? t0.forward;
  OB.legs = OPRESETS[name]().map(([type, off, side, lots = 1, ti = 0]) => { ti = Math.min(ti, OB.terms.length - 1); return obLeg(ti, type, atm + off * step, side, lots); });
  OB.tgt = 0;
}
function viewBuilder(o) {
  const box = $('#oView'); box.innerHTML = '<section class="card c12"><div class="skel" style="height:300px"></div></section>';
  obTerms().then(() => { if (!OB.legs.length) obPreset('Long straddle'); drawBuilder(o); });
}
function drawBuilder(o) {
  const box = $('#oView'); if (!box || optState.tab !== 'build') return;
  const T = OB.terms, legs = OB.legs, live = legs.filter(l => l.on), t0 = T[0], S0 = t0.forward, first = live.length ? Math.min(...live.map(l => l.days)) : t0.days;
  const at = Math.round(OB.tgt * first), sigma = OB_EX.iv + OB.ivShift, sd = S0 * sigma * Math.sqrt(Math.max(first, .5) / 365);
  const exps = T.map((t, i) => [i, `${dayLong(t.expiry)} · ${t.days}d`]);
  const legRow = (l, i) => { const t = T[l.ti]; return `<tr data-leg="${i}" class="${l.on ? '' : 'off'}">
      <td data-l="Use"><input type="checkbox" data-f="on"${l.on ? ' checked' : ''} aria-label="Include this leg"></td>
      <td data-l="Side"><button class="sidebtn ${l.side > 0 ? 'buy' : 'sell'}" data-f="side" type="button">${l.side > 0 ? 'Buy' : 'Sell'}</button></td>
      <td data-l="Type"><select data-f="type">${['CE', 'PE', 'FUT'].map(x => `<option${x === l.type ? ' selected' : ''}>${x}</option>`).join('')}</select></td>
      <td data-l="Expiry"><select data-f="ti">${exps.map(([v, lab]) => `<option value="${v}"${v === l.ti ? ' selected' : ''}>${lab}</option>`).join('')}</select></td>
      <td data-l="Strike">${l.type === 'FUT' ? '<span class="muted">—</span>' : `<select data-f="k">${t.rows.map(r => `<option value="${r[0]}"${r[0] === l.k ? ' selected' : ''}>${fmt(r[0], 0)}</option>`).join('')}</select>`}</td>
      <td data-l="Lots"><span class="stepper"><button type="button" data-f="minus" aria-label="One lot less">−</button><b>${l.lots}</b><button type="button" data-f="plus" aria-label="One lot more">+</button></span><small class="muted">× ${t.lot || 1}</small></td>
      <td data-l="Entry ₹"><input type="number" step="0.05" data-f="px" value="${(+l.px).toFixed(2)}" aria-label="Entry price"></td>
      <td data-l="IV">${l.type === 'FUT' ? '—' : pc(l.iv * 100)}</td>
      <td><button class="chip" data-f="del" type="button" aria-label="Remove leg">✕</button></td></tr>`; };
  let sum = '';
  if (live.length) {
    const ex = PM.extremes(live, S0, first, OB.ivShift), bes = PM.breakevens(PM.curve(live, S0 * .7, S0 * 1.3, first, OB.ivShift, 600));
    const net = live.reduce((a, l) => a - l.side * l.px * l.units, 0), g = PM.greeks(live, S0, at, OB.ivShift);
    const k = (l, v, cls = '') => `<div><dt>${l}</dt><dd class="num ${cls}">${v}</dd></div>`;
    sum = `<dl class="kpi obsum">${k('Max profit', ex.maxProfit === Infinity ? 'Unlimited' : rs(ex.maxProfit, 0), 'up')}${k('Max loss', ex.maxLoss === -Infinity ? 'Unlimited' : rs(ex.maxLoss, 0), 'down')}
      ${k(net >= 0 ? 'Net credit' : 'Net debit', rs(Math.abs(net), 0))}${k('Breakevens', bes.length ? bes.map(b => fmt(b, 0)).join(' · ') : '—')}
      ${k('Δ / Γ', `${rs(g.delta, 0)} / ${fmt(g.gamma, 2)}`)}${k('Θ per day', rs(g.theta, 0), tone(g.theta))}${k('ν per 1% IV', rs(g.vega, 0))}</dl>`;
  }
  box.innerHTML = `<section class="card c12 builder"><div class="card-h"><h2>Strategy builder</h2><span class="muted" style="font-size:12px">Example index at ${fmt(S0, 0)} · IV ${pc(OB_EX.iv * 100, 0)} · lot ${t0.lot} · made-up numbers</span></div>
    <p class="obnote">Practice only. This uses a made-up index, not today's market, so you can see how option positions behave. It is not a trade idea.</p>
    <div class="obgrid"><div class="obleft">
      <div class="presets">${Object.keys(OPRESETS).map(n => `<button class="chip" data-pre="${esc(n)}" type="button">${n}</button>`).join('')}</div>
      <div class="tbl-wrap"><table class="legs2"><thead><tr><th></th><th>Side</th><th>Type</th><th>Expiry</th><th>Strike</th><th>Lots</th><th>Entry ₹</th><th>IV</th><th></th></tr></thead><tbody>${legs.map(legRow).join('')}</tbody></table></div>
      <div class="obbtns"><button class="btn ghost" id="obAdd" type="button">+ Add leg</button><button class="chip" id="obClear" type="button">Clear</button></div>
      ${sum}
    </div><div class="obright">
      <div class="obctl"><label>Target date <input type="range" id="obT" min="0" max="${first}" step="1" value="${at}"><b id="obTlab">${at ? `T+${at}d` : 'Today'}</b></label>
        <label>IV shift <input type="range" id="obIV" min="-10" max="10" step="1" value="${Math.round(OB.ivShift * 100)}"><b>${sgn(OB.ivShift * 100, 0, '%')}</b></label>
        ${segBtns('osp', [[4, '±4%'], [8, '±8%'], [15, '±15%']], OB.span)}</div>
      <div id="obChart"></div>
      <div class="keys" style="margin-top:6px"><span><i style="background:#24272B"></i>At first expiry (${dayLong(T[live.length ? live.reduce((m, l) => T[l.ti].days < T[m].days ? l.ti : m, live[0].ti) : 0].expiry)})</span><span><i style="background:#2B5CA6"></i>${at ? `T+${at} days` : 'Today'}</span></div>
      <div class="tbl-wrap" style="margin-top:12px"><table class="stack"><thead><tr><th>Leg</th><th>Entry</th><th>Value at target</th><th>P&amp;L at spot</th></tr></thead><tbody>${live.map(l => { const v = PM.value(l, S0, at, OB.ivShift), p = PM.legPnl(l, S0, at, OB.ivShift); return `<tr><td>${l.side > 0 ? 'Buy' : 'Sell'} ${l.lots}× ${l.type === 'FUT' ? 'FUT' : fmt(l.k, 0) + ' ' + l.type} · ${dlabel(Date.parse(T[l.ti].expiry + 'T00:00:00Z'))}</td><td>${rs(l.px)}</td><td>${rs(v)}</td><td class="${tone(p)}">${rs(p, 0)}</td></tr>`; }).join('')}</tbody></table></div>
    </div></div>
    <p class="credit">Made-up numbers for learning how option positions behave: an example index at ${fmt(OB_EX.spot, 0)} with ${pc(OB_EX.iv * 100, 0)} implied volatility, not real prices. Black-76 values legs before their expiry. Not a recommendation.</p></section>`;
  stackLabels(box);
  if (live.length) {
    const lo = S0 * (1 - OB.span / 100), hi = S0 * (1 + OB.span / 100), a = PM.curve(live, lo, hi, first, OB.ivShift, 200), b = PM.curve(live, lo, hi, at, OB.ivShift, 200);
    const bes = PM.breakevens(a).filter(x => x >= lo && x <= hi);
    xyChart($('#obChart'), a.xs, [{name: 'At first expiry', color: '#24272B', v: a.ys}, {name: at ? `T+${at}d` : 'Today', color: '#2B5CA6', v: b.ys, w: 1.6}],
      {yf: v => (v < 0 ? '−₹' : '₹') + fmt(Math.abs(v) / 1000, Math.abs(v) < 1e4 ? 1 : 0) + 'k', tf: v => rs(v, 0), xname: 'Index at', fillFirst: true, zero: true, h: 300,
       marks: [{x: S0, label: 'Spot', color: 'var(--ink)'}, {x: S0 - sd, label: '−1σ', row: 1}, {x: S0 + sd, label: '+1σ', row: 1}, ...bes.map(x => ({x, label: 'BE', color: 'var(--accent)', row: 2}))], label: 'Payoff'});
  } else $('#obChart').innerHTML = '<p class="muted">Add a leg or pick a strategy above.</p>';
  const redraw = () => drawBuilder(o);
  box.querySelectorAll('[data-pre]').forEach(b => b.onclick = () => { obPreset(b.dataset.pre); redraw(); });
  $('#obAdd').onclick = () => { OB.legs.push(obLeg(0, 'CE', t0.atm ?? S0, 1)); redraw(); };
  $('#obClear').onclick = () => { OB.legs = []; redraw(); };
  $('#obT').oninput = e => { OB.tgt = first ? +e.target.value / first : 0; redraw(); };
  $('#obIV').onchange = e => { OB.ivShift = +e.target.value / 100; redraw(); };
  box.querySelectorAll('[data-osp]').forEach(b => b.onclick = () => { OB.span = +b.dataset.osp; redraw(); });
  box.querySelectorAll('tr[data-leg] [data-f]').forEach(el => {
    const i = +el.closest('tr').dataset.leg, l = OB.legs[i], f = el.dataset.f;
    const ev = el.tagName === 'BUTTON' ? 'onclick' : 'onchange';
    el[ev] = () => {
      if (f === 'on') l.on = el.checked;
      else if (f === 'side') l.side = -l.side;
      else if (f === 'del') OB.legs.splice(i, 1);
      else if (f === 'plus' || f === 'minus') { l.lots = Math.max(1, Math.min(50, l.lots + (f === 'plus' ? 1 : -1))); l.units = l.lots * (T[l.ti].lot || 1); }
      else if (f === 'px') l.px = Math.max(0, +el.value || 0);
      else { const nl = obLeg(f === 'ti' ? +el.value : l.ti, f === 'type' ? el.value : l.type, f === 'k' ? +el.value : l.k, l.side, l.lots); nl.on = l.on; OB.legs[i] = nl; }
      redraw();
    };
  });
}

/* ---------- options page, laid out like the EulerLab terminal's Options tab ----------
   One underlying at a time, a strip of headline numbers, then one view at a time:
   the chain itself, open interest, the smile, max pain, gamma, straddle history, strategy builder. */
/* a line chart over strikes (or any number line), with the same crosshair as the price charts */
function xyChart(box, xs, series, opts = {}) {
  box._xy = [xs, series, opts]; box.className = 'chart-box'; box._v = null;
  const {W, small} = frame(box), H = opts.h || (small ? 220 : 270), L = 8, R = 64, T = 12, B = 26, pw = W - L - R, ph = H - T - B, n = xs.length;
  let lo = Infinity, hi = -Infinity; series.forEach(s => s.v.forEach(v => { if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }));
  if (!Number.isFinite(lo) || n < 2) { box.innerHTML = '<p class="muted">Not enough data for this chart.</p>'; box._geo = null; return; }
  if (opts.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  const pad = (hi - lo) * .08 || 1; lo -= pad; hi += pad;
  const x0 = xs[0], x1 = xs[n - 1], X = x => L + (x - x0) / ((x1 - x0) || 1) * pw, Y = v => T + (hi - v) / (hi - lo) * ph;
  const ticks = niceTicks(lo, hi, 4), yf = opts.yf || (v => fmt(v, 1)), xf = opts.xf || (v => fmt(v, 0));
  const xt = (small ? [0, .5, 1] : [0, .25, .5, .75, 1]).map(f => xs[Math.round(f * (n - 1))]);
  const marks = (opts.marks || []).filter(m => m.x >= x0 && m.x <= x1);
  box.innerHTML = (series.length > 1 ? `<div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '') + `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || 'Chart')}">
    ${ticks.map(v => `<line class="${Math.abs(v) < 1e-9 ? 'gl0' : 'gl'}" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="tk" x="${W - R + 8}" y="${(Y(v) + 4).toFixed(1)}">${yf(v)}</text>`).join('')}
    ${xt.map((x, j) => `<text class="tk" x="${X(x).toFixed(1)}" y="${H - 6}" text-anchor="${j === 0 ? 'start' : j === xt.length - 1 ? 'end' : 'middle'}">${xf(x)}</text>`).join('')}
    ${marks.map(m => `<line x1="${X(m.x).toFixed(1)}" x2="${X(m.x).toFixed(1)}" y1="${T}" y2="${T + ph}" stroke="${m.color || 'var(--muted)'}" stroke-dasharray="4 4"/><text class="tk" x="${(X(m.x) + 4).toFixed(1)}" y="${T + 10 + (m.row || 0) * 13}" style="fill:${m.color || 'var(--muted)'};font-weight:600">${esc(m.label)}</text>`).join('')}
    ${opts.fillFirst ? (() => { const id = 'xy' + (++GID), z = Y(0).toFixed(1), pts = xs.map((x, i) => `${X(x).toFixed(1)},${Y(series[0].v[i]).toFixed(1)}`).join(' '), poly = `${X(x0).toFixed(1)},${z} ${pts} ${X(x1).toFixed(1)},${z}`;
      return `<defs><clipPath id="${id}u"><rect x="0" y="0" width="${W}" height="${z}"/></clipPath><clipPath id="${id}d"><rect x="0" y="${z}" width="${W}" height="${H}"/></clipPath></defs><polygon points="${poly}" fill="var(--up)" opacity=".13" clip-path="url(#${id}u)"/><polygon points="${poly}" fill="var(--down)" opacity=".13" clip-path="url(#${id}d)"/><line class="gl0" x1="${L}" x2="${W - R}" y1="${z}" y2="${z}"/>`; })() : ''}
    ${series.map(s => `<path d="${lineD(s.v, i => X(xs[i]), Y)}" fill="none" stroke="${s.color}" stroke-width="${s.w || 2}" stroke-linejoin="round" stroke-linecap="round"/>`).join('')}
    ${hovHTML(L, T, pw, ph, R, series.length)}</svg><div class="tip"></div>`;
  const svg = box.querySelector('svg'), tip = box.querySelector('.tip');
  box._geo = {W, H, L, pw};
  box._hov = (x, y) => {
    const xv = x0 + (x - L) / pw * (x1 - x0); let i = 0; xs.forEach((v, k) => { if (Math.abs(v - xv) < Math.abs(xs[i] - xv)) i = k; });
    const cx = X(xs[i]), yy = Math.max(T, Math.min(T + ph, y));
    setHov(svg, cx, yy, yf(hi - (yy - T) / ph * (hi - lo)), xf(xs[i]), series.map(s => Number.isFinite(s.v[i]) ? [cx, Y(s.v[i]), s.color] : null));
    tip.innerHTML = `<b>${esc(opts.xname || '')} ${xf(xs[i])}</b>` + series.map(s => Number.isFinite(s.v[i]) ? `<br><i style="background:${s.color}"></i>${esc(s.name)} <b>${(opts.tf || yf)(s.v[i])}</b>` : '').join('');
    tip.style.top = (series.length > 1 ? 30 : 0) + 'px'; placeTip(tip, cx, W);
  };
  box._out = () => { svg.querySelector('.hov').setAttribute('visibility', 'hidden'); tip.style.opacity = 0; };
  chartUX(box);
}
/* one shape for real and sample chains */
function optData(k) {
  const U = k === 'nifty' ? 'NIFTY' : 'BANKNIFTY', R = REAL && REAL.options && REAL.options[U], H = REAL && REAL.optionHistory && REAL.optionHistory[U];
  const c = chain(k);
  if (R && R.ok) {
    const lot = (R.strikes.find(x => x.lot_size) || {}).lot_size || c.lot;
    return {c, real: true, name: c.name, fwd: R.forward, atm: R.atm_strike, expiry: R.expiry, days: R.days_to_expiry, lot, day: R.day, expiries: R.expiries || [],
      rows: R.strikes.map(x => ({k: x.strike, cOI: x.call_oi / lot, pOI: x.put_oi / lot, cIV: x.call_iv, pIV: x.put_iv, cP: x.call_price, pP: x.put_price, cT: x.call_traded, pT: x.put_traded, cV: x.call_volume, pV: x.put_volume,
        cG: {delta: x.call_delta, gamma: x.call_gamma, vega: x.call_vega, theta: x.call_theta}, pG: {delta: x.put_delta, gamma: x.put_gamma, vega: x.put_vega, theta: x.put_theta}})),
      pcr: R.put_call_ratio.by_open_interest, pcrVol: R.put_call_ratio.by_volume,
      pain: R.max_pain ? {k: R.max_pain.strike, curve: R.max_pain.curve} : null,
      gamma: R.gamma ? {flip: R.gamma.flip, total: R.gamma.total, points: R.gamma.points.map(p => [p.strike, p.exposure]), note: R.gamma.convention} : null,
      hist: (H && H.ok && H.points) || []};
  }
  /* sample: price every strike off the sample smile */
  const T = c.days / 365, D = Math.exp(-.065 * T), units = 1e5;
  const rows = c.rows.map(x => { const v = x.iv / 100, cg = greeks(c.spot, x.s, T, v, D, 'CE'), pg = greeks(c.spot, x.s, T, v, D, 'PE');
    return {k: x.s, cOI: x.call * units, pOI: x.put * units, cIV: v, pIV: v, cP: b76(c.spot, x.s, T, v, D, 'CE'), pP: b76(c.spot, x.s, T, v, D, 'PE'), cT: true, pT: true, cG: cg || {}, pG: pg || {}}; });
  const curve = rows.map(X => [X.k, rows.reduce((a, x) => a + x.cOI * c.lot * Math.max(0, X.k - x.k) + x.pOI * c.lot * Math.max(0, x.k - X.k), 0)]);
  return {c, real: false, name: c.name, fwd: c.spot, atm: c.atm, expiry: null, days: c.days, lot: c.lot, day: null, expiries: [], rows, pcr: c.pcr, pcrVol: null,
    pain: {k: c.mp, curve}, gamma: null, hist: c.trend.map((p, i) => ({day: new Date(DATES[N - c.trend.length + i]).toISOString().slice(0, 10), pcr_oi: p}))};
}
Object.assign(optState, {tab: 'chain', range: 10, gk: new Set(['delta'])});
const OTABS = [['chain', 'Chain'], ['oi', 'Open interest'], ['smile', 'Smile'], ['pain', 'Max pain'], ['gamma', 'Gamma'], ['hist', 'Straddle & IV'], ['build', 'Strategy builder']];
const GK = [['delta', 'Δ', 'Delta: price change for a 1 point move in the index', 3], ['gamma', 'Γ', 'Gamma: how fast delta changes', 5], ['vega', 'ν', 'Vega: price change for 1 point of implied volatility', 2], ['theta', 'Θ', 'Theta: price lost per day', 2]];
const lakhC = v => v == null ? '—' : v >= 1e5 ? fmt(v / 1e5, 2) + 'L' : fmt(v / 1e3, 1) + 'k';
function viewOptions() {
  const o = optData(optState.k), atmRow = o.rows.find(r => r.k === o.atm) || {}, atmIv = atmRow.cIV != null && atmRow.pIV != null ? (atmRow.cIV + atmRow.pIV) / 2 : (atmRow.cIV ?? atmRow.pIV);
  const strad = atmRow.cP != null && atmRow.pP != null ? atmRow.cP + atmRow.pP : null;
  const ed = o.expiry ? dayText(o.expiry) : o.c.exp.split(' (')[0];
  const tabs = OTABS.filter(([k]) => k !== 'gamma' || o.gamma);
  if (!tabs.some(([k]) => k === optState.tab)) optState.tab = 'chain';
  const S = [['Forward', fmt(o.fwd, 2), o.real ? 'from put-call parity' : 'spot close'], ['ATM strike', fmt(o.atm, 0), ''], ['Expiry', ed, `${o.days} day${o.days === 1 ? '' : 's'} away`],
    [term('Put-call ratio', 'Put open interest divided by call open interest for this expiry. Above 1 means more puts are open than calls.'), xx(o.pcr, 2), o.pcrVol != null ? 'by volume ' + xx(o.pcrVol, 2) : 'by open interest'],
    [term('Max pain', 'The settlement level at which option writers as a group would pay out the least.'), o.pain ? fmt(o.pain.k, 0) : '—', o.pain ? sgn(o.pain.k - o.fwd, 0) + ' from forward' : ''],
    [term('ATM IV', 'Implied volatility of the at-the-money options, per year.'), atmIv != null ? fmt(atmIv * 100, 1) + '%' : '—', ''],
    [term('Expected move', 'The at-the-money straddle: the size of move, either way, the options price in by expiry. Not a forecast.'), strad != null ? '±' + fmt(strad, 0) : '—', strad != null ? `${fmt(o.fwd - strad, 0)} – ${fmt(o.fwd + strad, 0)}` : '']];
  app.innerHTML = `
  <div class="page-h"><div><h1>Options</h1></div>${segBtns('ok', [['nifty', 'Nifty 50'], ['bank', 'Bank Nifty']], optState.k)}</div>
  <p class="riskbar" role="note"><b>High risk.</b> ${LEGAL.FNO} Futures and options can lose more than you put in. <a href="#disclaimer">Disclaimer</a></p>
  <div class="learn-rel" id="learnRel"></div>
  <section class="card ostrip" data-upd="opt"><dl class="kpi">${S.map(([k, v, s]) => `<div><dt>${k}</dt><dd class="num">${v}</dd>${s ? `<small class="muted">${s}</small>` : ''}</div>`).join('')}</dl></section>
  <div class="otabs">${segBtns('ot', tabs, optState.tab)}</div>
  <div class="grid" id="oView"></div>
  <div class="grid" id="oTools"></div>
  <p class="facts">Options data is shown as market context only, never as a signal.</p>`;
  app.querySelectorAll('[data-ok]').forEach(b => b.onclick = () => { optState.k = b.dataset.ok; viewOptions(); });
  app.querySelectorAll('[data-ot]').forEach(b => b.onclick = () => { optState.tab = b.dataset.ot; app.querySelectorAll('[data-ot]').forEach(x => x.setAttribute('aria-pressed', x === b)); optView(o); });
  optView(o);
}
function optView(o) {
  const box = $('#oView'), t = optState.tab, tools = $('#oTools'); tools.innerHTML = '';
  const near = rows => { if (!optState.range) return rows; const i = rows.findIndex(r => (r.k ?? r[0]) === o.atm); return i < 0 ? rows : rows.slice(Math.max(0, i - optState.range), i + optState.range + 1); };
  const card = (title, body, cls = 'c12', extra = '') => `<section class="card ${cls}" data-upd="opt"><div class="card-h"><h2>${title}</h2>${extra}</div>${body}</section>`;
  const rangeBtns = segBtns('or', [[5, '±5'], [10, '±10'], [0, 'All']], optState.range);
  if (t === 'chain') {
    const rows = near(o.rows), act = GK.filter(g => optState.gk.has(g[0])), mx = Math.max(1, ...rows.flatMap(r => [r.cOI || 0, r.pOI || 0]));
    const gcell = (g, side, r) => { const v = (side === 'c' ? r.cG : r.pG)[g[0]]; return `<td class="g ${(side === 'c' ? r.cT : r.pT) ? '' : 'untraded'}">${v == null ? '—' : v.toFixed(g[3])}</td>`; };
    const oiCell = (v, side, traded) => `<td class="oi ${side} ${traded ? '' : 'untraded'}"><i style="width:${((v || 0) / mx * 100).toFixed(1)}%"></i><span>${lakhC(v)}</span></td>`;
    box.innerHTML = card(`${fmt(rows.length, 0)} strikes${optState.range ? ` <span class="muted" style="font-weight:400;font-size:13px">of ${o.rows.length}</span>` : ''}`, `
      <div class="tbl-wrap"><table class="chain"><thead><tr><th colspan="${3 + act.length}" class="side c">Calls</th><th></th><th colspan="${3 + act.length}" class="side p">Puts</th></tr>
      <tr><th>OI</th><th class="ivc">IV</th>${act.map(g => `<th class="g" data-tip="${esc(g[2])}" aria-label="${esc(g[2])}">${g[1]}</th>`).join('')}<th>Price</th><th class="k">Strike</th><th>Price</th>${[...act].reverse().map(g => `<th class="g" data-tip="${esc(g[2])}" aria-label="${esc(g[2])}">${g[1]}</th>`).join('')}<th class="ivc">IV</th><th>OI</th></tr></thead>
      <tbody>${rows.map(r => `<tr class="${r.k === o.atm ? 'atm' : ''}">${oiCell(r.cOI, 'c', r.cT)}<td class="ivc ${r.cT ? '' : 'untraded'}${r.k < o.fwd ? ' itm' : ''}">${r.cIV == null ? '—' : pc(r.cIV * 100)}</td>${act.map(g => gcell(g, 'c', r)).join('')}<td class="px${r.cT ? '' : ' untraded'}${r.k < o.fwd ? ' itm' : ''}">${nar(rs(r.cP), r.cP)}</td>
        <td class="k">${fmt(r.k, 0)}</td><td class="px${r.pT ? '' : ' untraded'}${r.k > o.fwd ? ' itm' : ''}">${nar(rs(r.pP), r.pP)}</td>${[...act].reverse().map(g => gcell(g, 'p', r)).join('')}<td class="ivc ${r.pT ? '' : 'untraded'}${r.k > o.fwd ? ' itm' : ''}">${r.pIV == null ? '—' : pc(r.pIV * 100)}</td>${oiCell(r.pOI, 'p', r.pT)}</tr>`).join('')}</tbody></table></div>
      <div class="chain-k"><span><i class="itm"></i>In the money</span><span><i class="atm"></i>At the money</span>${o.real ? '<span class="untraded">Dimmed: no trade today, settlement price</span>' : ''}<span>OI in contracts (L = lakh)</span></div>`, 'c12',
      `<div class="chain-tools">${segBtns('og', GK.map(g => [g[0], g[1]]), '')}${rangeBtns}</div>`);
    box.querySelectorAll('[data-og]').forEach(b => { b.setAttribute('aria-pressed', optState.gk.has(b.dataset.og)); b.dataset.tip = GK.find(g => g[0] === b.dataset.og)[2]; b.setAttribute('aria-label', b.dataset.tip); b.onclick = () => { optState.gk.has(b.dataset.og) ? optState.gk.delete(b.dataset.og) : optState.gk.add(b.dataset.og); optView(o); }; });
  } else if (t === 'oi') {
    const rows = near(o.rows), tc = o.rows.reduce((a, r) => a + (r.cOI || 0), 0), tp = o.rows.reduce((a, r) => a + (r.pOI || 0), 0);
    const topC = [...o.rows].sort((a, b) => (b.cOI || 0) - (a.cOI || 0))[0], topP = [...o.rows].sort((a, b) => (b.pOI || 0) - (a.pOI || 0))[0];
    box.innerHTML = card('Open interest by strike', `<div id="oOI"></div><dl class="kpi" style="margin-top:12px"><div><dt>Total call OI</dt><dd class="num">${lakhC(tc)}</dd></div><div><dt>Total put OI</dt><dd class="num">${lakhC(tp)}</dd></div><div><dt>Biggest call wall</dt><dd class="num">${fmt(topC.k, 0)}</dd></div><div><dt>Biggest put wall</dt><dd class="num">${fmt(topP.k, 0)}</dd></div></dl>`, 'c12', `<div class="chain-tools"><div class="keys"><span><i style="background:#C0612B"></i>Calls</span><span><i style="background:#2E8B6E"></i>Puts</span></div>${rangeBtns}</div>`)
      + card('Put-call ratio by day', '<div id="oPCR"></div>', 'c6') + card(term('FII index futures', 'Share of foreign institutions’ index futures that are long. Below 50 means more shorts than longs.') + ' long vs short', '<div id="oFII"></div>', 'c6');
    barChart($('#oOI'), rows.map(r => ({label: fmt(r.k, 0), a: (r.cOI || 0) / 1e5, b: (r.pOI || 0) / 1e5})), {group: true, colors: ['#C0612B', '#2E8B6E'], names: ['Calls', 'Puts'], dp: 2, suf: 'L', h: 260, marker: fmt(o.atm, 0), markerLabel: 'ATM ' + fmt(o.atm, 0), label: 'Open interest by strike'});
    const ph = o.hist.filter(p => p.pcr_oi != null);
    barChart($('#oPCR'), ph.map(p => ({label: dlabel(Date.parse(p.day + 'T00:00:00Z')), v: p.pcr_oi - 1, color: p.pcr_oi >= 1 ? '#2E8B6E' : '#C0612B'})), {dp: 2, tip: r => 'PCR <b>' + fmt(r.v + 1, 2) + '</b>', label: 'Put-call ratio minus one'});
    barChart($('#oFII'), fiiFut().map(([d, l]) => ({label: d, a: l, b: 100 - l})), {group: true, colors: ['#2E8B6E', '#C0612B'], names: ['Long', 'Short'], suf: '%', h: 200, label: 'FII long and short share'});
  } else if (t === 'smile') {
    const rows = near(o.rows);
    box.innerHTML = card('Implied volatility by strike', '<div id="oSmile"></div>', 'c12', rangeBtns);
    xyChart($('#oSmile'), rows.map(r => r.k), [{name: 'Calls', color: '#C0612B', v: rows.map(r => r.cIV == null ? NaN : r.cIV * 100)}, {name: 'Puts', color: '#2E8B6E', v: rows.map(r => r.pIV == null ? NaN : r.pIV * 100)}],
      {yf: v => fmt(v, 1) + '%', xname: 'Strike', marks: [{x: o.atm, label: 'ATM'}], label: 'Volatility smile'});
  } else if (t === 'pain') {
    const cv = near(o.pain ? o.pain.curve : []);
    box.innerHTML = card(term('Writer payout by settlement', 'What option writers would owe buyers if the index settled at each level. The lowest point is max pain.'), '<div id="oPain"></div>', 'c12', rangeBtns);
    xyChart($('#oPain'), cv.map(p => p[0]), [{name: 'Payout', color: '#2B5CA6', v: cv.map(p => p[1] / 1e7)}], {yf: v => '₹' + fmt(v, 0) + ' cr', xname: 'Settle at', marks: [{x: o.pain.k, label: 'Max pain ' + fmt(o.pain.k, 0), color: 'var(--accent)'}, {x: o.fwd, label: 'Forward', row: 1}], label: 'Writer payout by settlement level'});
  } else if (t === 'gamma') {
    const pts = near(o.gamma.points);
    box.innerHTML = card(term('Gamma exposure by strike', 'Dealer gamma by strike, assuming dealers are long calls and short puts (bhavcopy cannot show who holds what). Positive gamma tends to damp moves, negative to amplify them.'), `<div id="oGam"></div><dl class="kpi" style="margin-top:12px"><div><dt>Net gamma</dt><dd class="num ${tone(o.gamma.total)}">${o.gamma.total >= 0 ? 'Positive' : 'Negative'}</dd></div><div><dt>Gamma flip</dt><dd class="num">${na(o.gamma.flip, 0)}</dd></div></dl>`, 'c12', rangeBtns);
    barChart($('#oGam'), pts.map(([k, e]) => ({label: fmt(k, 0), v: e / 1e7, color: e >= 0 ? '#2E8B6E' : '#C0612B'})), {dp: 0, suf: ' cr', marker: fmt(o.atm, 0), markerLabel: 'ATM', label: 'Gamma exposure by strike'});
  } else if (t === 'hist') {
    const H = o.hist.filter(p => p.atm_iv != null || p.straddle != null);
    box.innerHTML = H.length < 2 ? card('Straddle and implied volatility', '<p class="muted">Needs a few sessions of history.</p>') : card('ATM implied volatility, by day', '<div id="oIVh"></div>', 'c6') + card('ATM straddle price, by day', '<div id="oStr"></div>', 'c6');
    if (H.length >= 2) {
      const n = Math.max(2, N - DATES.findIndex(d => d >= Date.parse(H[0].day + 'T00:00:00Z')));
      multiChart($('#oIVh'), [{name: 'ATM IV', color: '#8A4FB0', vals: alignSeries(H.map(p => p.day), H.map(p => p.atm_iv == null ? null : p.atm_iv * 100))}], n, {suf: '%', dp: 0, tdp: 1, label: 'ATM implied volatility'});
      multiChart($('#oStr'), [{name: 'Straddle', color: '#2B5CA6', vals: alignSeries(H.map(p => p.day), H.map(p => p.straddle))}], n, {dp: 0, tdp: 1, label: 'ATM straddle price'});
    }
  } else if (t === 'build') {
    viewBuilder(o);
  }
  box.querySelectorAll('[data-or]').forEach(b => b.onclick = () => { optState.range = +b.dataset.or; optView(o); });
}

/* ---------- daily brief ---------- */
function viewBrief() {
  const A = analytics(), secs = [...SEC].sort((a, b) => b.r.d1 - a.r.d1), top = secs.slice(0, 3), bot = secs.slice(-3).reverse();
  const n50 = STOCKS.filter(s => s.n50).sort((a, b) => b.chg - a.chg), oc = chain('nifty'), b = MKT.breadth, f = MKT.flows[9];
  const f10 = MKT.flows.reduce((a, r) => a + r[1], 0), nif = IDX.nifty, m200 = A.ma200[N - 1];
  const sl = s => `<a href="#stock-${s.slug}">${esc(s.name)}</a> (${sgn(s.chg, 1, '%')})`;
  app.innerHTML = `
  <div class="brief-wrap">
  <article class="brief card">
    <span class="eyebrow">Market brief · ${MKT.date} · 3 min read</span>
    <h1>${esc(MKT.verdict[0])}<span class="hl">${esc(MKT.verdict[1])}</span>${esc(MKT.verdict[2])}</h1>
    <h2>The day in 60 seconds</h2>
    <ul class="bullets">
      <li>The Nifty 50 closed at <b>${fmt(nif.v)}</b>, ${nif.c >= 0 ? 'up' : 'down'} ${fmt(Math.abs(nif.c), 2)}%. Bank Nifty did better, ${sgn(IDX.bank.c, 2, '%')}.</li>
      <li><b>${esc(top[0].name)}</b> led the sectors at ${sgn(top[0].r.d1, 2, '%')}; <b>${esc(bot[0].name)}</b> was weakest at ${sgn(bot[0].r.d1, 2, '%')}.</li>
      <li>${fmt(b.adv, 0)} stocks rose and ${fmt(b.dec, 0)} fell, an advance-decline ratio of ${(b.adv / b.dec).toFixed(2)}.</li>
      <li>FIIs bought a net <b>₹${fmt(f[1], 0)} crore</b> and DIIs ₹${fmt(f[2], 0)} crore in the cash market.</li>
      <li>India VIX fell ${fmt(Math.abs(IDX.vix.c), 1)}% to ${fmt(IDX.vix.v, 2)}, so traders are pricing in calmer days ahead.</li>
    </ul>
    <h2>How the indices moved</h2>
    <div class="tbl-wrap"><table><thead><tr><th>Index</th><th>Close</th><th>Change</th><th>1 month</th><th>1 year</th></tr></thead><tbody>${MKT.indices.filter(x => !x.neutral).map(x => `<tr><td>${esc(x.name)}</td><td>${fmt(x.v)}</td><td class="${tone(x.c)}">${sgn(x.c, 2, '%')}</td><td class="${tone(ret(x.p, 21))}">${sgn(ret(x.p, 21), 1, '%')}</td><td class="${tone(x.r1y)}">${sgn(ret(x.p, 250), 1, '%')}</td></tr>`).join('')}</tbody></table></div>
    <p>Mid and small caps outran the large caps for a second day. ${Number.isFinite(m200) ? `The Nifty is ${sgn((nif.v / m200 - 1) * 100, 1, '%')} from its 200-day average, which keeps the longer trend pointing ${nif.v > m200 ? 'up' : 'down'}.` : ''}</p>
    <h2>Sectors</h2>
    <p>${top.map(s => `<b>${esc(s.name)}</b> (${sgn(s.r.d1, 2, '%')})`).join(', ')} were the strongest sectors. ${bot.map(s => `<b>${esc(s.name)}</b> (${sgn(s.r.d1, 2, '%')})`).join(', ')} lagged. Over the past month ${esc([...SEC].sort((a, c) => c.r.m1 - a.r.m1)[0].name)} has gained the most, ${sgn([...SEC].sort((a, c) => c.r.m1 - a.r.m1)[0].r.m1, 1, '%')}. <a href="#sectors">See the full sector analysis</a>.</p>
    <p>In the Nifty 50, the biggest gainers were ${n50.slice(0, 3).map(sl).join(', ')}. The biggest fallers were ${n50.slice(-3).reverse().map(sl).join(', ')}.</p>
    <h2>Money flows</h2>
    <p>FIIs bought for a third straight session${f10 >= 0 ? '. Over the last 10 sessions they are net buyers of' : ', but over the last 10 sessions they are still net sellers of'} ₹${fmt(Math.abs(f10), 0)} crore, and for November so far ${MKT.mtd.fii >= 0 ? 'buyers' : 'sellers'} of ₹${fmt(Math.abs(MKT.mtd.fii), 0)} crore. Domestic institutions have bought ₹${fmt(MKT.mtd.dii, 0)} crore this month.</p>
    <h2>Under the surface</h2>
    <p>${b.hi} stocks hit a new 52-week high against ${b.lo} at a new low. ${fmt(b.a200, 1)}% of Nifty 500 stocks are above their 200-day average, up from ${fmt(b.a200p, 1)}% yesterday. <a href="#market">See market breadth charts</a>.</p>
    <h2>Options context</h2>
    <p>The Nifty put-call ratio is ${fmt(oc.pcr, 2)}. The largest call open interest sits at ${fmt([...oc.rows].sort((a, c) => c.call - a.call)[0].s, 0)} and the largest put open interest at ${fmt([...oc.rows].sort((a, c) => c.put - a.put)[0].s, 0)} for the ${oc.exp.split(' (')[0]} expiry. <a href="#options">See options data</a>.</p>
    <h2>Coming up</h2>
    <p>Quarterly results from ${['bharatforg', 'ashokley', 'glandpharma'].map(k => `<a href="#stock-${k}">${esc(BY[k].name)}</a>`).join(', ')} on Monday, and Nifty weekly options expire on Tuesday 24 November.</p>
    <p class="facts" style="margin-top:22px">This brief describes what happened. It is not a recommendation to buy or sell anything. All numbers are sample data.</p>
  </article>
  <aside class="card archive"><h3>Earlier briefs</h3><ul>${[['Thu 19 Nov', 'FIIs turn buyers as banks lead a late recovery'], ['Wed 18 Nov', 'IT drags while metals extend their run'], ['Tue 17 Nov', 'Quiet expiry day, breadth slightly negative'], ['Mon 16 Nov', 'Nifty holds 25,800 as VIX eases']].map(([d, t]) => `<li><span class="muted">${d}</span>${t}</li>`).join('')}</ul><p class="note">The archive opens on the live site.</p></aside>
  </div>`;
}

/* ---------- search ---------- */
function initSearch() {
  const inp = $('#q'), list = $('#sugg'); let items = [], sel = -1;
  const close = () => { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); sel = -1; };
  const render = () => {
    const q = inp.value.trim().toLowerCase(); if (!q) return close();
    items = (SCR_ALL || STOCKS).filter(s => s.name.toLowerCase().includes(q) || s.sym.toLowerCase().startsWith(q)).sort((a, b) => (b.sym.toLowerCase() === q) - (a.sym.toLowerCase() === q) || (b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)) || ((b.mcap ?? b.to ?? 0) - (a.mcap ?? a.to ?? 0))).slice(0, 7);
    list.innerHTML = items.length ? items.map((s, i) => `<li role="option" id="o${i}" aria-selected="${i === sel}" data-i="${i}"><span class="s-name">${esc(s.name)}</span><span class="s-meta">${esc(s.sym)} · ${esc(s.sector)}</span><span class="s-px num">₹${fmt(s.price)}<br><span class="${tone(s.chg)}">${sgn(s.chg, 2, '%')}</span></span></li>`).join('') : `<li class="empty">No company matches "${esc(inp.value)}"</li>`;
    list.hidden = false; inp.setAttribute('aria-expanded', 'true');
  };
  const go = i => { const s = items[i]; if (!s) return; inp.value = ''; close(); inp.blur(); location.hash = coHref(s).slice(1); };
  inp.addEventListener('focus', () => { if (SCR_ALL) loadCo(); });
  inp.addEventListener('input', () => { sel = -1; render(); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, items.length - 1); render(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); render(); e.preventDefault(); }
    else if (e.key === 'Enter') go(sel < 0 ? 0 : sel);
    else if (e.key === 'Escape') { close(); inp.blur(); }
  });
  list.addEventListener('pointerdown', e => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); go(+li.dataset.i); } });
  inp.addEventListener('blur', () => setTimeout(close, 120));
  document.addEventListener('keydown', e => { if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') { e.preventDefault(); inp.focus(); } });
}

/* ---------- router ---------- */
/* ---------- protected data API (simulated) ----------
   In production every view calls the edge API with a short-lived session token.
   Answers are view-sized, cached at the edge for 30-60 s, and limited per token. */
const RATE_MSG = '<b>Slow down a little.</b> You have made a lot of requests in the last minute. Wait a few seconds and try again. This limit stops automated copying; normal reading never reaches it.';
const API = (() => {
  const LIMIT = 120, cache = new Map(); let tok = null, exp = 0, used = 0, win = Date.now(), last = '', lastCached = false, stream = '';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const session = () => { if (!tok || Date.now() > exp) { tok = 'mm_' + Math.random().toString(36).slice(2, 10); exp = Date.now() + 10 * 60e3; } };
  const count = () => { if (Date.now() - win > 60e3) { win = Date.now(); used = 0; } used++; if (used > LIMIT) { const e = new Error('rate'); e.rate = true; throw e; } };
  function badge() {
    const el = document.getElementById('apiBadge'); if (!el) return;
    const left = Math.max(1, Math.round((exp - Date.now()) / 60e3));
    el.innerHTML = `<span><i class="lock"></i><b>Protected data API</b></span><span>${used} of ${LIMIT} requests this minute</span><span>session token renews in ${left} min</span>${last ? `<span>last: <code>${esc(last)}</code>${lastCached ? ' from edge cache' : ''}</span>` : ''}${stream ? `<span>live stream: <code>${esc(stream)}</code></span>` : ''}`;
  }
  async function get(path) { session(); last = path; const hit = cache.get(path); if (hit && Date.now() - hit < 45e3) { lastCached = true; badge(); return; } count(); lastCached = false; badge(); await sleep(20 + Math.random() * 40); cache.set(path, Date.now()); }
  function page(rows, n) { session(); count(); last = '/v1/screener?page=' + (scr.page + 1) + '&limit=' + Math.min(n, 50); lastCached = false; badge(); return rows.slice(0, Math.min(n, 50)); }
  const prefetch = path => { if (!cache.has(path)) get(path).catch(() => {}); };
  const setStream = s => { stream = s; badge(); };
  return {get, page, prefetch, badge, setStream};
})();
const pathFor = h => '/v1/' + (h.startsWith('stock-') ? 'company/' + h.slice(6) : h);
const skeleton = () => `<div class="skel-wrap"><div class="skel" style="height:38px;width:40%"></div><div class="skel" style="height:220px"></div><div class="skel" style="height:160px"></div></div>`;
let routeSeq = 0;
/* Demo numbers are for working on this computer only (owner, 2026-11-28): the public site never shows them.
   Without real data it says so instead. */
const DEMO_OK = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const NO_DATA = '<section class="card nodata"><h1>Market data is temporarily unavailable</h1><p>We could not load today\u2019s figures. Please try again in a few minutes. Lessons and the disclaimer still work: <a href="#learn">Learn</a> · <a href="#disclaimer">Disclaimer</a></p></section>';
if (REAL) { const b = document.querySelector('.nav a[data-v="brief"]'); if (b) b.remove(); }  // the brief is still sample text
/* weekdays (NSE holidays aside) between the data's close and the latest close that should exist by now */
function missedSessions(asOf) {
  if (!asOf) return 0;
  const p = {}; new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(new Date()).forEach(x => { p[x.type] = x.value; });
  let d = Date.UTC(+p.year, +p.month - 1, +p.day);
  const wk = t => { const w = new Date(t).getUTCDay(); return w > 0 && w < 6; };
  if (!(wk(d) && +p.hour * 60 + +p.minute >= 20 * 60)) { d -= 864e5; while (!wk(d)) d -= 864e5; }  // today's files land after about 8 PM IST
  let n = 0;
  for (let t = Date.parse(asOf + 'T00:00:00Z') + 864e5; t <= d; t += 864e5) if (wk(t)) n++;
  return n;
}
function staleNote() {
  const asOf = REAL && REAL.meta && REAL.meta.as_of, n = missedSessions(asOf);
  if (!n) return '';
  return `<p class="stalebar" role="status"><b>These figures are from the close on ${dayLong(asOf)}.</b> Newer NSE data has not reached us yet (${n} trading day${n > 1 ? 's' : ''} behind, NSE holidays aside), so this is not today\u2019s market.</p>`;
}
async function route() {
  const h = location.hash.slice(1) || 'home', seq = ++routeSeq;
  const isLearn = h === 'learn' || h.startsWith('learn/');
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.v === (h.startsWith('stock-') ? 'stocks' : isLearn ? 'learn' : h)));
  if (LEGAL.isLegal(h)) { LEGAL.view(app, h); window.scrollTo(0, 0); return; }
  if (h === 'brief' && REAL) { location.replace('#home'); return; }
  if (!REAL && !DEMO_OK && !isLearn) { app.innerHTML = NO_DATA; window.scrollTo(0, 0); return; }  // disclaimer, privacy, terms, contact: static text
  if (isLearn) {  // lessons come from /v1/learn/*, not the market data API
    try { await LEARN.view(app, h); } catch (e) { if (seq === routeSeq) app.innerHTML = '<div class="card empty-learn">Could not load lessons. Please try again.</div>'; }
    if (seq !== routeSeq) return;
    window.scrollTo(0, 0); updateStream(); return;
  }
  const slow = setTimeout(() => { if (seq === routeSeq) app.innerHTML = skeleton(); }, 150);
  try { await API.get(pathFor(h)); } catch (e) { clearTimeout(slow); app.innerHTML = `<div class="card">${RATE_MSG}</div>`; return; }
  clearTimeout(slow); if (seq !== routeSeq) return;
  if (h.startsWith('stock-')) viewCompany(h.slice(6));
  else if (h === 'stocks') viewStocks();
  else if (h === 'market') viewMarket();
  else if (h === 'sectors') viewSectors();
  else if (h === 'options') viewOptions();
  else if (h === 'brief' && !REAL) viewBrief();  // the brief is still sample text: hidden on real data
  else viewHome();
  app.insertAdjacentHTML('afterbegin', staleNote());
  const rel = document.getElementById('learnRel');
  if (rel) LEARN.mountRelated(rel, [h === 'sectors' ? 'sectors' : h === 'options' ? 'options' : 'market']);
  window.scrollTo(0, 0);
  const rr = h.startsWith('stock-') && SCR_ALL ? realRow(BY[h.slice(6)] ? BY[h.slice(6)].sym : decodeURIComponent(h.slice(6))) : null;
  document.title = rr ? rr.name + ' \u00b7 InsideMarket' : h.startsWith('stock-') && BY[h.slice(6)] ? BY[h.slice(6)].name + ' \u00b7 InsideMarket' : 'InsideMarket Pulse';
  updateStream();
}
/* prefetch a page's data when the pointer rests on its link, so the click feels instant */
document.addEventListener('pointerover', e => { const a = e.target.closest && e.target.closest('a[href^="#"]'); if (a && a.getAttribute('href').length > 1 && !a.getAttribute('href').startsWith('#learn')) API.prefetch(pathFor(a.getAttribute('href').slice(1))); });

/* ---------- live market-hours preview ---------- */
const LIVE = {on: false, timer: null, clock: null, last: 0};
/* ---------- "Last updated" stamps on every page and card ---------- */
const UPD = (() => {
  if (!(REAL && REAL.meta)) return {px: 'Fri 20 Nov 2026, 6:05 PM', flows: 'Fri 20 Nov 2026, 7:30 PM', opt: 'Fri 20 Nov 2026, 6:20 PM', fil: 'Thu 19 Nov 2026, 9:10 PM', brief: 'Fri 20 Nov 2026, 8:00 PM', sec: 'Fri 20 Nov 2026, 6:05 PM'};
  const t = timeText(REAL.meta.updated_at);
  return {px: SRC.px ? t : null, flows: SRC.flows ? t : null, opt: SRC.opt ? t : null, fil: null, brief: null, sec: SRC.sec ? t : null};
})();
const istNow = () => { const o = {}; new Intl.DateTimeFormat('en-IN', {timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true}).formatToParts(new Date()).forEach(x => { o[x.type] = x.value; }); return `${o.weekday} ${o.day} ${o.month} ${o.year}, ${o.hour}:${o.minute}:${o.second} ${o.dayPeriod.toUpperCase()}`; };
const AS_OF = REAL && REAL.meta && REAL.meta.as_of;
const shortDay = iso => dlabel(Date.parse(iso + 'T00:00:00Z'), true);
const UPD_DAY = AS_OF ? shortDay(AS_OF) : '20 Nov 2026';
/* the trade date behind each kind of card; a card is stamped only when its date is not the page's */
const KDAY = (() => {
  if (!AS_OF) return {};
  const fl = REAL.flows && REAL.flows.available && REAL.flows.series && REAL.flows.series.days, op = REAL.options && REAL.options.NIFTY && REAL.options.NIFTY.ok && REAL.options.NIFTY.day;
  return {px: AS_OF, sec: AS_OF, flows: fl && fl.length ? fl[fl.length - 1] : AS_OF, opt: op || AS_OF};
})();
const updText = k => LIVE.on && k === 'px' ? 'Last updated ' + istNow() + ' IST' : !UPD[k] ? 'Sample data · not connected to a real source yet' : 'Updated ' + (KDAY[k] ? shortDay(KDAY[k]) : UPD_DAY);
const cardNeedsStamp = k => !UPD[k] || (KDAY[k] && KDAY[k] !== AS_OF);
function updKind(el) {
  if (el.dataset.upd) return el.dataset.upd;
  const t = (el.querySelector('h1,h2,h3') || el).textContent.toLowerCase(), h = location.hash.slice(1) || 'home';
  if (h === 'brief') return 'brief';
  if (/fii|dii|money flow/.test(t)) return 'flows';
  if (/option|open interest|put-call|volatility smile|max pain|payoff|greeks|expected move|straddle/.test(t) || h === 'options') return 'opt';
  if (/results|profit|shareholding|key numbers|peer|financial|calendar|delivery over/.test(t)) return 'fil';
  if (/sector|rotation/.test(t) || h === 'sectors') return 'sec';
  return 'px';
}
const updHTML = k => `<div class="upd${UPD[k] || LIVE.on ? '' : ' smp'}" data-k="${k}"><time>${updText(k)}</time></div>`;
let stamping = false;
function stampAll() {
  if (stamping) return;
  const hh = location.hash.slice(1);
  if (hh === 'learn' || hh.startsWith('learn/') || LEGAL.isLegal(hh)) return;  // lessons and legal pages carry no market-data stamps
  stamping = true;
  /* one stamp per page, next to its heading (Home: under the index tiles) */
  const pageK = (location.hash.slice(1) || 'home') === 'options' ? 'opt' : 'px';
  if (!app.querySelector('.upd-page')) {
    const host = app.querySelector('.page-h > div:first-child') || app.querySelector('.co-head > div:first-child');
    const tiles = app.querySelector('.tiles');
    const html = `<div class="upd upd-page${UPD[pageK] || LIVE.on ? '' : ' smp'}" data-k="${pageK}"><time>${updText(pageK)}</time></div>`;
    if (host) host.insertAdjacentHTML('beforeend', html); else if (tiles) tiles.insertAdjacentHTML('afterend', html);
  }
  /* cards only where their date differs from the page's, or they carry their own note, or they are still sample */
  app.querySelectorAll('.card:not(.ex):not(.cta-card):not(.filters):not(.rg):not(.archive):not([data-upd="none"])').forEach(c => {
    if (c.querySelector(':scope > .upd, :scope > .card-h .upd, :scope > .upd-top')) return;
    const note = c.dataset.updNote, k = updKind(c);
    if (!note && !cardNeedsStamp(k)) return;
    const html = note ? `<div class="upd" data-note="1"><time>${esc(note)}</time></div>` : updHTML(k);
    const head = c.querySelector(':scope > .card-h > div') || c.querySelector(':scope > .card-h');
    if (head) head.insertAdjacentHTML('beforeend', html);
    else c.insertAdjacentHTML('afterbegin', html.replace('class="upd', 'class="upd upd-top'));
  });
  stackLabels(app);
  stamping = false;
}
function refreshStamps() { document.querySelectorAll('.upd[data-k]:not([data-note]) time').forEach(t => { t.textContent = updText(t.parentElement.dataset.k); }); }
new MutationObserver(() => { if (!stamping) queueMicrotask(stampAll); }).observe(app, {childList: true, subtree: true});

const PREV = {}; MKT.indices.forEach(x => { PREV[x.k] = x.v / (1 + x.c / 100); }); STOCKS.forEach(s => { s.prev = s.price / (1 + s.chg / 100); });
function updateStream() {
  const h = location.hash.slice(1) || 'home';
  if (!LIVE.on) return API.setStream('');
  const n = h.startsWith('stock-') ? 1 : h === 'home' ? MKT.indices.length + 6 : 0;
  API.setStream(n ? `/v1/live?symbols=${n} on screen, every 5 s` : 'paused (nothing live on this page)');
}
function flash(el, dir) { if (!el) return; el.classList.remove('fl-up', 'fl-down'); void el.offsetWidth; el.classList.add(dir > 0 ? 'fl-up' : 'fl-down'); }
function liveTick() {
  const r = Math.random;
  MKT.indices.forEach(x => { const old = x.v; x.v = Math.round(x.v * (1 + (r() - .49) * (x.neutral ? .006 : .0012)) * 100) / 100; x.c = (x.v / PREV[x.k] - 1) * 100; x.p[N - 1] = x.v; x._d = x.v - old; });
  STOCKS.forEach(s => { if (r() < .6) { s.price = Math.max(1, Math.round(s.price * (1 + (r() - .49) * .004) * 20) / 20); s.chg = (s.price / s.prev - 1) * 100; s.p[N - 1] = s.price; } });
  LIVE.last = Date.now(); paintStatus(); refreshStamps();
  const t = $('#tiles'); if (t) { t.innerHTML = tilesHTML(); MKT.indices.forEach(x => { if (x._d) flash(t.querySelector(`[data-k="${x.k}"] .v`), x._d); }); }
  const b = $('#bigIdx'); if (b) { const ix = IDX[state.idx]; b.innerHTML = bigIdxHTML(ix); flash(b.querySelector('.v'), ix._d); }
  const m = $('#moversList'); if (m) m.innerHTML = moversHTML();
  const cp = $('#coPrice'); if (cp) { const s = BY[cp.dataset.slug], old = cp.querySelector('.v').textContent; cp.innerHTML = coPriceHTML(s); if (old !== cp.querySelector('.v').textContent) flash(cp.querySelector('.v'), s.chg); }
}
function paintStatus() {
  const st = $('#mstat'), nx = $('#mnext'); if (!st) return;
  if (LIVE.on) { const ago = Math.max(0, Math.round((Date.now() - LIVE.last) / 1000)); st.innerHTML = `<i class="dot on"></i><b>Market open</b> \u00b7 prices 15 minutes delayed`; nx.textContent = `Updated ${ago < 2 ? 'just now' : ago + ' s ago'}`; }
  else { st.innerHTML = `<i class="dot"></i><b>Market closed</b> \u00b7 end-of-day data for ${MKT.date} \u00b7 last updated ${REAL ? timeText(REAL.meta.updated_at).split(', ')[1] : '6:05 PM'} IST`; nx.textContent = 'Next update tonight after 7 PM IST'; }
}
function setLive(on) {
  LIVE.on = on; const b = $('#liveBtn'); if (b) b.setAttribute('aria-pressed', on); if (b) b.textContent = on ? 'Back to end of day' : 'Preview market hours';
  clearInterval(LIVE.timer); clearInterval(LIVE.clock);
  if (on) { LIVE.last = Date.now(); LIVE.timer = setInterval(liveTick, 5000); LIVE.clock = setInterval(paintStatus, 1000); }
  paintStatus(); updateStream(); refreshStamps();
  const cp = $('#coPrice'); if (cp) cp.innerHTML = coPriceHTML(BY[cp.dataset.slug]);
}
window.addEventListener('hashchange', route);
if (REAL) { const b = document.querySelector('.nav a[data-v="brief"]'); if (b) b.remove(); if (location.hash === '#brief') location.hash = 'home'; }
/* one tooltip for every chart element that carries data-tip */
const GT = document.createElement('div'); GT.className = 'gtip'; GT.setAttribute('role', 'tooltip'); document.body.appendChild(GT);
let tipEl = null;
const tipAt = (x0, y0, el) => { tipEl = el; GT.innerHTML = el.getAttribute('data-tip'); GT.style.opacity = 1; const w = GT.offsetWidth, h = GT.offsetHeight, x = Math.min(innerWidth - w - 8, Math.max(8, x0 - w / 2)), y = y0 - h - 14 < 8 ? y0 + 18 : y0 - h - 14; GT.style.transform = `translate(${x}px,${y}px)`; };
const tipOff = () => { tipEl = null; GT.style.opacity = 0; };
const tipOf = t => t && t.closest ? t.closest('[data-tip]') : null;
/* mouse: follow the pointer; touch and pen: tap to open, tap again or anywhere else to close */
document.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const el = tipOf(e.target); if (el) tipAt(e.clientX, e.clientY, el); else if (tipEl) tipOff(); }, {passive: true});
document.addEventListener('pointerdown', e => { const el = tipOf(e.target); if (!el) return tipOff(); if (e.pointerType !== 'mouse' && el === tipEl) return tipOff(); tipAt(e.clientX, e.clientY, el); });
document.addEventListener('focusin', e => { const el = tipOf(e.target); if (el && el.classList.contains('term')) { const r = el.getBoundingClientRect(); tipAt(r.left + r.width / 2, r.top, el); } });
document.addEventListener('focusout', e => { if (tipOf(e.target) === tipEl) tipOff(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') tipOff(); });
document.addEventListener('scroll', tipOff, {passive: true});
window.addEventListener('hashchange', tipOff);
function redrawCharts(root = document) { root.querySelectorAll('.chart-box').forEach(b => { if (!b.clientWidth) return; if (b._margs) multiChart(b, ...b._margs); else if (b._bargs) barChart(b, ...b._bargs); else if (b._xy) xyChart(b, ...b._xy); else if (b._rrg) rrgChart(b); else if (b._args) lineChart(b, ...b._args); else if (b._pay) payoffChart(b, ...b._pay); }); }
let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => redrawCharts(), 150); });
initSearch();
route();
})();
