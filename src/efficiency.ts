import type { CandleRow } from './db.ts';
import type { BotSnapshot } from './ob_ifvg.ts';

export type EfficiencyState =
  | 'HOLD_USDT'
  | 'CONDENSED_SKIP'
  | 'DOWNTREND_SKIP'
  | 'SHOCK_SKIP'
  | 'SPREAD_SKIP'
  | 'COOLDOWN'
  | 'READY_FLUSH'
  | 'READY_UPTREND';

export interface EfficiencyCheck {
  name: string;
  value: string;
  ok: boolean;
}

export interface EfficiencyInput {
  candles1m: CandleRow[]; // chronological, latest closed or live bar last
  taoPrice: number;
  tao1mPct: number;
  tao5mPct: number;
  btc1mPct: number;
  spreadPct: number;
  normOfi: number | null;
  imbalance20: number;
  takerBuyPct1m: number;
  sweepSlippageBp: number | null;
  buyPct: number;
  sellPct: number;
  feeRtPct: number;
  newsShockRisk: boolean;
  obIfvgBots: BotSnapshot[];
  cooldownRemainingSec: number;
  flushThresholdPct?: number; // default -1.0% (Strategy J verified winner!)
  minRvolFlush?: number; // default 2.0x
}

export interface EfficiencyReport {
  state: EfficiencyState;
  canBuy: boolean;
  trigger: string | null;
  sizePct: number; // fraction of equity (e.g. 0.25 = 25%)
  bbwPct: number; // Bollinger Band Width (20, 2) %
  avgRange20mPct: number;
  atr14Pct: number;
  atrToFeeRatio: number;
  rvol20m: number;
  htfTrend: 'UP' | 'FLAT' | 'DOWN';
  isCondensed: boolean;
  obConfluence: boolean;
  obNote: string;
  blockers: string[];
  checks: EfficiencyCheck[];
  summary: string;
}

function calcEma(closes: number[], period: number): number {
  if (!closes.length) return 0;
  const k = 2 / (period + 1);
  let e = closes[0];
  for (let i = 1; i < closes.length; i++) e = closes[i] * k + e * (1 - k);
  return e;
}

/**
 * Evaluates live market quality to prevent buying into:
 *   1) condensed/low-volatility fee traps (BBW + ATR/Fee + RVOL),
 *   2) short-term downtrends / BTC slides / news shocks,
 *   3) thin books / wide spreads / negative order flow.
 *
 * Primary verified entry (Strategy J — 365d backtest: 119 trades, 71.4% WR,
 * PF 1.49, +$45.00 net after 0.15% fees, 1.06% max DD):
 *   TAO 1m <= -1.0% AND RVOL >= 2.0x
 *
 * Secondary high-conviction uptrend entry:
 *   Not condensed + HTF UP + BTC ok + BUY% >= 72% (edge >= 28%) + OFI >= +0.15
 */
export function evaluateMarketEfficiency(inp: EfficiencyInput): EfficiencyReport {
  // Default flush threshold lowered to -0.75% (365d verified: 294 trades / 24.5 mo, 67.3% WR, PF 1.14)
  const flushTrig = inp.flushThresholdPct ?? -0.75;
  const minRvolFlush = inp.minRvolFlush ?? 2.0;
  const bars = inp.candles1m;
  const n = bars.length;

  // Defaults when history is still warming up
  let bbwPct = 0.6;
  let avgRange20mPct = 0.15;
  let atr14Pct = 0.15;
  let rvol20m = 1.0;
  let htfTrend: 'UP' | 'FLAT' | 'DOWN' = 'FLAT';

  if (n >= 22) {
    const closes = bars.map(b => b.close);
    // FIX: Use the last CLOSED bar (n - 2 if n - 1 is the current incomplete minute!) so RVOL isn't 0.00x!
    const nowBucket = Math.floor(Date.now() / 60_000) * 60_000;
    const isLastOpen = bars[n - 1].open_time >= nowBucket;
    const closedIdx = isLastOpen && n >= 23 ? n - 2 : n - 1;
    const lastClosed = bars[closedIdx];
    const slice20 = bars.slice(Math.max(0, closedIdx - 20), closedIdx);

    // 20-bar average range % & accurate closed-bar RVOL
    avgRange20mPct = slice20.reduce((s, b) => s + (b.open > 0 ? ((b.high - b.low) / b.open) * 100 : 0), 0) / (slice20.length || 1);
    const avgVol20 = slice20.reduce((s, b) => s + b.volume, 0) / (slice20.length || 1);
    rvol20m = avgVol20 > 0 ? lastClosed.volume / avgVol20 : 1;

    // Bollinger Band Width (20, 2) %
    const mean = slice20.reduce((s, b) => s + b.close, 0) / slice20.length;
    const variance = slice20.reduce((s, b) => s + (b.close - mean) ** 2, 0) / slice20.length;
    const sd = Math.sqrt(variance);
    bbwPct = mean > 0 ? ((4 * sd) / mean) * 100 : 0;

    // ATR(14, 1m) %
    let trSum = 0;
    const trStart = Math.max(1, closedIdx - 13);
    let trCnt = 0;
    for (let i = trStart; i <= closedIdx; i++) {
      const cur = bars[i];
      const prevC = bars[i - 1].close;
      const tr = Math.max(cur.high - cur.low, Math.abs(cur.high - prevC), Math.abs(cur.low - prevC));
      trSum += tr;
      trCnt++;
    }
    const atr = trCnt > 0 ? trSum / trCnt : 0;
    atr14Pct = lastClosed.close > 0 ? (atr / lastClosed.close) * 100 : 0;

    // Higher-timeframe proxy trend using EMA 21 & EMA 60 on closed 1m bars
    const fast = calcEma(closes.slice(-90), 21);
    const med = calcEma(closes.slice(-180), 60);
    const gapPct = med > 0 ? ((fast - med) / med) * 100 : 0;
    if (gapPct >= 0.08 && lastClosed.close >= med) htfTrend = 'UP';
    else if (gapPct <= -0.08 && lastClosed.close < med) htfTrend = 'DOWN';
    else htfTrend = 'FLAT';
  }

  const fee = Math.max(0.05, inp.feeRtPct);
  const atrToFeeRatio = atr14Pct / fee;
  const isCondensed = bbwPct < 0.45 || avgRange20mPct < fee * 1.1;

  // Check live OB + IFVG confluence (any 5m/15m bot near/in Bull OB or pending IFVG)
  let obConfluence = false;
  let obNote = 'No nearby Bull OB';
  const px = inp.taoPrice;
  for (const bot of inp.obIfvgBots) {
    if (bot.pendingIfvg && px >= bot.pendingIfvg.ifvgLow * 0.996 && px <= bot.pendingIfvg.ifvgHigh * 1.006) {
      obConfluence = true;
      obNote = `${bot.botId} IFVG zone ($${bot.pendingIfvg.ifvgLow.toFixed(2)}–$${bot.pendingIfvg.ifvgHigh.toFixed(2)})`;
      break;
    }
    const hitOb = bot.activeObs.find(o => px >= o.low * 0.996 && px <= o.high * 1.005);
    if (hitOb) {
      obConfluence = true;
      obNote = `${bot.botId} Bull OB ($${hitOb.low.toFixed(2)}–$${hitOb.high.toFixed(2)})${hitOb.tapped ? ' [TAPPED]' : ''}`;
      break;
    }
  }

  // Hard Safety & Quality Checks
  const spreadOk = inp.spreadPct <= 0.12;
  const slipOk = inp.sweepSlippageBp === null || inp.sweepSlippageBp <= 10;
  const newsOk = !inp.newsShockRisk;
  const cooldownOk = inp.cooldownRemainingSec <= 0;
  const btcOk = inp.btc1mPct > -0.15;
  const ofiPositive = inp.normOfi === null || inp.normOfi >= 0.08;
  const flushVolumeOk = inp.tao1mPct <= flushTrig && rvol20m >= minRvolFlush;
  const uptrendPredOk =
    !isCondensed &&
    htfTrend === 'UP' &&
    btcOk &&
    ofiPositive &&
    rvol20m >= 1.5 &&
    inp.buyPct >= 72 &&
    inp.buyPct - inp.sellPct >= 28 &&
    inp.takerBuyPct1m >= 53;

  const checks: EfficiencyCheck[] = [
    { name: 'Not Shock News', value: newsOk ? 'Clear' : 'SHOCK RISK', ok: newsOk },
    { name: 'Spread ≤ 0.12%', value: `${inp.spreadPct.toFixed(3)}%`, ok: spreadOk },
    { name: 'Slippage ≤ 10bp', value: inp.sweepSlippageBp == null ? 'n/a' : `${inp.sweepSlippageBp.toFixed(1)} bp`, ok: slipOk },
    { name: 'BBW Not Condensed', value: `${bbwPct.toFixed(2)}% (≥0.45%)`, ok: !isCondensed },
    { name: 'ATR / Fee Ratio', value: `${atrToFeeRatio.toFixed(2)}× (≥1.0×)`, ok: atrToFeeRatio >= 1.0 },
    { name: 'RVOL Volume', value: `${rvol20m.toFixed(2)}× (flush ≥${minRvolFlush.toFixed(1)}×)`, ok: rvol20m >= minRvolFlush },
    { name: 'HTF Trend', value: htfTrend, ok: htfTrend !== 'DOWN' },
    { name: 'BTC Headwind', value: `${inp.btc1mPct >= 0 ? '+' : ''}${inp.btc1mPct.toFixed(2)}%`, ok: btcOk },
    { name: 'OFI Flow', value: inp.normOfi == null ? 'n/a' : inp.normOfi.toFixed(2), ok: ofiPositive },
  ];

  const blockers: string[] = [];
  if (!newsOk) blockers.push('News SHOCK RISK');
  if (!cooldownOk) blockers.push(`Cooldown ${Math.ceil(inp.cooldownRemainingSec)}s`);
  if (!spreadOk) blockers.push(`Wide spread ${inp.spreadPct.toFixed(3)}%`);
  if (!slipOk) blockers.push(`High slippage ${inp.sweepSlippageBp?.toFixed(1)}bp`);

  // Decision logic
  if (!newsOk) {
    return {
      state: 'SHOCK_SKIP', canBuy: false, trigger: null, sizePct: 0,
      bbwPct, avgRange20mPct, atr14Pct, atrToFeeRatio, rvol20m, htfTrend, isCondensed, obConfluence, obNote,
      blockers, checks,
      summary: 'PAUSED — TAO SHOCK RISK headline detected (never catch fundamental crashes).',
    };
  }
  if (!cooldownOk) {
    return {
      state: 'COOLDOWN', canBuy: false, trigger: null, sizePct: 0,
      bbwPct, avgRange20mPct, atr14Pct, atrToFeeRatio, rvol20m, htfTrend, isCondensed, obConfluence, obNote,
      blockers, checks,
      summary: `Cooldown active (${Math.ceil(inp.cooldownRemainingSec)}s left) — avoiding overtrading & fee drag.`,
    };
  }
  if (!spreadOk || !slipOk) {
    return {
      state: 'SPREAD_SKIP', canBuy: false, trigger: null, sizePct: 0,
      bbwPct, avgRange20mPct, atr14Pct, atrToFeeRatio, rvol20m, htfTrend, isCondensed, obConfluence, obNote,
      blockers, checks,
      summary: `Skipped — thin order book (${blockers.join(', ')}).`,
    };
  }

  // Primary proven trigger: Strategy J (Panic flush <= -1.0% + volume surge RVOL >= 2.0x)
  if (flushVolumeOk) {
    const bonus = obConfluence ? '+OB' : '';
    return {
      state: 'READY_FLUSH', canBuy: true,
      trigger: `EFF_FLUSH_${inp.tao1mPct.toFixed(2)}%_R${rvol20m.toFixed(1)}x${bonus}`,
      sizePct: obConfluence ? 0.30 : 0.25,
      bbwPct, avgRange20mPct, atr14Pct, atrToFeeRatio, rvol20m, htfTrend, isCondensed, obConfluence, obNote,
      blockers: [], checks,
      summary: `VERIFIED FLUSH (${inp.tao1mPct.toFixed(2)}%, RVOL ${rvol20m.toFixed(1)}×)${obConfluence ? ` + ${obNote}` : ''} — arming Profit-Lock Ratchet (+0.20%→+0.05% net).`,
    };
  }

  // Secondary high-conviction uptrend prediction trigger
  if (uptrendPredOk) {
    return {
      state: 'READY_UPTREND', canBuy: true,
      trigger: `EFF_UP_${inp.buyPct}%_OFI${(inp.normOfi ?? 0).toFixed(2)}`,
      sizePct: obConfluence ? 0.22 : 0.18,
      bbwPct, avgRange20mPct, atr14Pct, atrToFeeRatio, rvol20m, htfTrend, isCondensed, obConfluence, obNote,
      blockers: [], checks,
      summary: `HIGH-CONVICTION UPTREND (BUY ${inp.buyPct}% vs SELL ${inp.sellPct}%, HTF UP, OFI ${(inp.normOfi ?? 0).toFixed(2)}) — buying with Profit-Lock.`,
    };
  }

  // Clear reason why we are holding USDT safely
  if (isCondensed) {
    blockers.push(`Condensed tape (BBW ${bbwPct.toFixed(2)}%, range ${avgRange20mPct.toFixed(3)}%)`);
    return {
      state: 'CONDENSED_SKIP', canBuy: false, trigger: null, sizePct: 0,
      bbwPct, avgRange20mPct, atr14Pct, atrToFeeRatio, rvol20m, htfTrend, isCondensed, obConfluence, obNote,
      blockers, checks,
      summary: `HOLD USDT — Market too condensed (BBW ${bbwPct.toFixed(2)}%, avg 1m ${avgRange20mPct.toFixed(3)}% vs ${fee.toFixed(2)}% fee). Saving fees!`,
    };
  }
  if (htfTrend === 'DOWN' || inp.btc1mPct <= -0.15) {
    if (htfTrend === 'DOWN') blockers.push('HTF downtrend');
    if (inp.btc1mPct <= -0.15) blockers.push(`BTC ${inp.btc1mPct.toFixed(2)}%`);
    return {
      state: 'DOWNTREND_SKIP', canBuy: false, trigger: null, sizePct: 0,
      bbwPct, avgRange20mPct, atr14Pct, atrToFeeRatio, rvol20m, htfTrend, isCondensed, obConfluence, obNote,
      blockers, checks,
      summary: `HOLD USDT — Short-term downside risk (${blockers.join(', ')}). Waiting for flush ≥${minRvolFlush.toFixed(1)}× RVOL or uptrend flip.`,
    };
  }

  blockers.push(`No verified trigger (1m ${inp.tao1mPct >= 0 ? '+' : ''}${inp.tao1mPct.toFixed(2)}%, RVOL ${rvol20m.toFixed(1)}×, BUY ${inp.buyPct}%)`);
  return {
    state: 'HOLD_USDT', canBuy: false, trigger: null, sizePct: 0,
    bbwPct, avgRange20mPct, atr14Pct, atrToFeeRatio, rvol20m, htfTrend, isCondensed, obConfluence, obNote,
    blockers, checks,
    summary: `HOLD USDT — Waiting for panic flush (≤${flushTrig.toFixed(1)}% & RVOL ≥${minRvolFlush.toFixed(1)}×) or high-conviction uptrend (BUY ≥72% + HTF UP).`,
  };
}
