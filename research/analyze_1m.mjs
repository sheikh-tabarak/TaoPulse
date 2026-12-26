import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve('research/data');
const MONTHS = ['2026-09', '2026-10', '2026-11'];

function loadSymbol(symbol) {
  const rows = [];
  for (const m of MONTHS) {
    const file = path.join(DATA_DIR, `${symbol}-1m-${m}.csv`);
    if (!fs.existsSync(file)) throw new Error(`Missing ${file}`);
    const text = fs.readFileSync(file, 'utf8');
    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      if (!line) continue;
      const p = line.split(',');
      let ts = Number(p[0]);
      if (!Number.isFinite(ts)) continue;
      if (ts > 1e14) ts = Math.floor(ts / 1000); // Binance post-2025 microsecond timestamps
      rows.push({
        ts,
        open: Number(p[1]),
        high: Number(p[2]),
        low: Number(p[3]),
        close: Number(p[4]),
        vol: Number(p[5]),
        quoteVol: Number(p[7]),
        trades: Number(p[8]),
        takerBuyBase: Number(p[9]),
        takerBuyQuote: Number(p[10]),
      });
    }
  }
  rows.sort((a, b) => a.ts - b.ts);
  // dedupe
  const deduped = [];
  for (let i = 0; i < rows.length; i++) {
    if (i === 0 || rows[i].ts !== rows[i - 1].ts) deduped.push(rows[i]);
  }
  return deduped;
}

const mean = (arr) => arr.reduce((a, b) => a + b, 0) / (arr.length || 1);
const std = (arr, m = mean(arr)) => Math.sqrt(arr.reduce((s, x) => s + (x - m) ** 2, 0) / (arr.length || 1));
const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * q)))];

function corrWithT(x, y) {
  const n = x.length;
  const mx = mean(x);
  const my = mean(y);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    const a = x[i] - mx;
    const b = y[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const r = num / Math.sqrt(dx * dy || 1);
  const t = r * Math.sqrt((n - 2) / Math.max(1e-12, 1 - r * r));
  return { r: +r.toFixed(5), t: +t.toFixed(2), n };
}

// Evaluate RSI(14) Wilder-style across array
function computeRSI(closes, period = 14) {
  const rsi = new Float64Array(closes.length).fill(NaN);
  let gainSum = 0, lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gainSum += d; else lossSum -= d;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  rsi[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    const g = d > 0 ? d : 0;
    const l = d < 0 ? -d : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    rsi[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return rsi;
}

// Compute simple rolling EMA
function computeEMA(vals, period) {
  const out = new Float64Array(vals.length).fill(NaN);
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += vals[i];
  out[period - 1] = sum / period;
  for (let i = period; i < vals.length; i++) {
    out[i] = vals[i] * k + out[i - 1] * (1 - k);
  }
  return out;
}

// Run simple non-overlapping fixed-horizon long strategy
function backtestLong(name, data, signalFn, holdBars, splitIdx) {
  const evalSlice = (start, end) => {
    const rets = [];
    let i = start;
    while (i < end - holdBars - 1) {
      if (signalFn(i)) {
        const entry = data[i + 1].open;
        const exit = data[i + 1 + holdBars - 1].close;
        const gross = (exit - entry) / entry;
        rets.push(gross);
        i += holdBars; // non-overlapping
      } else {
        i++;
      }
    }
    if (rets.length === 0) return { trades: 0 };
    const grossMeanPct = mean(rets) * 100;
    const grossWinPct = (rets.filter(r => r > 0).length / rets.length) * 100;
    const sumPos = rets.filter(r => r > 0).reduce((a, b) => a + b, 0);
    const sumNeg = Math.abs(rets.filter(r => r < 0).reduce((a, b) => a + b, 0));
    const netStats = (rtFee) => {
      const nRets = rets.map(r => r - rtFee);
      let eq = 1, peak = 1, maxDD = 0;
      for (const r of nRets) {
        eq *= (1 + r);
        if (eq > peak) peak = eq;
        const dd = (peak - eq) / peak;
        if (dd > maxDD) maxDD = dd;
      }
      return {
        avgNetPct: +(mean(nRets) * 100).toFixed(4),
        winPct: +(nRets.filter(r => r > 0).length / nRets.length * 100).toFixed(1),
        totalPct: +((eq - 1) * 100).toFixed(2),
        maxDDPct: +(maxDD * 100).toFixed(2),
      };
    };
    return {
      trades: rets.length,
      avgGrossPct: +grossMeanPct.toFixed(4),
      grossWinPct: +grossWinPct.toFixed(1),
      grossPF: +(sumPos / (sumNeg || 1e-9)).toFixed(2),
      net015_bnbLimit: netStats(0.0015),
      net020_stdLimit: netStats(0.0020),
      net0206_bnbMkt: netStats(0.00206),
      net0256_stdMkt: netStats(0.00256),
    };
  };

  return {
    name,
    holdMin: holdBars,
    train_SepOct: evalSlice(60, splitIdx),
    oos_Nov: evalSlice(splitIdx, data.length - 1),
  };
}

// Run TP/SL barrier exit strategy (conservative: if both hit in same 1m bar, SL wins)
function backtestBarrier(name, data, signalFn, tpPct, slPct, maxHold, splitIdx) {
  const evalSlice = (start, end) => {
    const rets = [];
    let tpHits = 0, slHits = 0, timeouts = 0;
    let i = start;
    while (i < end - maxHold - 1) {
      if (signalFn(i)) {
        const entry = data[i + 1].open;
        const tpPrice = entry * (1 + tpPct);
        const slPrice = entry * (1 - slPct);
        let exit = data[i + 1 + maxHold - 1].close;
        let held = maxHold;
        let hit = 'TO';
        for (let j = 0; j < maxHold; j++) {
          const b = data[i + 1 + j];
          if (b.low <= slPrice) {
            exit = slPrice;
            held = j + 1;
            hit = 'SL';
            break;
          }
          if (b.high >= tpPrice) {
            exit = tpPrice;
            held = j + 1;
            hit = 'TP';
            break;
          }
        }
        if (hit === 'TP') tpHits++;
        else if (hit === 'SL') slHits++;
        else timeouts++;
        rets.push((exit - entry) / entry);
        i += held;
      } else {
        i++;
      }
    }
    if (rets.length === 0) return { trades: 0 };
    const netStats = (rtFee) => {
      const nRets = rets.map(r => r - rtFee);
      let eq = 1, peak = 1, maxDD = 0;
      for (const r of nRets) {
        eq *= (1 + r);
        if (eq > peak) peak = eq;
        const dd = (peak - eq) / peak;
        if (dd > maxDD) maxDD = dd;
      }
      return {
        avgNetPct: +(mean(nRets) * 100).toFixed(4),
        totalPct: +((eq - 1) * 100).toFixed(2),
        maxDDPct: +(maxDD * 100).toFixed(2),
      };
    };
    return {
      trades: rets.length,
      tpHits, slHits, timeouts,
      tpRate: +(tpHits / rets.length * 100).toFixed(1),
      avgGrossPct: +(mean(rets) * 100).toFixed(4),
      net015_bnbLimit: netStats(0.0015),
      net0206_bnbMkt: netStats(0.00206),
      net0256_stdMkt: netStats(0.00256),
    };
  };
  return {
    name,
    params: `TP +${(tpPct*100).toFixed(2)}% / SL -${(slPct*100).toFixed(2)}% / Max ${maxHold}m`,
    train_SepOct: evalSlice(60, splitIdx),
    oos_Nov: evalSlice(splitIdx, data.length - 1),
  };
}

const taoRaw = loadSymbol('TAOUSDT');
const btcRaw = loadSymbol('BTCUSDT');
const btcMap = new Map(btcRaw.map(r => [r.ts, r]));

// Align TAO and BTC strictly by timestamp
const aligned = [];
for (const t of taoRaw) {
  const b = btcMap.get(t.ts);
  if (b) aligned.push({ ...t, btcOpen: b.open, btcClose: b.close, btcVol: b.vol, btcQuoteVol: b.quoteVol, btcTakerBuyBase: b.takerBuyBase });
}

const closes = aligned.map(r => r.close);
const btcCloses = aligned.map(r => r.btcClose);
const rsi14 = computeRSI(closes, 14);
const ema9 = computeEMA(closes, 9);
const ema21 = computeEMA(closes, 21);

// Rolling 20m average volume
const avgVol20 = new Float64Array(aligned.length).fill(NaN);
let vSum = 0;
for (let i = 0; i < aligned.length; i++) {
  vSum += aligned[i].vol;
  if (i >= 20) vSum -= aligned[i - 20].vol;
  if (i >= 19) avgVol20[i] = vSum / 20;
}

// Compute 1m returns and split index (2026-11-01 00:00:00 UTC)
const novStartTs = Date.UTC(2026, 10, 1, 0, 0, 0);
const splitIdx = aligned.findIndex(r => r.ts >= novStartTs);

// 1. Summary & Data integrity
let minP = Infinity, maxP = -Infinity, totalVol = 0, totalTrades = 0, zeroVolBars = 0;
const ranges1m = [];
for (const r of aligned) {
  if (r.low < minP) minP = r.low;
  if (r.high > maxP) maxP = r.high;
  totalVol += r.quoteVol;
  totalTrades += r.trades;
  if (r.vol === 0) zeroVolBars++;
  ranges1m.push((r.high - r.low) / r.open * 100);
}
const sortedR1 = [...ranges1m].sort((a, b) => a - b);

const monthlySummary = MONTHS.map(m => {
  const [yr, mo] = m.split('-').map(Number);
  const s = Date.UTC(yr, mo - 1, 1);
  const e = Date.UTC(yr, mo, 1);
  const sub = aligned.filter(r => r.ts >= s && r.ts < e);
  const retPct = sub.length ? ((sub[sub.length - 1].close - sub[0].open) / sub[0].open * 100) : 0;
  const rArr = sub.map(r => (r.high - r.low) / r.open * 100);
  return {
    month: m,
    bars: sub.length,
    open: sub[0]?.open,
    close: sub[sub.length - 1]?.close,
    high: Math.max(...sub.map(r => r.high)),
    low: Math.min(...sub.map(r => r.low)),
    buyHoldRetPct: +retPct.toFixed(2),
    avg1mRangePct: +mean(rArr).toFixed(4),
    avg1mVolUSDT: Math.round(mean(sub.map(r => r.quoteVol))),
    avg1mTrades: Math.round(mean(sub.map(r => r.trades))),
  };
});

// 2. Multi-horizon feasibility over 90 days
const horizons = [1, 2, 3, 5, 10, 15, 30, 60];
const horizonFeasibility = horizons.map(h => {
  const absRets = [];
  const maxUps = [];
  const maxDns = [];
  let up020 = 0, up026 = 0, up040 = 0, up060 = 0, up100 = 0, dn026 = 0;
  for (let i = 0; i < aligned.length - h; i++) {
    const o = aligned[i].open;
    const c = aligned[i + h - 1].close;
    let hi = -Infinity, lo = Infinity;
    for (let j = 0; j < h; j++) {
      if (aligned[i + j].high > hi) hi = aligned[i + j].high;
      if (aligned[i + j].low < lo) lo = aligned[i + j].low;
    }
    const ar = Math.abs(c - o) / o * 100;
    const mu = (hi - o) / o * 100;
    const md = (o - lo) / o * 100;
    absRets.push(ar);
    maxUps.push(mu);
    maxDns.push(md);
    if (mu >= 0.20) up020++;
    if (mu >= 0.26) up026++;
    if (mu >= 0.40) up040++;
    if (mu >= 0.60) up060++;
    if (mu >= 1.00) up100++;
    if (md >= 0.26) dn026++;
  }
  const n = absRets.length;
  return {
    hMin: h,
    avgAbsRetPct: +mean(absRets).toFixed(4),
    avgMaxUpPct: +mean(maxUps).toFixed(4),
    pctUp020: +(up020 / n * 100).toFixed(1),
    pctUp026: +(up026 / n * 100).toFixed(1),
    pctUp040: +(up040 / n * 100).toFixed(1),
    pctUp060: +(up060 / n * 100).toFixed(1),
    pctUp100: +(up100 / n * 100).toFixed(1),
    pctDn026: +(dn026 / n * 100).toFixed(1),
  };
});

// 3. Hour-of-day UTC volatility over 90 days
const hours = Array.from({ length: 24 }, (_, h) => ({ h, rng: [], vol: [], tr: [] }));
for (const r of aligned) {
  const h = new Date(r.ts).getUTCHours();
  hours[h].rng.push((r.high - r.low) / r.open * 100);
  hours[h].vol.push(r.quoteVol);
  hours[h].tr.push(r.trades);
}
const hourlySorted = hours.map(x => ({
  hourUTC: x.h,
  avg1mRangePct: +mean(x.rng).toFixed(4),
  avg1mVolUSDT: Math.round(mean(x.vol)),
  avg1mTrades: Math.round(mean(x.tr)),
})).sort((a, b) => b.avg1mRangePct - a.avg1mRangePct);

// Day-of-week UTC
const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dow = Array.from({ length: 7 }, (_, d) => ({ day: days[d], rng: [], vol: [] }));
for (const r of aligned) {
  const d = new Date(r.ts).getUTCDay();
  dow[d].rng.push((r.high - r.low) / r.open * 100);
  dow[d].vol.push(r.quoteVol);
}
const dowStats = dow.map(x => ({
  day: x.day,
  avg1mRangePct: +mean(x.rng).toFixed(4),
  avg1mVolUSDT: Math.round(mean(x.vol)),
}));

// 4. Correlations & t-stats across ~130,000 aligned 1m bars
const startC = 25, endC = aligned.length - 16;
const taoRet1 = [], taoRetN1 = [], taoRetN2 = [], taoRetN3 = [], taoRetN5 = [], taoRetN15 = [];
const btcRet1 = [], takerBuyR = [], btcTakerBuyR = [], volSpike = [];
for (let i = startC; i < endC; i++) {
  const r = aligned[i];
  const r1 = (r.close - r.open) / r.open;
  const br1 = (r.btcClose - r.btcOpen) / r.btcOpen;
  const tbr = r.vol > 0 ? r.takerBuyBase / r.vol : 0.5;
  const btbr = r.btcVol > 0 ? r.btcTakerBuyBase / r.btcVol : 0.5;
  const vs = avgVol20[i] > 0 ? r.vol / avgVol20[i] : 1;
  taoRet1.push(r1);
  btcRet1.push(br1);
  takerBuyR.push(tbr);
  btcTakerBuyR.push(btbr);
  volSpike.push(vs);
  taoRetN1.push((aligned[i + 1].close - r.close) / r.close);
  taoRetN2.push((aligned[i + 2].close - r.close) / r.close);
  taoRetN3.push((aligned[i + 3].close - r.close) / r.close);
  taoRetN5.push((aligned[i + 5].close - r.close) / r.close);
  taoRetN15.push((aligned[i + 15].close - r.close) / r.close);
}

const correlations = {
  sameMin_TAO_vs_BTC: corrWithT(taoRet1, btcRet1),
  next1m_TAO_vs_curr1m_TAO: corrWithT(taoRetN1, taoRet1),
  next2m_TAO_vs_curr1m_TAO: corrWithT(taoRetN2, taoRet1),
  next3m_TAO_vs_curr1m_TAO: corrWithT(taoRetN3, taoRet1),
  next5m_TAO_vs_curr1m_TAO: corrWithT(taoRetN5, taoRet1),
  next15m_TAO_vs_curr1m_TAO: corrWithT(taoRetN15, taoRet1),
  next1m_TAO_vs_curr1m_BTC: corrWithT(taoRetN1, btcRet1),
  next2m_TAO_vs_curr1m_BTC: corrWithT(taoRetN2, btcRet1),
  next5m_TAO_vs_curr1m_BTC: corrWithT(taoRetN5, btcRet1),
  next1m_TAO_vs_curr_takerBuyRatio: corrWithT(taoRetN1, takerBuyR),
  next2m_TAO_vs_curr_takerBuyRatio: corrWithT(taoRetN2, takerBuyR),
  next5m_TAO_vs_curr_takerBuyRatio: corrWithT(taoRetN5, takerBuyR),
  next1m_TAO_vs_curr_BTC_takerBuyRatio: corrWithT(taoRetN1, btcTakerBuyR),
  next1m_TAO_vs_volSpike: corrWithT(taoRetN1, volSpike),
};

// 5. Conditional Tail Event Table (what actually happens after BIG moves?)
function tailAvg(label, pred) {
  const n1 = [], n2 = [], n5 = [], n15 = [];
  for (let i = 25; i < aligned.length - 16; i++) {
    if (pred(i)) {
      const c = aligned[i].close;
      n1.push((aligned[i + 1].close - c) / c * 100);
      n2.push((aligned[i + 2].close - c) / c * 100);
      n5.push((aligned[i + 5].close - c) / c * 100);
      n15.push((aligned[i + 15].close - c) / c * 100);
    }
  }
  return {
    event: label,
    count: n1.length,
    avgNext1mPct: +mean(n1).toFixed(4),
    avgNext2mPct: +mean(n2).toFixed(4),
    avgNext5mPct: +mean(n5).toFixed(4),
    avgNext15mPct: +mean(n15).toFixed(4),
  };
}

const tailEvents = [
  tailAvg('TAO 1m drop <= -0.5%', i => (aligned[i].close - aligned[i].open) / aligned[i].open <= -0.005),
  tailAvg('TAO 1m drop <= -0.8%', i => (aligned[i].close - aligned[i].open) / aligned[i].open <= -0.008),
  tailAvg('TAO 1m drop <= -1.0%', i => (aligned[i].close - aligned[i].open) / aligned[i].open <= -0.010),
  tailAvg('TAO 1m pump >= +0.5%', i => (aligned[i].close - aligned[i].open) / aligned[i].open >= 0.005),
  tailAvg('TAO 1m pump >= +0.8%', i => (aligned[i].close - aligned[i].open) / aligned[i].open >= 0.008),
  tailAvg('TAO 1m pump >= +1.0%', i => (aligned[i].close - aligned[i].open) / aligned[i].open >= 0.010),
  tailAvg('BTC 1m pump >= +0.3%', i => (aligned[i].btcClose - aligned[i].btcOpen) / aligned[i].btcOpen >= 0.003),
  tailAvg('BTC 1m pump >= +0.5%', i => (aligned[i].btcClose - aligned[i].btcOpen) / aligned[i].btcOpen >= 0.005),
  tailAvg('BTC 1m pump >= +0.3% & TAO lagged (<+0.1%)', i => {
    const br = (aligned[i].btcClose - aligned[i].btcOpen) / aligned[i].btcOpen;
    const tr = (aligned[i].close - aligned[i].open) / aligned[i].open;
    return br >= 0.003 && tr < 0.001;
  }),
  tailAvg('BTC 1m drop <= -0.3%', i => (aligned[i].btcClose - aligned[i].btcOpen) / aligned[i].btcOpen <= -0.003),
  tailAvg('BTC 1m drop <= -0.5%', i => (aligned[i].btcClose - aligned[i].btcOpen) / aligned[i].btcOpen <= -0.005),
  tailAvg('Vol>=4x & TakerBuy>=0.70 & ret>0', i => {
    const r = aligned[i];
    return avgVol20[i] > 0 && r.vol / avgVol20[i] >= 4 && r.takerBuyBase / (r.vol || 1) >= 0.70 && r.close > r.open;
  }),
  tailAvg('Vol>=4x & TakerBuy<=0.30 & ret<0', i => {
    const r = aligned[i];
    return avgVol20[i] > 0 && r.vol / avgVol20[i] >= 4 && r.takerBuyBase / (r.vol || 1) <= 0.30 && r.close < r.open;
  }),
];

// 6. Strategy Backtests (Train: Sep+Oct, Out-of-Sample: Nov)
const fixedBacktests = [
  backtestLong('Flush Fade: TAO 1m <= -0.8% (hold 2m)', aligned, i => (aligned[i].close - aligned[i].open) / aligned[i].open <= -0.008, 2, splitIdx),
  backtestLong('Flush Fade: TAO 1m <= -0.8% (hold 5m)', aligned, i => (aligned[i].close - aligned[i].open) / aligned[i].open <= -0.008, 5, splitIdx),
  backtestLong('Flush Fade: TAO 1m <= -1.0% (hold 2m)', aligned, i => (aligned[i].close - aligned[i].open) / aligned[i].open <= -0.010, 2, splitIdx),
  backtestLong('Flush Fade: TAO 1m <= -1.0% (hold 5m)', aligned, i => (aligned[i].close - aligned[i].open) / aligned[i].open <= -0.010, 5, splitIdx),
  backtestLong('Flush Fade: TAO 1m <= -1.0% (hold 15m)', aligned, i => (aligned[i].close - aligned[i].open) / aligned[i].open <= -0.010, 15, splitIdx),
  backtestLong('3m Dip Fade: TAO 3m <= -1.2% (hold 5m)', aligned, i => (aligned[i].close - aligned[i - 3].close) / aligned[i - 3].close <= -0.012, 5, splitIdx),
  backtestLong('BTC Lead-Lag: BTC 1m>=+0.3% & TAO<+0.1% (hold 2m)', aligned, i => {
    const br = (aligned[i].btcClose - aligned[i].btcOpen) / aligned[i].btcOpen;
    const tr = (aligned[i].close - aligned[i].open) / aligned[i].open;
    return br >= 0.003 && tr < 0.001;
  }, 2, splitIdx),
  backtestLong('BTC Lead-Lag: BTC 1m>=+0.3% & TAO<+0.1% (hold 5m)', aligned, i => {
    const br = (aligned[i].btcClose - aligned[i].btcOpen) / aligned[i].btcOpen;
    const tr = (aligned[i].close - aligned[i].open) / aligned[i].open;
    return br >= 0.003 && tr < 0.001;
  }, 5, splitIdx),
  backtestLong('BTC Lead-Lag: BTC 1m>=+0.5% (hold 2m)', aligned, i => (aligned[i].btcClose - aligned[i].btcOpen) / aligned[i].btcOpen >= 0.005, 2, splitIdx),
  backtestLong('Momentum: Vol>=4x & TakerBuy>=0.70 & Green (hold 2m)', aligned, i => {
    const r = aligned[i];
    return avgVol20[i] > 0 && r.vol / avgVol20[i] >= 4 && r.takerBuyBase / (r.vol || 1) >= 0.70 && r.close > r.open;
  }, 2, splitIdx),
  backtestLong('Momentum: Vol>=4x & TakerBuy>=0.70 & Green (hold 5m)', aligned, i => {
    const r = aligned[i];
    return avgVol20[i] > 0 && r.vol / avgVol20[i] >= 4 && r.takerBuyBase / (r.vol || 1) >= 0.70 && r.close > r.open;
  }, 5, splitIdx),
  backtestLong('RSI(14) < 20 Oversold Bounce (hold 5m)', aligned, i => rsi14[i] < 20, 5, splitIdx),
  backtestLong('RSI(14) < 20 Oversold Bounce (hold 15m)', aligned, i => rsi14[i] < 20, 15, splitIdx),
  backtestLong('RSI(14) < 25 & US Session 13-22 UTC (hold 10m)', aligned, i => {
    const h = new Date(aligned[i].ts).getUTCHours();
    return rsi14[i] < 25 && h >= 13 && h <= 22;
  }, 10, splitIdx),
  backtestLong('EMA 9/21 Cross Up + Vol>=2x (hold 15m)', aligned, i => ema9[i] > ema21[i] && ema9[i - 1] <= ema21[i - 1] && avgVol20[i] > 0 && aligned[i].vol / avgVol20[i] >= 2, 15, splitIdx),
];

const barrierBacktests = [
  backtestBarrier('Flush Fade <= -0.8% TP/SL', aligned, i => (aligned[i].close - aligned[i].open) / aligned[i].open <= -0.008, 0.006, 0.006, 10, splitIdx),
  backtestBarrier('Flush Fade <= -1.0% TP/SL', aligned, i => (aligned[i].close - aligned[i].open) / aligned[i].open <= -0.010, 0.008, 0.006, 15, splitIdx),
  backtestBarrier('BTC>=+0.3% & TAO lagged TP/SL', aligned, i => {
    const br = (aligned[i].btcClose - aligned[i].btcOpen) / aligned[i].btcOpen;
    const tr = (aligned[i].close - aligned[i].open) / aligned[i].open;
    return br >= 0.003 && tr < 0.001;
  }, 0.005, 0.004, 10, splitIdx),
  backtestBarrier('RSI < 20 Bounce TP/SL', aligned, i => rsi14[i] < 20, 0.006, 0.005, 15, splitIdx),
  backtestBarrier('RSI < 20 & Vol>=3x Panic TP/SL', aligned, i => rsi14[i] < 20 && avgVol20[i] > 0 && aligned[i].vol / avgVol20[i] >= 3, 0.008, 0.006, 15, splitIdx),
];

// 7. Quick Walk-Forward Logistic Check (simple hand-coded feature weights tested OOS?)
// Actually, check if ANY combo of simple mean reversion holds across BOTH Sep, Oct, Nov separately!
const perMonthFlush = (threshold, hold) => MONTHS.map(m => {
  const [yr, mo] = m.split('-').map(Number);
  const s = Date.UTC(yr, mo - 1, 1);
  const e = Date.UTC(yr, mo, 1);
  const rets = [];
  let i = 30;
  while (i < aligned.length - hold - 1) {
    if (aligned[i].ts >= s && aligned[i].ts < e && (aligned[i].close - aligned[i].open) / aligned[i].open <= threshold) {
      const entry = aligned[i + 1].open;
      const exit = aligned[i + 1 + hold - 1].close;
      rets.push((exit - entry) / entry);
      i += hold;
    } else i++;
  }
  return {
    month: m,
    trades: rets.length,
    avgGrossPct: +(mean(rets) * 100).toFixed(4),
    avgNet015Pct: +((mean(rets) - 0.0015) * 100).toFixed(4),
    avgNet0206Pct: +((mean(rets) - 0.00206) * 100).toFixed(4),
  };
});

const report = {
  dataset: {
    totalAlignedBars: aligned.length,
    fromUTC: new Date(aligned[0].ts).toISOString(),
    toUTC: new Date(aligned[aligned.length - 1].ts).toISOString(),
    minPrice: minP,
    maxPrice: maxP,
    avg1mRangePct: +mean(ranges1m).toFixed(4),
    median1mRangePct: +quantile(sortedR1, 0.5).toFixed(4),
    p90_1mRangePct: +quantile(sortedR1, 0.9).toFixed(4),
    p99_1mRangePct: +quantile(sortedR1, 0.99).toFixed(4),
    avg1mQuoteVolUSDT: Math.round(totalVol / aligned.length),
    avg1mTrades: Math.round(totalTrades / aligned.length),
    zeroVolBars,
  },
  monthlySummary,
  horizonFeasibility,
  top6HoursUTC: hourlySorted.slice(0, 6),
  bottom6HoursUTC: hourlySorted.slice(-6),
  dowStats,
  correlations,
  tailEvents,
  fixedBacktests,
  barrierBacktests,
  perMonthFlushChecks: {
    drop08_hold2: perMonthFlush(-0.008, 2),
    drop10_hold2: perMonthFlush(-0.010, 2),
    drop10_hold5: perMonthFlush(-0.010, 5),
    drop10_hold15: perMonthFlush(-0.010, 15),
  },
};

fs.writeFileSync('research/analysis_90d.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
