// node mockup/tests/payoff.test.js : the strategy builder's payoff math, cut from app.js
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync(__dirname + '/../src/app.js', 'utf8');
const block = src.split('/* payoff-math:start */')[1].split('/* payoff-math:end */')[0];
const PM = new Function(block + '; return PM;')();
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);
const leg = (side, type, k, px, days, iv = 0.15, units = 75) => ({on: true, side, type, k, px, days, iv, units});

// a long call at expiry: max(S-K,0) - premium, per unit, times units
const call = [leg(1, 'CE', 25000, 120, 7)];
near(PM.pnl(call, 25500, 7), (500 - 120) * 75);
near(PM.pnl(call, 24800, 7), -120 * 75);
near(PM.breakevens(PM.curve(call, 24000, 26000, 7, 0, 2000))[0], 25120, 1);
assert.strictEqual(PM.extremes(call, 25000, 7).maxProfit, Infinity);
near(PM.extremes(call, 25000, 7).maxLoss, -120 * 75, 1e-6);

// a long straddle: loses both premiums at the strike, breakevens strike ± total premium
const straddle = [leg(1, 'CE', 25000, 150, 7), leg(1, 'PE', 25000, 130, 7)];
near(PM.pnl(straddle, 25000, 7), -280 * 75);
const be = PM.breakevens(PM.curve(straddle, 24000, 26000, 7, 0, 4000));
near(be[0], 24720, 1); near(be[1], 25280, 1);

// an iron condor: max profit = net credit, max loss = wing width - credit
const ic = [leg(1, 'PE', 24600, 20, 7), leg(-1, 'PE', 24800, 50, 7), leg(-1, 'CE', 25200, 55, 7), leg(1, 'CE', 25400, 25, 7)];
const credit = 50 + 55 - 20 - 25;
const x = PM.extremes(ic, 25000, 7);
near(x.maxProfit, credit * 75, 1e-6); near(x.maxLoss, -(200 - credit) * 75, 1e-6);

// Black-76 against a known value: F=K=100, T=1, v=20% -> 7.9656 (ATM call = F*(2N(v/2)-1))
near(PM.b76(100, 100, 1, 0.2, 'CE'), 100 * (2 * PM.ncdf(0.1) - 1), 1e-9);
near(PM.b76(100, 100, 1, 0.2, 'CE'), 7.9656, 1e-3);

// a calendar: at the near expiry the short leg is intrinsic, the long leg keeps 28 days at its IV
const cal = [leg(-1, 'CE', 25000, 150, 7, 0.14), leg(1, 'CE', 25000, 320, 35, 0.15)];
const S = 25000, far = PM.b76(S, 25000, 28 / 365, 0.15, 'CE');
near(PM.pnl(cal, S, 7), (-(0 - 150) + (far - 320)) * 75, 1e-6);
assert.ok(PM.pnl(cal, S, 7) > PM.pnl(cal, S * 1.08, 7)); // a calendar earns most near the strike

console.log('payoff math: all checks passed');
