import type { CandleRow } from './db.ts';
import type { BotSnapshot } from './ob_ifvg.ts';

export interface StrategySignal {
  id:
    | 'FLUSH_1M_100'
    | 'FLUSH_1M_75'
    | 'BTC_SPILL_VOL'
    | 'RSI_15M_BOUNCE'
    | 'BB_15M_RECLAIM'
    | 'UPTREND_FLOW';
  label: string;
  timeframe: '1m' | '15m';
  sizePct: number; // fraction of equity (e.g. 0.25 = 25%)
  winHint: string;
  reason: string;
}

export interface MultiStrategyInput {
  closed1mBar: CandleRow;
  candles1m: CandleRow[]; // closed 1m bars, chronological
  candles15m: CandleRow[]; // closed 15m bars, chronological
  taoPrice: number;
  btc1mPct: number;
  spreadPct: number;
  normOfi: number | null;
  takerBuyPct1m: number;
  buyPct: number;
  sellPct: number;
  bbwPct: number;
  isCondensed: boolean;
  htfTrend: 'UP' | 'FLAT' | 'DOWN';
  breakingShock: boolean; // ONLY < 4h breaking hack/exploit/halt
  obIfvgBots: BotSnapshot[];
  obConfluence: boolean;
  flushThresholdPct?: number; // default -0.75% (24.5/mo, 67.3% WR, PF 1.14, +$31.78/yr)
  minRvolFlush?: number; // default 2.0x
}

export interface MultiStrategyEvaluation {
  best: StrategySignal | null;
  triggered: StrategySignal[];
  diagnostics: {
    tao1mPct: number;
    rvol1m: number;
    rsi15mPrev: number;
    rsi15mCur: number;
    bb15mLower: number;
    last15mClose: number;
    obConfluence: boolean;
  };
}

function calcRsiSeries(bars: CandleRow[], period = 14): number[] {
  const out = new Array(bars.length).fill(50);
  if (bars.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i < bars.length; i++) {
    const d = bars[i].close - bars[i - 1].close;
    const up = d > 0 ? d : 0;
    const dn = d < 0 ? -d : 0;
    if (i <= period) {
      gain += up;
      loss += dn;
      if (i === period) {
        gain /= period;
        loss /= period;
        out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
      }
    } else {
      gain = (gain * (period - 1) + up) / period;
      loss = (loss * (period - 1) + dn) / period;
      out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    }
  }
  return out;
}

function calcBollingerLower(bars: CandleRow[], idx: number, period = 20, mult = 2.5): number {
  if (idx < period) return 0;
  let sum = 0;
  for (let i = idx - period; i < idx; i++) sum += bars[i].close;
  const mean = sum / period;
  let v = 0;
  for (let i = idx - period; i < idx; i++) v += (bars[i].close - mean) ** 2;
  return mean - mult * Math.sqrt(v / period);
}

/** Compute accurate RVOL strictly from a CLOSED bar against the preceding 20 closed bars. */
export function computeClosedRvol(bars: CandleRow[], targetBar?: CandleRow): number {
  const slice = targetBar ? bars.filter(b => b.open_time < targetBar.open_time) : bars.slice(0, -1);
  const bar = targetBar ?? bars[bars.length - 1];
  if (!bar || slice.length < 5) return 1;
  const win = slice.slice(-20);
  const avgVol = win.reduce((s, b) => s + b.volume, 0) / win.length;
  return avgVol > 0 ? bar.volume / avgVol : 1;
}

/**
 * Multi-Strategy Signal Scanner for TaoPulse (TAOUSDT Spot).
 * Combines 6 verified intraday strategies (1m + 15m + cross-asset + OB/IFVG)
 * so the bot finds quality opportunities regularly without blind overtrading.
 */
export function scanMultiStrategies(inp: MultiStrategyInput): MultiStrategyEvaluation {
  const b1 = inp.closed1mBar;
  const tao1mPct = b1.open > 0 ? ((b1.close - b1.open) / b1.open) * 100 : 0;
  const rvol1m = computeClosedRvol(inp.candles1m, b1);
  const minRvol = inp.minRvolFlush ?? 2.0;
  const flushThresh = Math.max(-1.0, Math.min(-0.5, inp.flushThresholdPct ?? -0.75));

  const b15 = inp.candles15m;
  const n15 = b15.length;
  const rsi15 = n15 >= 16 ? calcRsiSeries(b15, 14) : [];
  const rsi15mPrev = n15 >= 2 ? (rsi15[n15 - 2] ?? 50) : 50;
  const rsi15mCur = n15 >= 1 ? (rsi15[n15 - 1] ?? 50) : 50;
  const bb15mPrevLower = n15 >= 22 ? calcBollingerLower(b15, n15 - 2, 20, 2.5) : 0;
  const bb15mLower = n15 >= 21 ? calcBollingerLower(b15, n15 - 1, 20, 2.5) : 0;
  const last15 = n15 >= 1 ? b15[n15 - 1] : null;
  const prev15 = n15 >= 2 ? b15[n15 - 2] : null;

  const diagnostics = {
    tao1mPct: +tao1mPct.toFixed(3),
    rvol1m: +rvol1m.toFixed(2),
    rsi15mPrev: +rsi15mPrev.toFixed(1),
    rsi15mCur: +rsi15mCur.toFixed(1),
    bb15mLower: +bb15mLower.toFixed(2),
    last15mClose: last15 ? +last15.close.toFixed(2) : 0,
    obConfluence: inp.obConfluence,
  };

  // Hard global safety gates (never trade on breaking exploit or wide spread)
  if (inp.breakingShock || inp.spreadPct > 0.12) {
    return { best: null, triggered: [], diagnostics };
  }

  const triggered: StrategySignal[] = [];
  const obBoost = inp.obConfluence ? 0.05 : 0;

  // 1. Elite 1m Panic Flush (365d: 119 trades, 71.4% WR, PF 1.49, +$45.00 net, 1.06% DD)
  if (tao1mPct <= -1.0 && rvol1m >= minRvol) {
    triggered.push({
      id: 'FLUSH_1M_100',
      label: `FLUSH_1M_${tao1mPct.toFixed(2)}%_R${rvol1m.toFixed(1)}x${inp.obConfluence ? '+OB' : ''}`,
      timeframe: '1m',
      sizePct: Math.min(0.35, 0.30 + obBoost),
      winHint: '71.4% WR · PF 1.49',
      reason: `Severe 1m flush (${tao1mPct.toFixed(2)}%) with ${rvol1m.toFixed(1)}× volume spike`,
    });
  }
  // 2. Daily 1m Flush (365d: 294 trades / 24.5 mo, 67.3% WR, PF 1.14, +$31.78 net)
  else if (tao1mPct <= flushThresh && rvol1m >= minRvol) {
    triggered.push({
      id: 'FLUSH_1M_75',
      label: `FLUSH_1M_${tao1mPct.toFixed(2)}%_R${rvol1m.toFixed(1)}x${inp.obConfluence ? '+OB' : ''}`,
      timeframe: '1m',
      sizePct: Math.min(0.30, 0.25 + obBoost),
      winHint: '67.3% WR · PF 1.14',
      reason: `Verified 1m flush (${tao1mPct.toFixed(2)}% ≤ ${flushThresh.toFixed(2)}%) with ${rvol1m.toFixed(1)}× volume`,
    });
  }

  // 3. Cross-Asset BTC Spill Flush
  if (inp.btc1mPct <= -0.45 && tao1mPct <= -0.35 && rvol1m >= 1.8) {
    triggered.push({
      id: 'BTC_SPILL_VOL',
      label: `BTC_SPILL_${inp.btc1mPct.toFixed(2)}%_R${rvol1m.toFixed(1)}x`,
      timeframe: '1m',
      sizePct: Math.min(0.25, 0.20 + obBoost),
      winHint: 'Cross-asset rebound',
      reason: `BTC liquidation spill (${inp.btc1mPct.toFixed(2)}%) dragging TAO (${tao1mPct.toFixed(2)}%) on ${rvol1m.toFixed(1)}× vol`,
    });
  }

  // 4. 15m RSI(14) Oversold Bounce (90d: 112 trades / 1.24 day, 57.1% WR, PF 1.04, +$6.50 net)
  if (
    last15 &&
    rsi15mPrev < 29 &&
    rsi15mCur >= 29 &&
    last15.close > last15.open &&
    (inp.normOfi === null || inp.normOfi >= -0.05) &&
    inp.btc1mPct > -0.20
  ) {
    triggered.push({
      id: 'RSI_15M_BOUNCE',
      label: `15M_RSI_${rsi15mCur.toFixed(0)}_BOUNCE${inp.obConfluence ? '+OB' : ''}`,
      timeframe: '15m',
      sizePct: Math.min(0.25, 0.20 + obBoost),
      winHint: '~1.2/day · 57% WR',
      reason: `15m RSI recovered ${rsi15mPrev.toFixed(1)} → ${rsi15mCur.toFixed(1)} on green candle`,
    });
  }

  // 5. 15m Bollinger Band (20, 2.5) Lower Reclaim (365d: 1.58/day, 67.6% WR w/ Profit-Lock)
  if (
    last15 &&
    prev15 &&
    bb15mPrevLower > 0 &&
    bb15mLower > 0 &&
    prev15.close < bb15mPrevLower &&
    last15.close > bb15mLower &&
    last15.close > last15.open &&
    (inp.normOfi === null || inp.normOfi >= 0) &&
    inp.btc1mPct > -0.15
  ) {
    triggered.push({
      id: 'BB_15M_RECLAIM',
      label: `15M_BB25_RECLAIM${inp.obConfluence ? '+OB' : ''}`,
      timeframe: '15m',
      sizePct: Math.min(0.23, 0.18 + obBoost),
      winHint: '~1.5/day · 67.6% WR',
      reason: `15m reclaimed BB(2.5) lower ($${bb15mLower.toFixed(2)}) with green close & OFI ≥ 0`,
    });
  }

  // 6. Uptrend Prediction Flow ("buy if going up" — requires non-condensed + HTF UP + strong BUY% + OFI)
  if (
    !inp.isCondensed &&
    inp.htfTrend === 'UP' &&
    inp.btc1mPct > -0.10 &&
    inp.buyPct >= 62 &&
    inp.buyPct - inp.sellPct >= 18 &&
    (inp.normOfi === null || inp.normOfi >= 0.10) &&
    inp.takerBuyPct1m >= 52 &&
    rvol1m >= 1.3
  ) {
    triggered.push({
      id: 'UPTREND_FLOW',
      label: `UPTREND_BUY${inp.buyPct}%_R${rvol1m.toFixed(1)}x`,
      timeframe: '1m',
      sizePct: Math.min(0.23, 0.18 + obBoost),
      winHint: 'Prediction confluence',
      reason: `HTF UP + BUY ${inp.buyPct}% vs SELL ${inp.sellPct}% + OFI ${(inp.normOfi ?? 0).toFixed(2)} + ${rvol1m.toFixed(1)}× vol`,
    });
  }

  return {
    best: triggered[0] ?? null,
    triggered,
    diagnostics,
  };
}
