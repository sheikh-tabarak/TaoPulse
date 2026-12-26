import fs from 'node:fs';
import path from 'node:path';

interface HorizonStat {
  n: number;
  upPct: number;
  avgRetPct: number;
  avgAbsPct: number;
  winNet015Pct: number;
  winNet020Pct: number;
}

interface HistoricalBuckets {
  source: string;
  totalBars: number;
  buckets: Record<string, { label: string; horizons: Record<string, HorizonStat> }>;
  hourly: Array<{ hourUTC: number; avg1mRangePct: number; pctRangeGte026: number }>;
}

interface WindowData {
  bars: number;
  avg1mRangePct: number;
  avg1mVolUSDT: number;
  autocorr1m: number;
  buckets: Record<string, { label: string; horizons: Record<string, HorizonStat> }>;
}

interface RegimeBuckets {
  updatedAt: string;
  fromUTC: string;
  toUTC: string;
  totalTao1mBars: number;
  windows: { all: WindowData; d90: WindowData; d30: WindowData; d7: WindowData };
  hourly: Array<{ hourUTC: number; avg1mRangePct: number; pctRangeGte026: number }>;
}

let cachedRegime: RegimeBuckets | null = null;
let cachedMtime = 0;

function loadRegime(): RegimeBuckets | null {
  const rp = path.resolve('data/regime_buckets.json');
  if (fs.existsSync(rp)) {
    try {
      const mtime = fs.statSync(rp).mtimeMs;
      if (!cachedRegime || mtime !== cachedMtime) {
        cachedRegime = JSON.parse(fs.readFileSync(rp, 'utf8')) as RegimeBuckets;
        cachedMtime = mtime;
      }
      return cachedRegime;
    } catch {}
  }
  const lp = path.resolve('data/historical_buckets.json');
  if (!fs.existsSync(lp)) return null;
  try {
    const legacy = JSON.parse(fs.readFileSync(lp, 'utf8')) as HistoricalBuckets;
    const w: WindowData = { bars: legacy.totalBars, avg1mRangePct: 0.136, avg1mVolUSDT: 17000, autocorr1m: -0.027, buckets: legacy.buckets };
    return {
      updatedAt: new Date().toISOString(),
      fromUTC: '',
      toUTC: '',
      totalTao1mBars: legacy.totalBars,
      windows: { all: w, d90: w, d30: w, d7: w },
      hourly: legacy.hourly,
    };
  } catch {
    return null;
  }
}

export function classifyReturnBucket(retPct: number): string {
  if (retPct <= -1.0) return 'drop_extreme';
  if (retPct <= -0.5) return 'drop_hard';
  if (retPct <= -0.2) return 'drop_mid';
  if (retPct <= -0.05) return 'drop_small';
  if (retPct < 0.05) return 'flat';
  if (retPct < 0.2) return 'up_small';
  if (retPct < 0.5) return 'up_mid';
  if (retPct < 1.0) return 'up_hard';
  return 'up_extreme';
}

export interface ReadinessInput {
  tao1mPct: number;
  tao5mPct: number;
  tao15mPct: number;
  tao24hPct: number;
  rsi14: number;
  ema9: number;
  ema21: number;
  rvol20m: number;
  btc1mPct: number;
  btc24hPct: number;
  aiPeers24hAvgPct: number;
  render24hPct: number;
  eth24hPct: number;
  volRange20mPct: number;
  spreadPct: number;
  imbalance5: number;
  imbalance20: number;
  normOfi: number | null;
  top3BidDepthUsd: number;
  top3DepthRatio: number; // vs 5m median (1.0 = normal)
  vpin: number | null;
  sweepSlippageBp: number | null;
  takerBuyPct1m: number;
  cvd1m: number;
  fundingRate: number;
  basisPct: number;
  oiDeltaPct: number;
  longLiqUsd15m: number;
  shortLiqUsd15m: number;
  fngValue: number;
  fngLabel: string;
  newsAvgScore: number;
  newsTaoCount: number;
  newsShockRisk: boolean;
  v508BurnTaoDay: number;
  hourUTC: number;
  dayOfWeekUTC: number;
  feeRtPct: number;
  horizonMin: number;
  regimeMode?: 'AUTO' | 'd7' | 'd30' | 'd90' | 'all';
}

export interface FactorItem {
  category: string;
  name: string;
  value: string;
  weightPct: number;
  buyImpact: number;  // contribution to BUY%
  sellImpact: number; // contribution to SELL%
  delta: number;      // legacy readiness delta
  signal: 'BULL' | 'BEAR' | 'NEUTRAL';
}

export interface ReadinessResult {
  score: number;
  buyPct: number;
  sellPct: number;
  buyBasePct: number;
  sellBasePct: number;
  totalBuyAdj: number;
  totalSellAdj: number;
  spotSignal: 'BUY NOW' | 'SELL NOW' | 'WAIT (HOLD USDT)';
  call: 'BUY' | 'DOWN' | 'SKIP';
  verdict: string;
  confidencePct: number;
  horizonMin: number;
  feeHurdlePct: number;
  historicalSource: string;
  activeRegime: {
    mode: string;
    chosenWindow: 'd7' | 'd30' | 'd90' | 'all';
    reason: string;
    volDriftVsAllPct: number;
    autocorrDrift: boolean;
    totalBars: number;
    fromDate: string;
    toDate: string;
    windows: Record<string, { bars: number; avg1mRangePct: number; avg1mVolUSDT: number; autocorr1m: number }>;
  } | null;
  historicalBucket: {
    id: string;
    label: string;
    n: number;
    upPct: number;
    avgRetPct: number;
    avgAbsPct: number;
    beatFeePct: number;
    horizons: Record<string, HorizonStat>;
  } | null;
  hourStats: { hourUTC: number; avg1mRangePct: number; pctRangeGte026: number } | null;
  factors: FactorItem[];
  factorsCount: number;
  summary: string;
  formulaNote: string;
}

export function evaluateReadiness(inp: ReadinessInput): ReadinessResult {
  const rb = loadRegime();
  const hKey = String([1, 2, 5, 15].includes(inp.horizonMin) ? inp.horizonMin : 1);
  const bucketId = classifyReturnBucket(inp.tao1mPct);
  const mode = inp.regimeMode ?? 'AUTO';

  let chosenWindow: 'd7' | 'd30' | 'd90' | 'all' = 'all';
  let regimeReason = 'Matching long-term baseline';
  let volDriftVsAllPct = 0;
  let autocorrDrift = false;

  if (rb) {
    const wAll = rb.windows.all;
    const w90 = rb.windows.d90;
    const w30 = rb.windows.d30;
    const w7 = rb.windows.d7;
    const refRange = wAll.avg1mRangePct || 0.136;
    const d7Drift = ((w7.avg1mRangePct - refRange) / refRange) * 100;
    const d30Drift = ((w30.avg1mRangePct - refRange) / refRange) * 100;
    const liveDrift = inp.volRange20mPct > 0 ? ((inp.volRange20mPct - refRange) / refRange) * 100 : 0;
    volDriftVsAllPct = +(d30Drift).toFixed(1);
    autocorrDrift = (w7.autocorr1m * wAll.autocorr1m < 0) || Math.abs(w7.autocorr1m - wAll.autocorr1m) >= 0.04;

    if (mode !== 'AUTO' && rb.windows[mode]) {
      chosenWindow = mode;
      regimeReason = `Manual override → using ${mode.toUpperCase()} window`;
    } else {
      // Adaptive drift detection: switch to shorter window when market behavior shifts >25% or autocorrelation flips!
      if ((Math.abs(d7Drift) >= 35 || Math.abs(liveDrift) >= 50 || autocorrDrift) && w7.buckets[bucketId]?.horizons[hKey]?.n >= 20) {
        chosenWindow = 'd7';
        regimeReason = autocorrDrift
          ? `Drift detected (7d autocorr ${w7.autocorr1m} vs all ${wAll.autocorr1m}) → following 7d`
          : `Vol shift (7d ${d7Drift >= 0 ? '+' : ''}${d7Drift.toFixed(0)}% vs all) → following 7d`;
      } else if (Math.abs(d30Drift) >= 22 && w30.buckets[bucketId]?.horizons[hKey]?.n >= 25) {
        chosenWindow = 'd30';
        regimeReason = `Regime shift (30d ${d30Drift >= 0 ? '+' : ''}${d30Drift.toFixed(0)}% vs all) → following 30d`;
      } else if (w90.buckets[bucketId]?.horizons[hKey]?.n >= 40) {
        chosenWindow = 'd90';
        regimeReason = `Balanced recent regime (30d drift ${d30Drift >= 0 ? '+' : ''}${d30Drift.toFixed(0)}%) → following 90d`;
      } else {
        chosenWindow = 'all';
        regimeReason = `Rare pattern — using full history (${wAll.bars.toLocaleString()} bars) for statistical safety`;
      }
    }
  }

  const chosenData = rb?.windows[chosenWindow] ?? rb?.windows.all ?? null;
  const bucketObj = chosenData?.buckets[bucketId] ?? rb?.windows.all.buckets[bucketId] ?? null;
  const hStat = bucketObj?.horizons[hKey] ?? null;
  const hourStat = rb?.hourly.find(x => x.hourUTC === inp.hourUTC) ?? null;
  const feeHurdlePct = inp.feeRtPct + Math.max(0, inp.spreadPct);

  const histUp = hStat?.upPct ?? 45;
  const beatFeePct = hStat
    ? (inp.feeRtPct <= 0.16 ? hStat.winNet015Pct : hStat.winNet020Pct)
    : 12;

  // Base probabilities directly from our 12-month 525,600-bar dataset
  const buyBasePct = +(histUp * 0.45 + beatFeePct * 0.55).toFixed(1);
  const sellBasePct = +((100 - histUp) * 0.60).toFixed(1);

  const factors: FactorItem[] = [];
  let readiness = 30;
  const add = (
    category: string,
    name: string,
    value: string,
    weightPct: number,
    buyImpact: number,
    sellImpact: number,
    readinessDelta: number,
    signal: 'BULL' | 'BEAR' | 'NEUTRAL',
  ) => {
    readiness += readinessDelta;
    factors.push({
      category,
      name,
      value,
      weightPct,
      buyImpact: +buyImpact.toFixed(1),
      sellImpact: +sellImpact.toFixed(1),
      delta: readinessDelta,
      signal,
    });
  };

  // 1. 1m Mean-Reversion / Panic Flush (Historical anchor)
  if (inp.tao1mPct <= -1.2) {
    add('Price / Hist', 'TAO 1m Return (Flush)', `${inp.tao1mPct.toFixed(2)}% (extreme)`, 18, 22, -16, 35, 'BULL');
  } else if (inp.tao1mPct <= -0.5) {
    add('Price / Hist', 'TAO 1m Return (Dip)', `${inp.tao1mPct.toFixed(2)}%`, 18, 10, -8, 18, 'BULL');
  } else if (inp.tao1mPct >= 1.0) {
    add('Price / Hist', 'TAO 1m Return (Spike)', `+${inp.tao1mPct.toFixed(2)}% (fade)`, 18, -10, 18, 12, 'BEAR');
  } else if (inp.tao1mPct >= 0.4) {
    add('Price / Hist', 'TAO 1m Return', `+${inp.tao1mPct.toFixed(2)}%`, 18, -5, 10, 4, 'BEAR');
  } else {
    add('Price / Hist', 'TAO 1m Return', `${inp.tao1mPct >= 0 ? '+' : ''}${inp.tao1mPct.toFixed(2)}% (flat)`, 18, -3, 2, -12, 'NEUTRAL');
  }

  // 2. Expected Move vs Fee + Spread Hurdle
  const expectedMove = hStat?.avgAbsPct ?? inp.volRange20mPct * Math.sqrt(inp.horizonMin);
  const edgeRatio = feeHurdlePct > 0 ? expectedMove / feeHurdlePct : 1;
  if (edgeRatio >= 2.2) {
    add('Execution', 'Move vs Fee Hurdle', `${edgeRatio.toFixed(1)}× (${expectedMove.toFixed(2)}% vs ${feeHurdlePct.toFixed(2)}%)`, 12, 8, -2, 20, 'BULL');
  } else if (edgeRatio >= 1.2) {
    add('Execution', 'Move vs Fee Hurdle', `${edgeRatio.toFixed(1)}×`, 12, 2, 0, 6, 'NEUTRAL');
  } else {
    add('Execution', 'Move vs Fee Hurdle', `${edgeRatio.toFixed(1)}× (fee trap)`, 12, -8, 6, -16, 'BEAR');
  }

  // 3. 5m & 15m Short-Term Trend
  if (inp.tao5mPct <= -1.0 && inp.tao15mPct <= -1.5) {
    add('Technical', '5m / 15m Momentum', `${inp.tao5mPct.toFixed(2)}% / ${inp.tao15mPct.toFixed(2)}% (oversold)`, 6, 5, -4, 6, 'BULL');
  } else if (inp.tao5mPct >= 0.8 && inp.tao15mPct >= 1.5) {
    add('Technical', '5m / 15m Momentum', `+${inp.tao5mPct.toFixed(2)}% / +${inp.tao15mPct.toFixed(2)}% (hot)`, 6, -2, 6, 2, 'BEAR');
  } else {
    add('Technical', '5m / 15m Momentum', `${inp.tao5mPct >= 0 ? '+' : ''}${inp.tao5mPct.toFixed(2)}% / ${inp.tao15mPct >= 0 ? '+' : ''}${inp.tao15mPct.toFixed(2)}%`, 6, 0, 0, 0, 'NEUTRAL');
  }

  // 4. RSI(14) on 1m
  if (inp.rsi14 <= 25) {
    add('Technical', 'RSI (14, 1m)', `${inp.rsi14.toFixed(1)} (oversold)`, 5, 5, -5, 5, 'BULL');
  } else if (inp.rsi14 >= 75) {
    add('Technical', 'RSI (14, 1m)', `${inp.rsi14.toFixed(1)} (overbought)`, 5, -5, 6, 0, 'BEAR');
  } else {
    add('Technical', 'RSI (14, 1m)', `${inp.rsi14.toFixed(1)}`, 5, 0, 0, 0, 'NEUTRAL');
  }

  // 5. EMA 9 vs 21 (1m trend)
  const emaGapPct = inp.ema21 > 0 ? ((inp.ema9 - inp.ema21) / inp.ema21) * 100 : 0;
  if (emaGapPct >= 0.08) {
    add('Technical', 'EMA 9 / 21 Gap', `+${emaGapPct.toFixed(3)}% (uptrend)`, 4, 2, -2, 2, 'BULL');
  } else if (emaGapPct <= -0.08) {
    add('Technical', 'EMA 9 / 21 Gap', `${emaGapPct.toFixed(3)}% (downtrend)`, 4, -2, 3, -2, 'BEAR');
  } else {
    add('Technical', 'EMA 9 / 21 Gap', `${emaGapPct >= 0 ? '+' : ''}${emaGapPct.toFixed(3)}% (flat)`, 4, 0, 0, 0, 'NEUTRAL');
  }

  // 6. Relative Volume (20m)
  if (inp.rvol20m >= 3.0) {
    add('Technical', 'Volume Spike (RVOL)', `${inp.rvol20m.toFixed(1)}× avg`, 4, 3, 0, 6, 'BULL');
  } else if (inp.rvol20m < 0.5) {
    add('Technical', 'Volume Spike (RVOL)', `${inp.rvol20m.toFixed(1)}× (dry)`, 4, -3, 2, -4, 'BEAR');
  } else {
    add('Technical', 'Volume Spike (RVOL)', `${inp.rvol20m.toFixed(1)}×`, 4, 0, 0, 0, 'NEUTRAL');
  }

  // 7. Order Book Imbalance L5 & L20
  const imb20Pct = inp.imbalance20 * 100;
  const imb5Pct = inp.imbalance5 * 100;
  if (imb20Pct >= 20) {
    add('Microstruct', 'Order Book (L5 / L20)', `+${imb5Pct.toFixed(0)}% / +${imb20Pct.toFixed(0)}% bid`, 8, 6, -5, 6, 'BULL');
  } else if (imb20Pct <= -20) {
    add('Microstruct', 'Order Book (L5 / L20)', `${imb5Pct.toFixed(0)}% / ${imb20Pct.toFixed(0)}% ask`, 8, -5, 6, -2, 'BEAR');
  } else {
    add('Microstruct', 'Order Book (L5 / L20)', `${imb5Pct >= 0 ? '+' : ''}${imb5Pct.toFixed(0)}% / ${imb20Pct >= 0 ? '+' : ''}${imb20Pct.toFixed(0)}%`, 8, 0, 0, 0, 'NEUTRAL');
  }

  // 8. Live Spread Cost
  if (inp.spreadPct > 0.12) {
    add('Microstruct', 'Spread (Top of Book)', `${inp.spreadPct.toFixed(3)}% (wide!)`, 5, -9, 4, -14, 'BEAR');
  } else if (inp.spreadPct > 0.065) {
    add('Microstruct', 'Spread (Top of Book)', `${inp.spreadPct.toFixed(3)}%`, 5, -3, 1, -4, 'NEUTRAL');
  } else {
    add('Microstruct', 'Spread (Top of Book)', `${inp.spreadPct.toFixed(3)}% (1 tick)`, 5, 1, -1, 2, 'BULL');
  }

  // 9. Taker Buy Ratio & CVD 1m
  if (inp.takerBuyPct1m >= 72 && inp.tao1mPct < 0.05) {
    add('Microstruct', 'Taker Buy % / CVD', `${inp.takerBuyPct1m.toFixed(0)}% / ${inp.cvd1m >= 0 ? '+' : ''}${inp.cvd1m.toFixed(1)} (absorption)`, 5, -4, 5, -2, 'BEAR');
  } else if (inp.takerBuyPct1m <= 28 && inp.tao1mPct <= -0.25) {
    add('Microstruct', 'Taker Buy % / CVD', `${inp.takerBuyPct1m.toFixed(0)}% / ${inp.cvd1m.toFixed(1)} (panic sell)`, 5, 5, -4, 4, 'BULL');
  } else if (inp.takerBuyPct1m >= 62 && inp.tao1mPct > 0.05) {
    add('Microstruct', 'Taker Buy % / CVD', `${inp.takerBuyPct1m.toFixed(0)}% / +${inp.cvd1m.toFixed(1)} (buyers)`, 5, 2, -2, 2, 'BULL');
  } else {
    add('Microstruct', 'Taker Buy % / CVD', `${inp.takerBuyPct1m.toFixed(0)}% / ${inp.cvd1m >= 0 ? '+' : ''}${inp.cvd1m.toFixed(1)}`, 5, 0, 0, 0, 'NEUTRAL');
  }

  // 10. Cont-Kukanov-Stoikov Normalized OFI (from TAO_rebound_lab/signals.ts)
  if (inp.normOfi !== null) {
    if (inp.normOfi >= 0.4) {
      add('Microstruct', 'OFI (CKS Normalized)', `+${inp.normOfi.toFixed(2)} (bid pressure)`, 6, 5, -4, 6, 'BULL');
    } else if (inp.normOfi <= -0.4) {
      add('Microstruct', 'OFI (CKS Normalized)', `${inp.normOfi.toFixed(2)} (ask pressure)`, 6, -5, 5, -4, 'BEAR');
    } else {
      add('Microstruct', 'OFI (CKS Normalized)', `${inp.normOfi >= 0 ? '+' : ''}${inp.normOfi.toFixed(2)}`, 6, 0, 0, 0, 'NEUTRAL');
    }
  }

  // 11. Top-3-Tick Bid Depth & Replenishment (vs 5m median)
  if (inp.top3BidDepthUsd > 0) {
    const k = (inp.top3BidDepthUsd / 1000).toFixed(1);
    if (inp.top3DepthRatio < 0.55 || inp.top3BidDepthUsd < 2000) {
      add('Microstruct', 'Top-3-Tick Bid Depth', `$${k}K (${(inp.top3DepthRatio * 100).toFixed(0)}% med · thin!)`, 5, -6, 4, -8, 'BEAR');
    } else if (inp.top3DepthRatio >= 1.35) {
      add('Microstruct', 'Top-3-Tick Bid Depth', `$${k}K (${(inp.top3DepthRatio * 100).toFixed(0)}% med · strong)`, 5, 4, -3, 5, 'BULL');
    } else {
      add('Microstruct', 'Top-3-Tick Bid Depth', `$${k}K (${(inp.top3DepthRatio * 100).toFixed(0)}% med)`, 5, 0, 0, 0, 'NEUTRAL');
    }
  }

  // 12. VPIN Order-Flow Toxicity (volume-bucketed one-sidedness)
  if (inp.vpin !== null) {
    if (inp.vpin >= 0.72) {
      add('Microstruct', 'VPIN Toxicity', `${(inp.vpin * 100).toFixed(0)}% (toxic flow!)`, 4, -5, 4, -6, 'BEAR');
    } else if (inp.vpin <= 0.35) {
      add('Microstruct', 'VPIN Toxicity', `${(inp.vpin * 100).toFixed(0)}% (balanced)`, 4, 2, -1, 2, 'BULL');
    } else {
      add('Microstruct', 'VPIN Toxicity', `${(inp.vpin * 100).toFixed(0)}%`, 4, 0, 0, 0, 'NEUTRAL');
    }
  }

  // 13. Static Book Walk Sweep Slippage ($200 order)
  if (inp.sweepSlippageBp !== null) {
    if (inp.sweepSlippageBp > 8) {
      add('Execution', 'Sweep Slippage ($200)', `${inp.sweepSlippageBp.toFixed(1)} bp (high!)`, 4, -6, 2, -8, 'BEAR');
    } else {
      add('Execution', 'Sweep Slippage ($200)', `${inp.sweepSlippageBp.toFixed(1)} bp`, 4, 1, 0, 1, 'BULL');
    }
  }

  // 14. BTC 1m Lead-Lag (proven r=+0.60 same-min, t=+5.86 lead)
  if (inp.btc1mPct <= -0.45) {
    add('Cross-Asset', 'BTC 1m Lead-Lag', `${inp.btc1mPct.toFixed(2)}% (panic bounce)`, 8, 8, -5, 16, 'BULL');
  } else if (inp.btc1mPct >= 0.25) {
    add('Cross-Asset', 'BTC 1m Lead-Lag', `+${inp.btc1mPct.toFixed(2)}% (pushing up)`, 8, 5, -3, 8, 'BULL');
  } else if (inp.btc1mPct <= -0.18) {
    add('Cross-Asset', 'BTC 1m Lead-Lag', `${inp.btc1mPct.toFixed(2)}% (drag)`, 8, -4, 4, -2, 'BEAR');
  } else {
    add('Cross-Asset', 'BTC 1m Lead-Lag', `${inp.btc1mPct >= 0 ? '+' : ''}${inp.btc1mPct.toFixed(2)}%`, 8, 0, 0, 0, 'NEUTRAL');
  }

  // 11. AI Sector Basket (RENDER r=0.72, FET r=0.63, NEAR r=0.61)
  const relVsPeers = inp.tao24hPct - inp.aiPeers24hAvgPct;
  if (inp.aiPeers24hAvgPct >= 2.0) {
    add('AI Sector', 'AI Peers (RENDER/FET/NEAR)', `Avg +${inp.aiPeers24hAvgPct.toFixed(2)}% (RND ${inp.render24hPct >= 0 ? '+' : ''}${inp.render24hPct.toFixed(1)}%)`, 5, 4, -3, 4, 'BULL');
  } else if (inp.aiPeers24hAvgPct <= -2.0) {
    add('AI Sector', 'AI Peers (RENDER/FET/NEAR)', `Avg ${inp.aiPeers24hAvgPct.toFixed(2)}% (risk-off)`, 5, -4, 4, -4, 'BEAR');
  } else {
    add('AI Sector', 'AI Peers (RENDER/FET/NEAR)', `Avg ${inp.aiPeers24hAvgPct >= 0 ? '+' : ''}${inp.aiPeers24hAvgPct.toFixed(2)}% (RS ${relVsPeers >= 0 ? '+' : ''}${relVsPeers.toFixed(1)}%)`, 5, 0, 0, 0, 'NEUTRAL');
  }

  // 12. ETH / BTC Broad Market Trend (24h)
  const mktAvg = (inp.btc24hPct + inp.eth24hPct) / 2;
  if (mktAvg >= 2.0) {
    add('Cross-Asset', 'BTC / ETH 24h Beta', `BTC ${inp.btc24hPct >= 0 ? '+' : ''}${inp.btc24hPct.toFixed(1)}% · ETH ${inp.eth24hPct >= 0 ? '+' : ''}${inp.eth24hPct.toFixed(1)}%`, 3, 2, -1, 2, 'BULL');
  } else if (mktAvg <= -2.0) {
    add('Cross-Asset', 'BTC / ETH 24h Beta', `BTC ${inp.btc24hPct.toFixed(1)}% · ETH ${inp.eth24hPct.toFixed(1)}%`, 3, -3, 3, -3, 'BEAR');
  } else {
    add('Cross-Asset', 'BTC / ETH 24h Beta', `BTC ${inp.btc24hPct >= 0 ? '+' : ''}${inp.btc24hPct.toFixed(1)}% · ETH ${inp.eth24hPct >= 0 ? '+' : ''}${inp.eth24hPct.toFixed(1)}%`, 3, 0, 0, 0, 'NEUTRAL');
  }

  // 13. Funding Rate (Binance Futures)
  const frPct = inp.fundingRate * 100;
  if (frPct > 0.03) {
    add('Derivatives', 'Funding Rate (8h)', `+${frPct.toFixed(4)}% (longs crowded)`, 4, -5, 5, -5, 'BEAR');
  } else if (frPct < -0.01) {
    add('Derivatives', 'Funding Rate (8h)', `${frPct.toFixed(4)}% (short squeeze)`, 4, 5, -4, 5, 'BULL');
  } else {
    add('Derivatives', 'Funding Rate (8h)', `${frPct >= 0 ? '+' : ''}${frPct.toFixed(4)}% (neutral)`, 4, 0, 0, 0, 'NEUTRAL');
  }

  // 14. Spot vs Perp Basis & OI Delta
  if (inp.basisPct <= -0.15) {
    add('Derivatives', 'Basis & OI Shift', `Basis ${inp.basisPct.toFixed(3)}% · OI ${inp.oiDeltaPct >= 0 ? '+' : ''}${inp.oiDeltaPct.toFixed(2)}% (discount)`, 3, 3, -2, 3, 'BULL');
  } else if (inp.basisPct >= 0.15) {
    add('Derivatives', 'Basis & OI Shift', `Basis +${inp.basisPct.toFixed(3)}% · OI ${inp.oiDeltaPct >= 0 ? '+' : ''}${inp.oiDeltaPct.toFixed(2)}% (premium)`, 3, -2, 3, -1, 'BEAR');
  } else {
    add('Derivatives', 'Basis & OI Shift', `Basis ${inp.basisPct >= 0 ? '+' : ''}${inp.basisPct.toFixed(3)}% · OI ${inp.oiDeltaPct >= 0 ? '+' : ''}${inp.oiDeltaPct.toFixed(2)}%`, 3, 0, 0, 0, 'NEUTRAL');
  }

  // 15. Forced Liquidations (Last 15m via !forceOrder@arr)
  if (inp.longLiqUsd15m >= 25_000) {
    add('Derivatives', 'Liquidations (15m)', `Long $${(inp.longLiqUsd15m / 1000).toFixed(0)}K / Short $${(inp.shortLiqUsd15m / 1000).toFixed(0)}K (flush!)`, 5, 7, -5, 10, 'BULL');
  } else if (inp.shortLiqUsd15m >= 25_000) {
    add('Derivatives', 'Liquidations (15m)', `Short $${(inp.shortLiqUsd15m / 1000).toFixed(0)}K (squeeze peak)`, 5, -3, 5, 2, 'BEAR');
  } else {
    add('Derivatives', 'Liquidations (15m)', `L $${(inp.longLiqUsd15m / 1000).toFixed(0)}K / S $${(inp.shortLiqUsd15m / 1000).toFixed(0)}K`, 5, 0, 0, 0, 'NEUTRAL');
  }

  // 16. Crypto Fear & Greed Index
  if (inp.fngValue <= 25) {
    add('Sentiment', 'Fear & Greed Index', `${inp.fngValue} (${inp.fngLabel}) — contrarian`, 2, 2, -1, 2, 'BULL');
  } else if (inp.fngValue >= 75) {
    add('Sentiment', 'Fear & Greed Index', `${inp.fngValue} (${inp.fngLabel}) — frothy`, 2, -2, 3, -2, 'BEAR');
  } else {
    add('Sentiment', 'Fear & Greed Index', `${inp.fngValue} (${inp.fngLabel})`, 2, 0, 0, 0, 'NEUTRAL');
  }

  // 17. V508 Daily Burn / Net Issuance
  if (inp.v508BurnTaoDay >= 950) {
    add('On-Chain', 'V508 Burn Rate', `-${inp.v508BurnTaoDay.toFixed(0)} TAO/d (~${((inp.v508BurnTaoDay / 3600) * 100).toFixed(0)}% offset)`, 2, 1, -1, 1, 'BULL');
  } else {
    add('On-Chain', 'V508 Burn Rate', `-${inp.v508BurnTaoDay.toFixed(0)} TAO/d`, 2, 0, 0, 0, 'NEUTRAL');
  }

  // 18. Live News & Headline Sentiment (Google News TAO, Cointelegraph, Decrypt, Bittensor Blog)
  if (inp.newsShockRisk) {
    add('News', 'TAO News Sentiment (48h)', `SHOCK RISK · ${inp.newsAvgScore >= 0 ? '+' : ''}${inp.newsAvgScore.toFixed(2)} (${inp.newsTaoCount} TAO)`, 6, -12, 12, -18, 'BEAR');
  } else if (inp.newsAvgScore >= 0.4 && inp.newsTaoCount >= 1) {
    add('News', 'TAO News Sentiment (48h)', `+${inp.newsAvgScore.toFixed(2)} bullish (${inp.newsTaoCount} TAO)`, 6, 4, -3, 4, 'BULL');
  } else if (inp.newsAvgScore <= -0.4 && inp.newsTaoCount >= 1) {
    add('News', 'TAO News Sentiment (48h)', `${inp.newsAvgScore.toFixed(2)} bearish (${inp.newsTaoCount} TAO)`, 6, -5, 5, -4, 'BEAR');
  } else {
    add('News', 'TAO News Sentiment (48h)', `${inp.newsAvgScore >= 0 ? '+' : ''}${inp.newsAvgScore.toFixed(2)} neutral (${inp.newsTaoCount} TAO)`, 6, 0, 0, 0, 'NEUTRAL');
  }

  // 19. Session Hour (UTC) & Day of Week
  const isWeekend = inp.dayOfWeekUTC === 0 || inp.dayOfWeekUTC === 6;
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  if (hourStat && hourStat.avg1mRangePct >= 0.16 && !isWeekend) {
    add('Calendar', 'Session (UTC / Day)', `${String(inp.hourUTC).padStart(2, '0')}h ${dayNames[inp.dayOfWeekUTC]} (US peak)`, 4, 4, -2, 8, 'BULL');
  } else if ((hourStat && hourStat.avg1mRangePct <= 0.12) || isWeekend) {
    add('Calendar', 'Session (UTC / Day)', `${String(inp.hourUTC).padStart(2, '0')}h ${dayNames[inp.dayOfWeekUTC]} (quiet)`, 4, -4, 2, -6, 'BEAR');
  } else {
    add('Calendar', 'Session (UTC / Day)', `${String(inp.hourUTC).padStart(2, '0')}h ${dayNames[inp.dayOfWeekUTC]} (normal)`, 4, 0, 0, 0, 'NEUTRAL');
  }

  const totalBuyAdj = +factors.reduce((s, f) => s + f.buyImpact, 0).toFixed(1);
  const totalSellAdj = +factors.reduce((s, f) => s + f.sellImpact, 0).toFixed(1);

  const buyPct = Math.max(1, Math.min(99, Math.round(buyBasePct + totalBuyAdj)));
  const sellPct = Math.max(1, Math.min(99, Math.round(sellBasePct + totalSellAdj)));
  const score = Math.max(0, Math.min(100, Math.round(readiness)));

  let spotSignal: 'BUY NOW' | 'SELL NOW' | 'WAIT (HOLD USDT)' = 'WAIT (HOLD USDT)';
  let call: 'BUY' | 'DOWN' | 'SKIP' = 'SKIP';
  let verdict = 'WAIT · HOLD USDT (FEE TRAP)';
  if (buyPct >= 60 && score >= 55) {
    call = 'BUY';
    spotSignal = 'BUY NOW';
    verdict = `BUY NOW (${inp.horizonMin}m) · ${buyPct}%`;
  } else if (sellPct >= 68) {
    call = 'DOWN';
    spotSignal = 'SELL NOW';
    verdict = `SELL / DON'T BUY · ${sellPct}%`;
  } else if (score >= 45) {
    call = 'SKIP';
    verdict = 'MARGINAL · WAIT IN USDT';
  }

  const confidencePct = call === 'BUY' ? buyPct : (call === 'DOWN' ? sellPct : Math.max(buyPct, sellPct));
  const summary = hStat
    ? `Spot ${inp.horizonMin}m call: BUY ${buyPct}% vs SELL ${sellPct}% — In ${hStat.n.toLocaleString()} similar historical 1m bars (${bucketObj?.label}), price rose ${hStat.upPct}% (avg ${hStat.avgRetPct >= 0 ? '+' : ''}${hStat.avgRetPct.toFixed(3)}%), and ${beatFeePct}% beat a ${inp.feeRtPct.toFixed(2)}% fee.`
    : 'Using live multi-factor rules (historical lookup loading).';

  const formulaNote = `BUY% = Hist Base (${buyBasePct}%) ${totalBuyAdj >= 0 ? '+' : ''}${totalBuyAdj}% = ${buyPct}%   |   SELL% = Hist Base (${sellBasePct}%) ${totalSellAdj >= 0 ? '+' : ''}${totalSellAdj}% = ${sellPct}%`;

  return {
    score,
    buyPct,
    sellPct,
    buyBasePct,
    sellBasePct,
    totalBuyAdj,
    totalSellAdj,
    spotSignal,
    call,
    verdict,
    confidencePct,
    horizonMin: inp.horizonMin,
    feeHurdlePct,
    historicalSource: rb ? `${rb.totalTao1mBars.toLocaleString()} bars (${rb.fromUTC.slice(0, 10)}→${rb.toUTC.slice(0, 10)})` : 'Live rules',
    activeRegime: rb ? {
      mode,
      chosenWindow,
      reason: regimeReason,
      volDriftVsAllPct,
      autocorrDrift,
      totalBars: rb.totalTao1mBars,
      fromDate: rb.fromUTC.slice(0, 10),
      toDate: rb.toUTC.slice(0, 10),
      windows: {
        all: { bars: rb.windows.all.bars, avg1mRangePct: rb.windows.all.avg1mRangePct, avg1mVolUSDT: rb.windows.all.avg1mVolUSDT, autocorr1m: rb.windows.all.autocorr1m },
        d90: { bars: rb.windows.d90.bars, avg1mRangePct: rb.windows.d90.avg1mRangePct, avg1mVolUSDT: rb.windows.d90.avg1mVolUSDT, autocorr1m: rb.windows.d90.autocorr1m },
        d30: { bars: rb.windows.d30.bars, avg1mRangePct: rb.windows.d30.avg1mRangePct, avg1mVolUSDT: rb.windows.d30.avg1mVolUSDT, autocorr1m: rb.windows.d30.autocorr1m },
        d7: { bars: rb.windows.d7.bars, avg1mRangePct: rb.windows.d7.avg1mRangePct, avg1mVolUSDT: rb.windows.d7.avg1mVolUSDT, autocorr1m: rb.windows.d7.autocorr1m },
      },
    } : null,
    historicalBucket: hStat && bucketObj ? {
      id: bucketId,
      label: bucketObj.label,
      n: hStat.n,
      upPct: hStat.upPct,
      avgRetPct: hStat.avgRetPct,
      avgAbsPct: hStat.avgAbsPct,
      beatFeePct,
      horizons: bucketObj.horizons,
    } : null,
    hourStats: hourStat,
    factors,
    factorsCount: factors.length,
    summary,
    formulaNote,
  };
}
