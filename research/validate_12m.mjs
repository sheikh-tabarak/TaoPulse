import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve('research/data');
const MONTHS = [
  '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05',
  '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'
];

function loadSymbol(symbol) {
  const rows = [];
  for (const m of MONTHS) {
    const file = path.join(DATA_DIR, `${symbol}-1m-${m}.csv`);
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      if (!line) continue;
      const p = line.split(',');
      let ts = Number(p[0]);
      if (!Number.isFinite(ts)) continue;
      if (ts > 1e14) ts = Math.floor(ts / 1000);
      rows.push({
        ts,
        month: m,
        open: Number(p[1]),
        high: Number(p[2]),
        low: Number(p[3]),
        close: Number(p[4]),
        vol: Number(p[5]),
        quoteVol: Number(p[7]),
        trades: Number(p[8]),
        takerBuyBase: Number(p[9]),
      });
    }
  }
  rows.sort((a, b) => a.ts - b.ts);
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    if (i === 0 || rows[i].ts !== rows[i - 1].ts) out.push(rows[i]);
  }
  return out;
}

const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const std = (a, m = mean(a)) => a.length > 1 ? Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)) : 0;
const tStat = a => {
  if (a.length < 3) return 0;
  const m = mean(a);
  const s = std(a, m);
  return s === 0 ? 0 : m / (s / Math.sqrt(a.length));
};

const tao = loadSymbol('TAOUSDT');
const btc = loadSymbol('BTCUSDT');
const btcMap = new Map(btc.map(r => [r.ts, r]));
const data = [];
for (const r of tao) {
  const b = btcMap.get(r.ts);
  if (b) data.push({ ...r, btcOpen: b.open, btcClose: b.close, btcLow: b.low, btcHigh: b.high });
}

// Compute rolling 60m return std (excluding current bar to prevent leakage)
const ret1 = new Float64Array(data.length);
for (let i = 0; i < data.length; i++) ret1[i] = (data[i].close - data[i].open) / data[i].open;
const rollStd60 = new Float64Array(data.length).fill(NaN);
let sum = 0, sumSq = 0;
for (let i = 0; i < data.length; i++) {
  if (i >= 60) {
    const m = sum / 60;
    const v = Math.max(0, sumSq / 60 - m * m);
    rollStd60[i] = Math.sqrt(v);
    sum -= ret1[i - 60];
    sumSq -= ret1[i - 60] ** 2;
  }
  sum += ret1[i];
  sumSq += ret1[i] ** 2;
}

// Evaluate strategy with full 12-month breakdown
function evalStrategy(name, sigFn, holdBars) {
  const trades = [];
  let i = 65;
  while (i < data.length - holdBars - 1) {
    if (sigFn(i)) {
      const entry = data[i + 1].open;
      const exit = data[i + 1 + holdBars - 1].close;
      const gross = (exit - entry) / entry;
      trades.push({ month: data[i].month, gross, ts: data[i].ts });
      i += holdBars;
    } else {
      i++;
    }
  }
  const grosses = trades.map(t => t.gross);
  const net015 = grosses.map(g => g - 0.0015);
  const net0206 = grosses.map(g => g - 0.00206);
  const net0256 = grosses.map(g => g - 0.00256);

  const comp = (arr) => {
    let eq = 1, peak = 1, maxDD = 0;
    for (const r of arr) {
      eq *= (1 + r);
      if (eq > peak) peak = eq;
      maxDD = Math.max(maxDD, (peak - eq) / peak);
    }
    return { totPct: +((eq - 1) * 100).toFixed(2), maxDDPct: +(maxDD * 100).toFixed(2) };
  };

  // Per-month summary
  let posMonths015 = 0, posMonths0206 = 0, activeMonths = 0;
  const byMonth = MONTHS.map(m => {
    const sub = trades.filter(t => t.month === m).map(t => t.gross);
    if (sub.length > 0) {
      activeMonths++;
      if (mean(sub) - 0.0015 > 0) posMonths015++;
      if (mean(sub) - 0.00206 > 0) posMonths0206++;
    }
    return { m, n: sub.length, gPct: +(mean(sub) * 100).toFixed(3), n015: +((mean(sub) - 0.0015) * 100).toFixed(3) };
  });

  // Split H1 (Dec25-May26) vs H2 (Jun26-Nov26)
  const h1 = trades.filter(t => t.month <= '2026-05').map(t => t.gross);
  const h2 = trades.filter(t => t.month >= '2026-06').map(t => t.gross);

  return {
    name,
    holdMin: holdBars,
    n: trades.length,
    grossWinPct: +(grosses.filter(g => g > 0).length / (grosses.length || 1) * 100).toFixed(1),
    avgGrossPct: +(mean(grosses) * 100).toFixed(4),
    tGross: +tStat(grosses).toFixed(2),
    avgNet015Pct: +(mean(net015) * 100).toFixed(4),
    tNet015: +tStat(net015).toFixed(2),
    avgNet0206Pct: +(mean(net0206) * 100).toFixed(4),
    tNet0206: +tStat(net0206).toFixed(2),
    avgNet0256Pct: +(mean(net0256) * 100).toFixed(4),
    comp015: comp(net015),
    comp0206: comp(net0206),
    comp0256: comp(net0256),
    h1_avgGrossPct: +(mean(h1) * 100).toFixed(4),
    h1_n: h1.length,
    h2_avgGrossPct: +(mean(h2) * 100).toFixed(4),
    h2_n: h2.length,
    posMonths015: `${posMonths015}/${activeMonths}`,
    posMonths0206: `${posMonths0206}/${activeMonths}`,
    byMonth,
  };
}

// Simulate TP/SL with optional passive entry offset (e.g., buy limit -0.10% below close, only fills if next bar low <= limit)
function evalLimitBarrier(name, sigFn, entryDiscountPct, tpPct, slPct, maxHold, rtFee) {
  const trades = [];
  let signals = 0;
  let i = 65;
  while (i < data.length - maxHold - 2) {
    if (sigFn(i)) {
      signals++;
      const ref = data[i].close;
      const limitPrice = ref * (1 - entryDiscountPct);
      // Must fill during bar i+1
      const entryBar = data[i + 1];
      const filled = entryDiscountPct === 0 ? true : entryBar.low <= limitPrice;
      if (filled) {
        const entry = entryDiscountPct === 0 ? entryBar.open : Math.min(limitPrice, entryBar.open);
        const tpPrice = entry * (1 + tpPct);
        const slPrice = entry * (1 - slPct);
        let exit = data[i + 1 + maxHold - 1].close;
        let held = maxHold;
        let hit = 'TO';
        for (let j = entryDiscountPct === 0 ? 0 : 1; j < maxHold; j++) {
          const b = data[i + 1 + j];
          if (b.low <= slPrice) { exit = slPrice; held = j + 1; hit = 'SL'; break; }
          if (b.high >= tpPrice) { exit = tpPrice; held = j + 1; hit = 'TP'; break; }
        }
        trades.push({ month: data[i].month, gross: (exit - entry) / entry, hit });
        i += held;
        continue;
      }
    }
    i++;
  }
  const net = trades.map(t => t.gross - rtFee);
  let eq = 1, peak = 1, maxDD = 0;
  for (const r of net) { eq *= (1 + r); if (eq > peak) peak = eq; maxDD = Math.max(maxDD, (peak - eq) / peak); }
  const h1 = trades.filter(t => t.month <= '2026-05').map(t => t.gross - rtFee);
  const h2 = trades.filter(t => t.month >= '2026-06').map(t => t.gross - rtFee);
  return {
    name,
    signals,
    fills: trades.length,
    fillRatePct: +(trades.length / (signals || 1) * 100).toFixed(1),
    tpPct: +(trades.filter(t => t.hit === 'TP').length / (trades.length || 1) * 100).toFixed(1),
    slPct: +(trades.filter(t => t.hit === 'SL').length / (trades.length || 1) * 100).toFixed(1),
    avgGrossPct: +(mean(trades.map(t => t.gross)) * 100).toFixed(4),
    avgNetPct: +(mean(net) * 100).toFixed(4),
    tNet: +tStat(net).toFixed(2),
    totalNetPct: +((eq - 1) * 100).toFixed(2),
    maxDDPct: +(maxDD * 100).toFixed(2),
    h1_avgNetPct: +(mean(h1) * 100).toFixed(4),
    h2_avgNetPct: +(mean(h2) * 100).toFixed(4),
  };
}

// Monthly market summary
const mSum = MONTHS.map(m => {
  const sub = data.filter(r => r.month === m);
  if (!sub.length) return { month: m, bars: 0 };
  return {
    month: m,
    bars: sub.length,
    open: sub[0].open,
    close: sub[sub.length - 1].close,
    bhPct: +(((sub[sub.length - 1].close - sub[0].open) / sub[0].open) * 100).toFixed(1),
    avg1mRangePct: +(mean(sub.map(r => (r.high - r.low) / r.open * 100))).toFixed(4),
    avg1mVolUSDT: Math.round(mean(sub.map(r => r.quoteVol))),
  };
});

// 12-month horizon stats for BTC & TAO correlations
const corr = (x, y) => {
  const mx = mean(x), my = mean(y);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < x.length; i++) { const a = x[i] - mx, b = y[i] - my; num += a * b; dx += a * a; dy += b * b; }
  const r = num / Math.sqrt(dx * dy || 1);
  return { r: +r.toFixed(5), t: +(r * Math.sqrt((x.length - 2) / Math.max(1e-12, 1 - r * r))).toFixed(2) };
};
const rT = [], rTN1 = [], rTN2 = [], rTN5 = [], rB = [];
for (let i = 65; i < data.length - 6; i++) {
  rT.push(ret1[i]);
  rB.push((data[i].btcClose - data[i].btcOpen) / data[i].btcOpen);
  rTN1.push((data[i + 1].close - data[i].close) / data[i].close);
  rTN2.push((data[i + 2].close - data[i].close) / data[i].close);
  rTN5.push((data[i + 5].close - data[i].close) / data[i].close);
}

const results = [
  // Threshold sweep for 1m TAO flush
  evalStrategy('TAO 1m <= -0.8% (1m)', i => ret1[i] <= -0.008, 1),
  evalStrategy('TAO 1m <= -0.8% (2m)', i => ret1[i] <= -0.008, 2),
  evalStrategy('TAO 1m <= -0.8% (5m)', i => ret1[i] <= -0.008, 5),
  evalStrategy('TAO 1m <= -0.8% (15m)', i => ret1[i] <= -0.008, 15),
  evalStrategy('TAO 1m <= -1.0% (1m)', i => ret1[i] <= -0.010, 1),
  evalStrategy('TAO 1m <= -1.0% (2m)', i => ret1[i] <= -0.010, 2),
  evalStrategy('TAO 1m <= -1.0% (5m)', i => ret1[i] <= -0.010, 5),
  evalStrategy('TAO 1m <= -1.0% (15m)', i => ret1[i] <= -0.010, 15),
  evalStrategy('TAO 1m <= -1.2% (2m)', i => ret1[i] <= -0.012, 2),
  evalStrategy('TAO 1m <= -1.2% (5m)', i => ret1[i] <= -0.012, 5),
  evalStrategy('TAO 1m <= -1.2% (15m)', i => ret1[i] <= -0.012, 15),
  evalStrategy('TAO 1m <= -1.5% (5m)', i => ret1[i] <= -0.015, 5),
  evalStrategy('TAO 1m <= -1.5% (15m)', i => ret1[i] <= -0.015, 15),
  // Dynamic volatility z-score flush
  evalStrategy('TAO z <= -5σ (2m)', i => rollStd60[i] > 0.0005 && ret1[i] <= -5 * rollStd60[i], 2),
  evalStrategy('TAO z <= -5σ (5m)', i => rollStd60[i] > 0.0005 && ret1[i] <= -5 * rollStd60[i], 5),
  evalStrategy('TAO z <= -6σ (2m)', i => rollStd60[i] > 0.0005 && ret1[i] <= -6 * rollStd60[i], 2),
  evalStrategy('TAO z <= -6σ (5m)', i => rollStd60[i] > 0.0005 && ret1[i] <= -6 * rollStd60[i], 5),
  evalStrategy('TAO z <= -7σ (5m)', i => rollStd60[i] > 0.0005 && ret1[i] <= -7 * rollStd60[i], 5),
  // BTC panic drop buying TAO
  evalStrategy('BTC 1m <= -0.4% (1m)', i => (data[i].btcClose - data[i].btcOpen) / data[i].btcOpen <= -0.004, 1),
  evalStrategy('BTC 1m <= -0.4% (2m)', i => (data[i].btcClose - data[i].btcOpen) / data[i].btcOpen <= -0.004, 2),
  evalStrategy('BTC 1m <= -0.4% (5m)', i => (data[i].btcClose - data[i].btcOpen) / data[i].btcOpen <= -0.004, 5),
  evalStrategy('BTC 1m <= -0.5% (2m)', i => (data[i].btcClose - data[i].btcOpen) / data[i].btcOpen <= -0.005, 2),
  evalStrategy('BTC 1m <= -0.5% (5m)', i => (data[i].btcClose - data[i].btcOpen) / data[i].btcOpen <= -0.005, 5),
  evalStrategy('BTC 1m <= -0.5% (15m)', i => (data[i].btcClose - data[i].btcOpen) / data[i].btcOpen <= -0.005, 15),
  // Combined extreme TAO + BTC flush
  evalStrategy('TAO<=-0.8% & BTC<=-0.2% (2m)', i => ret1[i] <= -0.008 && (data[i].btcClose - data[i].btcOpen) / data[i].btcOpen <= -0.002, 2),
  evalStrategy('TAO<=-0.8% & BTC<=-0.2% (5m)', i => ret1[i] <= -0.008 && (data[i].btcClose - data[i].btcOpen) / data[i].btcOpen <= -0.002, 5),
  // TAO-only isolated flush (BTC stayed calm!)
  evalStrategy('TAO<=-0.8% & BTC>-0.1% (2m)', i => ret1[i] <= -0.008 && (data[i].btcClose - data[i].btcOpen) / data[i].btcOpen > -0.001, 2),
  evalStrategy('TAO<=-0.8% & BTC>-0.1% (5m)', i => ret1[i] <= -0.008 && (data[i].btcClose - data[i].btcOpen) / data[i].btcOpen > -0.001, 5),
];

// Limit-order entry tests (0.15% BNB maker/maker fees vs 0.206% BNB market)
const limitTests = [
  evalLimitBarrier('TAO<=-0.8% Mkt (TP 0.6/SL 0.6/10m)', i => ret1[i] <= -0.008, 0, 0.006, 0.006, 10, 0.00206),
  evalLimitBarrier('TAO<=-0.8% Limit -0.15% (TP 0.6/SL 0.6/10m)', i => ret1[i] <= -0.008, 0.0015, 0.006, 0.006, 10, 0.0015),
  evalLimitBarrier('TAO<=-1.0% Mkt (TP 0.8/SL 0.6/10m)', i => ret1[i] <= -0.010, 0, 0.008, 0.006, 10, 0.00206),
  evalLimitBarrier('TAO<=-1.0% Limit -0.20% (TP 0.8/SL 0.6/10m)', i => ret1[i] <= -0.010, 0.0020, 0.008, 0.006, 10, 0.0015),
  evalLimitBarrier('BTC<=-0.5% Limit -0.15% (TP 0.6/SL 0.6/10m)', i => (data[i].btcClose - data[i].btcOpen) / data[i].btcOpen <= -0.005, 0.0015, 0.006, 0.006, 10, 0.0015),
  evalLimitBarrier('TAO z<=-6σ Limit -0.15% (TP 0.6/SL 0.6/10m)', i => rollStd60[i] > 0.0005 && ret1[i] <= -6 * rollStd60[i], 0.0015, 0.006, 0.006, 10, 0.0015),
];

const summary = {
  totalBars: data.length,
  from: new Date(data[0].ts).toISOString(),
  to: new Date(data[data.length - 1].ts).toISOString(),
  monthlySummary: mSum,
  correlations12m: {
    sameMin_TAO_BTC: corr(rT, rB),
    next1m_TAO_vs_curr1m_TAO: corr(rTN1, rT),
    next2m_TAO_vs_curr1m_TAO: corr(rTN2, rT),
    next5m_TAO_vs_curr1m_TAO: corr(rTN5, rT),
    next1m_TAO_vs_curr1m_BTC: corr(rTN1, rB),
    next2m_TAO_vs_curr1m_BTC: corr(rTN2, rB),
    next5m_TAO_vs_curr1m_BTC: corr(rTN5, rB),
  },
  results,
  limitTests,
};

fs.writeFileSync('research/analysis_12m.json', JSON.stringify(summary, null, 2));

console.log(`=== 12-MONTH DATASET: ${data.length} bars (${summary.from.slice(0,10)} -> ${summary.to.slice(0,10)}) ===`);
console.table(mSum);
console.log('\n=== 12M CORRELATIONS ===');
console.log(summary.correlations12m);
console.log('\n=== STRATEGY RESULTS (12 MONTHS, ZERO LOOK-AHEAD) ===');
console.table(results.map(x => ({
  Strategy: x.name,
  N: x.n,
  GrossWin: x.grossWinPct + '%',
  AvgGross: x.avgGrossPct + '%',
  tGross: x.tGross,
  Net015: x.avgNet015Pct + '%',
  tN015: x.tNet015,
  Tot015: x.comp015.totPct + '%',
  Net0206: x.avgNet0206Pct + '%',
  H1_G: x.h1_avgGrossPct + '%',
  H2_G: x.h2_avgGrossPct + '%',
  PosMo015: x.posMonths015,
})));
console.log('\n=== LIMIT-ORDER ENTRY + TP/SL TESTS (CAUTION: ADVERSE SELECTION CHECK) ===');
console.table(limitTests);
