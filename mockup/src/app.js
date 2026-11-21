/* MarketMatrix Pulse mockup. Vanilla JS, no libraries.
   ALL DATA IS SAMPLE DATA, generated deterministically below so the mockup is
   self-contained. In production every number comes from the nightly export,
   pages are pre-rendered at build time, and the screener queries a
   rate-limited service that returns at most 50 rows per request. */
(function () {
'use strict';

/* ---------- utilities ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (x, dp = 2) => Number(x).toLocaleString('en-IN', {minimumFractionDigits: dp, maximumFractionDigits: dp});
const sgn = (x, dp = 2, suf = '') => (x > 0 ? '+' : x < 0 ? '−' : '') + fmt(Math.abs(x), dp) + suf;
const tone = x => x > 0 ? 'up' : x < 0 ? 'down' : 'flat';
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
const capOf = s => s.mcap >= 100000 ? 'Large' : s.mcap >= 30000 ? 'Mid' : 'Small';
const IDX = Object.fromEntries(MKT.indices.map(x => [x.k, Object.assign(x, {p: path(hash(x.k), x.v, x.c, x.r1y, x.vol)})]));

/* ---------- charts ---------- */
function niceTicks(lo, hi, n) {
  const span = hi - lo, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => span / s <= n) || mag * 10;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
  return out;
}
function spark(vals) {
  const W = 200, H = 30, lo = Math.min(...vals), hi = Math.max(...vals), k = (hi - lo) || 1;
  const pts = Array.from(vals, (v, i) => (i * W / (vals.length - 1)).toFixed(1) + ',' + (H - 2 - (v - lo) / k * (H - 4)).toFixed(1));
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="ar" d="M0,${H} L${pts.join(' L')} L${W},${H} Z"/><polyline class="ln" vector-effect="non-scaling-stroke" points="${pts.join(' ')}"/></svg>`;
}
/* interactive line chart: price over a window, crosshair + tooltip on hover/touch */
function lineChart(box, series, days, opts = {}) {
  box._args = [series, days, opts]; const W = Math.max(300, Math.round(box.clientWidth || 720)), H = opts.h || (W < 500 ? 220 : 280), L = 8, R = 62, T = 12, B = 26;
  const vals = Array.from(series.slice(series.length - days)), ds = DATES.slice(N - days);
  const lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = (hi0 - lo0) * .08 || 1;
  const lo = lo0 - pad, hi = hi0 + pad, pw = W - L - R, ph = H - T - B;
  const X = i => L + i * pw / (vals.length - 1), Y = v => T + (hi - v) / (hi - lo) * ph;
  const t = tone(vals[vals.length - 1] - vals[0]);
  box.className = 'chart-box ' + (opts.neutral ? 'n' : t === 'down' ? 'd' : 'u');
  const ticks = niceTicks(lo, hi, 4), dp = hi > 1000 ? 0 : 2;
  const xt = (W < 500 ? [0, .5, 1] : [0, .25, .5, .75, 1]).map(f => Math.round(f * (vals.length - 1)));
  const pts = vals.map((v, i) => X(i).toFixed(1) + ',' + Y(v).toFixed(1));
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || 'Price chart')}">
    ${ticks.map(v => `<line class="gl" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="tk" x="${W - R + 8}" y="${(Y(v) + 4).toFixed(1)}">${fmt(v, dp)}</text>`).join('')}
    ${xt.map((i, j) => `<text class="tk" x="${X(i).toFixed(1)}" y="${H - 6}" text-anchor="${j === 0 ? 'start' : j === xt.length - 1 ? 'end' : 'middle'}">${dlabel(ds[i], days > 300)}</text>`).join('')}
    <path class="ar" d="M${X(0)},${T + ph} L${pts.join(' L')} L${X(vals.length - 1)},${T + ph} Z"/>
    <polyline class="ln" points="${pts.join(' ')}"/>
    <g class="hov" visibility="hidden"><line class="cross" y1="${T}" y2="${T + ph}"/><circle r="4" fill="var(--ink)"/></g>
    <rect x="${L}" y="${T}" width="${pw}" height="${ph}" fill="transparent" class="hit"/></svg><div class="tip"></div>`;
  const svg = box.firstElementChild, g = svg.querySelector('.hov'), tip = box.querySelector('.tip');
  const move = ev => {
    const rc = svg.getBoundingClientRect(), x = (ev.clientX - rc.left) / rc.width * W;
    const i = Math.max(0, Math.min(vals.length - 1, Math.round((x - L) / pw * (vals.length - 1))));
    const cx = X(i), cy = Y(vals[i]);
    g.setAttribute('visibility', 'visible');
    g.firstElementChild.setAttribute('x1', cx); g.firstElementChild.setAttribute('x2', cx);
    g.lastElementChild.setAttribute('cx', cx); g.lastElementChild.setAttribute('cy', cy);
    tip.innerHTML = `${dlabel(ds[i], true)} &nbsp;<b>${opts.pre || ''}${fmt(vals[i], 2)}</b>`;
    tip.style.left = Math.min(Math.max(cx / W * 100, 12), 88) + '%'; tip.style.opacity = 1;
  };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointerleave', () => { g.setAttribute('visibility', 'hidden'); tip.style.opacity = 0; });
}
function flowsChart() {
  const rows = MKT.flows, W = 640, H = 230, L = 52, R = 8, T = 10, B = 28, pw = W - L - R, ph = H - T - B, top = 3000;
  const Y = v => T + (top - v) / (2 * top) * ph, gw = pw / rows.length, bw = gw * .3;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="FII and DII net cash flows, last 10 sessions, rupees crore">`;
  for (let v = -top; v <= top; v += 1000) s += `<line class="${v ? 'gl' : 'gl0'}" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text class="tk" x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${v ? sgn(v, 0) : '0'}</text>`;
  rows.forEach(([d, f, di], i) => {
    const gx = L + i * gw + gw / 2, op = i === rows.length - 1 ? 1 : .55;
    [[f, gx - bw - 1, '#2B5CA6', 'FII'], [di, gx + 1, '#D7A64A', 'DII']].forEach(([v, x, c, k]) => {
      const a = Math.min(Y(0), Y(v)), h = Math.max(Math.abs(Y(v) - Y(0)), 1);
      s += `<rect x="${x.toFixed(1)}" y="${a.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${c}" opacity="${op}"><title>${k} ${d} Nov: ${sgn(v, 0)} cr</title></rect>`;
    });
    s += `<text class="tk" x="${gx}" y="${H - 8}" text-anchor="middle">${i ? d : d + ' Nov'}</text>`;
  });
  return s + '</svg>';
}
const heatClass = (v, sc) => 'h-' + (v >= 0 ? 'u' : 'd') + (1 + Math.min(Math.floor(Math.min(Math.abs(v) / sc, 1) * 5), 4));
const term = (w, tip) => `<button type="button" class="term" data-tip="${esc(tip)}">${esc(w)}</button>`;

/* ---------- views ---------- */
const app = $('#app');
const state = {secPer: 0, idx: 'nifty', idxDays: 250, movers: 'g'};
const F = {
  price: ['Price', 2, '₹'], chg: ['1D %', 2], mcap: ['Market cap (₹ cr)', 0], pe: ['P/E', 1], pb: ['P/B', 1], roe: ['ROE %', 1], roce: ['ROCE %', 1],
  de: ['Debt / equity', 2], dy: ['Dividend yield %', 2], r1y: ['1Y return %', 1], g3y: ['Sales growth 3Y %', 1], del: ['Delivery %', 1], off52: ['From 52W high %', 1]
};
const scr = {q: '', sectors: new Set(), caps: new Set(), ranges: {}, near: false, n50: false, rule: '', ruleFn: null, sort: 'mcap', dir: -1, page: 0};

function viewHome() {
  const b = MKT.breadth, tot = b.adv + b.dec + b.unch, ix = IDX[state.idx];
  const n50 = STOCKS.filter(s => s.n50).sort((a, c) => c.chg - a.chg);
  const mv = state.movers === 'g' ? n50.slice(0, 6) : n50.slice(-6).reverse();
  const secs = Object.entries(MKT.sectors).sort((a, c) => c[1][state.secPer] - a[1][state.secPer]);
  const cal = [['Mon 23 Nov', 18, ['bharatforg', 'ashokley', 'glandpharma']], ['Tue 24 Nov', 11, ['jublpharma', 'hindcopper']], ['Wed 25 Nov', 9, ['nhpc', 'lindeindia']], ['Thu 26 Nov', 6, ['gujgasltd']], ['Fri 27 Nov', 4, ['pvrinox']]];
  app.innerHTML = `
  <section class="hero">
    <div class="hero-text">
      <span class="eyebrow">Market pulse · ${MKT.date}</span>
      <h1>${esc(MKT.verdict[0])}<span class="hl">${esc(MKT.verdict[1])}</span>${esc(MKT.verdict[2])}</h1>
      <p>Everything the Indian market did today, in plain words and clear charts. Then dig into any of ${STOCKS.length} sample stocks with your own filters.</p>
      <div class="hero-cta"><a class="btn" href="#stocks">Explore all stocks</a><a class="btn ghost" href="#stock-reliance">Open a company page</a></div>
    </div>
    <div class="card">
      <div class="card-h"><div>
        <div class="seg" role="group" aria-label="Index">${['nifty', 'bank', 'mid'].map(k => `<button data-idx="${k}" aria-pressed="${state.idx === k}">${IDX[k].name}</button>`).join('')}</div>
        <div class="big-idx" style="margin-top:10px"><span class="v num">${fmt(ix.v)}</span><span class="c num ${tone(ix.c)}">${sgn(ix.v - ix.v / (1 + ix.c / 100))} (${sgn(ix.c, 2, '%')}) today</span></div></div>
        <div class="seg" role="group" aria-label="Period">${[['1M', 21], ['6M', 125], ['1Y', 250], ['5Y', 1250]].map(([l, d]) => `<button data-days="${d}" aria-pressed="${state.idxDays === d}">${l}</button>`).join('')}</div>
      </div>
      <div id="idxChart"></div>
    </div>
  </section>
  <section class="tiles" aria-label="Indices">${MKT.indices.map(x => `<div class="tile ${x.neutral ? 'n' : x.c >= 0 ? 'u' : 'd'}"><div class="nm">${esc(x.name)}</div><div class="v num">${fmt(x.v)}</div><div class="c num ${x.neutral ? 'flat' : tone(x.c)}">${sgn(x.c, 2, '%')}</div>${spark(x.p.slice(N - 60))}</div>`).join('')}</section>
  <div class="grid">
    <section class="card c8" id="sectors">
      <div class="card-h"><div><h2>Sector moves</h2><div class="sub">NSE sector indices. Tap a sector to see its stocks.</div></div>
        <div class="seg" role="group" aria-label="Period">${PERIODS.map((p, i) => `<button data-per="${i}" aria-pressed="${state.secPer === i}">${p}</button>`).join('')}</div></div>
      <ul class="heat">${secs.map(([n, v]) => `<li><button class="cell ${heatClass(v[state.secPer], PSCALE[state.secPer])}" data-sector="${esc(n)}"><span class="cn">${esc(n)}</span><span class="cv num">${sgn(v[state.secPer], 2, '%')}</span></button></li>`).join('')}</ul>
      <div class="legend"><span>Deeper colour means a bigger move for the period.</span></div>
    </section>
    <section class="card c4" id="breadth">
      <div class="card-h"><div><h2>${term('Breadth', 'How many stocks rose versus fell. Strong breadth means the move was broad, not carried by a few heavyweights.')}</h2><div class="sub">All NSE stocks</div></div></div>
      <div class="brow num"><span class="up">${fmt(b.adv, 0)} up</span><span class="muted">${b.unch}</span><span class="down">${fmt(b.dec, 0)} down</span></div>
      <div class="bbar"><i style="width:${b.adv / tot * 100}%;background:var(--up)"></i><i style="width:${b.unch / tot * 100}%;background:var(--line-strong)"></i><i style="width:${b.dec / tot * 100}%;background:var(--down)"></i></div>
      <ul class="stats">
        <li><span>Advance / decline ratio</span><b class="num">${(b.adv / b.dec).toFixed(2)}</b></li>
        <li><span>52-week highs / lows</span><b class="num"><span class="up">${b.hi}</span> / <span class="down">${b.lo}</span></b></li>
        <li><span>${term('Above 200-day average', 'Share of Nifty 500 stocks trading above their 200-day moving average, a gauge of the longer trend.')}</span><b class="num">${b.a200}% <span class="up">${sgn(b.a200 - b.a200p, 1)}</span></b></li>
      </ul>
    </section>
    <section class="card c5" id="movers">
      <div class="card-h"><div><h2>Biggest moves in Nifty 50</h2><div class="sub">End-of-day change. Facts, not tips.</div></div>
        <div class="seg" role="group" aria-label="Show">${[['g', 'Gainers'], ['l', 'Losers']].map(([k, l]) => `<button data-mv="${k}" aria-pressed="${state.movers === k}">${l}</button>`).join('')}</div></div>
      <ul class="movers">${mv.map(s => `<li><a href="#stock-${s.slug}"><span class="mn">${esc(s.name)}<span class="ms">${esc(s.sector)}</span></span><span class="num">₹${fmt(s.price)}</span><span class="pill num ${tone(s.chg)}">${sgn(s.chg, 2, '%')}</span></a></li>`).join('')}</ul>
    </section>
    <section class="card c7" id="flows">
      <div class="card-h"><div><h2>${term('FII / DII', 'Net cash-market buying by foreign institutional investors (FII) and domestic institutions like mutual funds (DII).')} money flow</h2><div class="sub">Cash market, last 10 sessions, ₹ crore</div></div>
        <div class="keys"><span><i style="background:#2B5CA6"></i>FII</span><span><i style="background:#D7A64A"></i>DII</span></div></div>
      <dl class="kpi">${[['FII today', MKT.flows[9][1]], ['DII today', MKT.flows[9][2]], ['FII this month', MKT.mtd.fii], ['DII this month', MKT.mtd.dii]].map(([l, v]) => `<div><dt>${l}</dt><dd class="num ${tone(v)}">${sgn(v, 0)} cr</dd></div>`).join('')}</dl>
      <div class="chart-box">${flowsChart()}</div>
    </section>
    <section class="card c7" id="results">
      <div class="card-h"><div><h2>Results calendar</h2><div class="sub">Quarterly results due next week</div></div></div>
      <ul class="cal">${cal.map(([d, n, ss]) => `<li><span class="day">${d}</span><span class="co">${ss.map(k => `<a href="#stock-${k}">${esc(BY[k].name)}</a>`).join(', ')} and others</span><span class="pill flat num">${n} companies</span></li>`).join('')}</ul>
    </section>
    <section class="card c5 cta-card">
      <h2>Do your own research</h2>
      <p class="muted" style="margin:0">Filter every stock by valuation, quality, growth and returns, or write your own rule like <code style="background:var(--sunk);padding:1px 5px;border-radius:4px">roe &gt; 18 and pe &lt; 25</code>.</p>
      <ul><li>Choose every filter yourself</li><li>Sort by any column</li><li>Open any company for its results, peers and shareholding</li></ul>
      <div><a class="btn" href="#stocks">Open the stock screener</a></div>
    </section>
  </div>`;
  lineChart($('#idxChart'), ix.p, state.idxDays, {label: ix.name + ' price', neutral: false});
  app.querySelectorAll('[data-idx]').forEach(b => b.onclick = () => { state.idx = b.dataset.idx; viewHome(); });
  app.querySelectorAll('[data-days]').forEach(b => b.onclick = () => { state.idxDays = +b.dataset.days; viewHome(); });
  app.querySelectorAll('[data-per]').forEach(b => b.onclick = () => { state.secPer = +b.dataset.per; viewHome(); });
  app.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { state.movers = b.dataset.mv; viewHome(); });
  app.querySelectorAll('[data-sector]').forEach(b => b.onclick = () => { resetScr(); scr.sectors.add(b.dataset.sector); location.hash = 'stocks'; });
}

/* ---------- screener ---------- */
const ALIAS = {pe: 'pe', pb: 'pb', roe: 'roe', roce: 'roce', de: 'de', debt_equity: 'de', dy: 'dy', dividend_yield: 'dy', mcap: 'mcap', market_cap: 'mcap', price: 'price', r1y: 'r1y', return_1y: 'r1y', chg: 'chg', change: 'chg', g3y: 'g3y', sales_growth: 'g3y', del: 'del', delivery: 'del', off52: 'off52'};
function parseRule(src) {
  const toks = []; const re = /\s*(>=|<=|!=|==|=|>|<|\(|\)|[A-Za-z_][A-Za-z0-9_]*|-?\d+(?:\.\d+)?)/y; let m, pos = 0;
  src = src.trim(); if (!src) return null;
  while (pos < src.length) { re.lastIndex = pos; m = re.exec(src); if (!m) throw new Error(`I don't understand "${src.slice(pos).trim().split(/\s/)[0]}". Use fields, numbers, > < >= <= =, and, or, brackets.`); toks.push(m[1]); pos = re.lastIndex; while (pos < src.length && src[pos] === ' ') pos++; }
  let i = 0; const peek = () => toks[i], next = () => toks[i++];
  const val = () => { const t = next(); if (t == null) throw new Error('The rule ends too early.'); if (/^-?\d/.test(t)) return () => +t; const k = ALIAS[t.toLowerCase()]; if (!k) throw new Error(`Unknown field "${t}". Try: pe, pb, roe, roce, de, dy, mcap, price, r1y, chg, g3y, del.`); return s => s[k]; };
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
  return STOCKS.filter(s => {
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
const COLS = ['name', 'price', 'chg', 'mcap', 'pe', 'roe', 'de', 'dy', 'g3y', 'r1y', 'del'];
const RANGES = ['pe', 'pb', 'roe', 'roce', 'de', 'dy', 'g3y', 'r1y', 'del'];
const PAGE = 25;
function viewStocks() {
  app.innerHTML = `
  <div class="page-h"><div><h1>All stocks</h1><p>Pick your own filters. Nothing here is a recommendation: you set every condition, we only show the numbers.</p></div>
    <button class="btn ghost ftoggle" id="ftog" aria-expanded="false" aria-controls="filters">Filters</button></div>
  <div class="scr">
    <aside class="card filters" id="filters" data-open="false" aria-label="Filters">
      <div class="card-h" style="margin-bottom:4px"><h3>Filters</h3><button class="chip" id="reset">Clear all</button></div>
      <div class="fgroup"><label class="flabel" for="fq">Name or symbol</label><input class="fsearch" id="fq" placeholder="e.g. Tata, INFY" value="${esc(scr.q)}"></div>
      <div class="fgroup"><span class="flabel">Sector</span><div class="chips">${Object.keys(PROF).sort().map(s => `<button class="chip" data-sec="${esc(s)}" aria-pressed="${scr.sectors.has(s)}">${esc(s)}</button>`).join('')}</div></div>
      <div class="fgroup"><span class="flabel">Company size (market cap)</span><div class="chips">${[['Large', '≥ ₹1 lakh cr'], ['Mid', '₹30k–1 lakh cr'], ['Small', '< ₹30k cr']].map(([c, t]) => `<button class="chip" data-cap="${c}" aria-pressed="${scr.caps.has(c)}" title="${t}">${c}</button>`).join('')}</div>
        <label class="toggle" style="margin-top:10px"><input type="checkbox" id="fn50" ${scr.n50 ? 'checked' : ''}>Only Nifty 50 members</label></div>
      <div class="fgroup"><span class="flabel">Ranges (leave blank to ignore)</span>
        ${RANGES.map(k => { const [lo, hi] = scr.ranges[k] || ['', '']; return `<div class="range"><label for="r-${k}-lo">${F[k][0]}</label><input id="r-${k}-lo" data-r="${k}" data-e="0" inputmode="decimal" placeholder="min" value="${lo}"><input id="r-${k}-hi" data-r="${k}" data-e="1" inputmode="decimal" placeholder="max" value="${hi}" aria-label="${F[k][0]} max"></div>`; }).join('')}
        <label class="toggle" style="margin-top:8px"><input type="checkbox" id="fnear" ${scr.near ? 'checked' : ''}>Within 5% of 52-week high</label></div>
      <div class="fgroup rule"><label class="flabel" for="frule" style="margin:0">Or write your own rule</label>
        <textarea id="frule" spellcheck="false" placeholder="roe > 18 and (pe < 25 or dy > 2)">${esc(scr.rule)}</textarea><div id="rmsg" class="help">Fields: <code>pe</code> <code>pb</code> <code>roe</code> <code>roce</code> <code>de</code> <code>dy</code> <code>mcap</code> <code>price</code> <code>r1y</code> <code>chg</code> <code>g3y</code> <code>del</code></div></div>
    </aside>
    <section class="card" style="padding:16px" aria-live="polite">
      <div class="results-h"><span class="count" id="count"></span><div class="active" id="active"></div></div>
      <div class="tbl-wrap"><table><thead><tr>${COLS.map(c => `<th data-sort="${c}" scope="col">${c === 'name' ? 'Company' : F[c][0]}</th>`).join('')}</tr></thead><tbody id="rows"></tbody></table></div>
      <div class="pager"><span id="pinfo"></span><span><button class="chip" id="prev">Previous</button> <button class="chip" id="next">Next</button></span></div>
      <p class="note">On the live site, results load from a protected service, 50 rows at a time, so the full table can't be downloaded in one go.</p>
    </section>
  </div>`;
  const draw = () => {
    const rows = filtered(), pages = Math.max(1, Math.ceil(rows.length / PAGE)); scr.page = Math.min(scr.page, pages - 1);
    $('#count').textContent = `${rows.length} of ${STOCKS.length} stocks`;
    $('#rows').innerHTML = rows.slice(scr.page * PAGE, scr.page * PAGE + PAGE).map(s => `<tr><td><a href="#stock-${s.slug}">${esc(s.name)}</a><small>${esc(s.sym)} · ${esc(s.sector)}</small></td>
      <td>${fmt(s.price)}</td><td class="${tone(s.chg)}">${sgn(s.chg, 2)}</td><td>${fmt(s.mcap, 0)}</td><td>${fmt(s.pe, 1)}</td><td>${fmt(s.roe, 1)}</td><td>${na(s.de, 2)}</td><td>${fmt(s.dy, 2)}</td><td>${fmt(s.g3y, 1)}</td><td class="${tone(s.r1y)}">${sgn(s.r1y, 1)}</td><td>${fmt(s.del, 1)}</td></tr>`).join('') || `<tr><td colspan="${COLS.length}" style="text-align:left;padding:24px" class="muted">No stocks match. Loosen a filter or clear all.</td></tr>`;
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
    <div class="co-price"><div class="v num">₹${fmt(s.price)}</div><div class="c num ${tone(s.chg)}">${sgn(s.price - s.price / (1 + s.chg / 100))} (${sgn(s.chg, 2, '%')}) today</div><div class="asof">Close on 20 Nov 2026, end-of-day data</div></div>
  </header>
  <div class="tabs" role="tablist" aria-label="Sections">${[['ov', 'Overview'], ['ch', 'Chart'], ['pe', 'Peers'], ['qr', 'Quarterly results'], ['pl', 'Profit & loss'], ['sh', 'Shareholding'], ['dl', 'Delivery']].map(([k, l], i) => `<button data-go="${k}" class="${i ? '' : 'on'}">${l}</button>`).join('')}</div>
  <div class="grid">
    <section class="card c12 sec" id="s-ov"><div class="card-h"><h2>Key numbers</h2><span class="sub">Ratios on trailing 12 months</span></div>
      <dl class="metrics">${[['Market cap', '₹' + fmt(s.mcap, 0) + ' cr'], ['Price / earnings (P/E)', fmt(s.pe, 1)], ['Price / book (P/B)', fmt(s.pb, 1)], ['Dividend yield', fmt(s.dy, 2) + '%'], ['Return on equity (ROE)', fmt(s.roe, 1) + '%'], ['Return on capital (ROCE)', na(s.roce, 1, '%')], ['Debt / equity', na(s.de, 2)], ['Sales growth, 3 years', fmt(s.g3y, 1) + '%/yr'], ['1-year return', `<span class="${tone(s.r1y)}">${sgn(s.r1y, 1, '%')}</span>`], ['Face value', '₹' + s.fv]].map(([k, v]) => `<div><dt>${k}</dt><dd class="num">${v}</dd></div>`).join('')}</dl>
      <div class="r52"><div class="ends"><span>52-week low ₹${fmt(s.lo)}</span><span>52-week high ₹${fmt(s.hi)}</span></div><div class="bar"><i style="left:${pos}%"></i></div><div>Today's close is ${fmt(Math.abs(s.off52), 1)}% below its 52-week high.</div></div>
      <p class="about">${esc(s.name)} is listed on NSE in the ${esc(s.sector)} sector. A plain-language company profile, built from its annual report and exchange filings, goes here on the live site.</p>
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
  <p class="facts">Facts only. MarketMatrix shows no ratings, target prices or buy/sell calls for any company. Figures on this page are sample data for the mockup.</p>`;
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

/* ---------- search ---------- */
function initSearch() {
  const inp = $('#q'), list = $('#sugg'); let items = [], sel = -1;
  const close = () => { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); sel = -1; };
  const render = () => {
    const q = inp.value.trim().toLowerCase(); if (!q) return close();
    items = STOCKS.filter(s => s.name.toLowerCase().includes(q) || s.sym.toLowerCase().startsWith(q)).sort((a, b) => (b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)) || b.mcap - a.mcap).slice(0, 7);
    list.innerHTML = items.length ? items.map((s, i) => `<li role="option" id="o${i}" aria-selected="${i === sel}" data-i="${i}"><span class="s-name">${esc(s.name)}</span><span class="s-meta">${esc(s.sym)} · ${esc(s.sector)}</span><span class="s-px num">₹${fmt(s.price)}<br><span class="${tone(s.chg)}">${sgn(s.chg, 2, '%')}</span></span></li>`).join('') : `<li class="empty">No company matches "${esc(inp.value)}"</li>`;
    list.hidden = false; inp.setAttribute('aria-expanded', 'true');
  };
  const go = i => { const s = items[i]; if (!s) return; inp.value = ''; close(); inp.blur(); location.hash = 'stock-' + s.slug; };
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
function route() {
  const h = location.hash.slice(1) || 'home';
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.v === (h.startsWith('stock-') ? 'stocks' : h)));
  if (h.startsWith('stock-')) viewCompany(h.slice(6));
  else if (h === 'stocks') viewStocks();
  else viewHome();
  window.scrollTo(0, 0);
  document.title = h.startsWith('stock-') && BY[h.slice(6)] ? BY[h.slice(6)].name + ' · MarketMatrix' : 'MarketMatrix Pulse';
}
window.addEventListener('hashchange', route);
let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => document.querySelectorAll('.chart-box').forEach(b => { if (b._args && b.clientWidth) lineChart(b, ...b._args); }), 150); });
initSearch();
route();
})();
