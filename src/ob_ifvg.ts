import type { CandleRow } from './db.ts';

export type ObIfvgTimeframe = '5m' | '15m';
export type ObIfvgVersion = 'V1' | 'V2';
export type BotId = '5m-V1' | '5m-V2' | '15m-V1' | '15m-V2';

export interface ObIfvgConfig {
  botId: BotId;
  timeframe: ObIfvgTimeframe;
  version: ObIfvgVersion; // V1 = Entry on IFVG retest, V2 = Entry immediately after IFVG forms
  startUsdt: number;
  allocationPct: number; // fraction of current equity per trade (e.g. 0.25 = 25%)
  feeSidePct: number; // per-side fee % (0.075 = BNB 0.15% RT)
  swingLookback: number; // bars to confirm break of structure for OB
  displacementBodyMult: number; // impulse candle body vs recent avg body
  minGapPct: number; // min FVG height % to avoid noise
  maxActiveObs: number;
  obMaxAgeBars: number;
  ifvgLookbackBars: number; // max age of bearish FVG to flip into bullish IFVG
  retestMaxBars: number; // V1 max bars to wait for IFVG retest
  slBufferPct: number; // extra cushion below OB/IFVG low
  minRiskPct: number; // skip setups where entry->SL < minRiskPct (fee safety)
  maxRiskPct: number; // skip setups where entry->SL > maxRiskPct
  tp1Pct: number; // 0.50 = 50% off at 1R + move SL to entry (risk-free)
  tp2Pct: number; // 0.25 = 25% off at 2R
  tp3Pct: number; // 0.25 = 25% off at 3R
  feeAdjustedBe: boolean; // if true, BE stop = entry * (1 + roundTripFee)
  allowBearishSignals: boolean; // informational tracking only on Spot
  useBodyForOb: boolean;
}

export interface OrderBlock {
  id: string;
  side: 'BULL' | 'BEAR';
  createdIdx: number;
  createdTs: number;
  confirmedTs: number;
  low: number;
  high: number;
  tapped: boolean;
  tapTs: number | null;
  tapLow: number;
  tapHigh: number;
  invalidated: boolean;
  used: boolean;
}

export interface FairValueGap {
  id: string;
  side: 'BULL' | 'BEAR';
  createdIdx: number;
  createdTs: number;
  bottom: number;
  top: number;
  inverted: boolean;
  invertedTs: number | null;
  invalidated: boolean;
}

export interface ActiveIfvgSetup {
  id: string;
  obId: string;
  obLow: number;
  obHigh: number;
  ifvgLow: number;
  ifvgHigh: number;
  formedIdx: number;
  formedTs: number;
  expiresIdx: number;
  stopPrice: number;
  obTapTs: number;
}

export interface OpenObIfvgPosition {
  id: string;
  dbId?: number;
  botId: BotId;
  timeframe: ObIfvgTimeframe;
  version: ObIfvgVersion;
  entryTs: number;
  entryPrice: number;
  initialQtyTao: number;
  remainingQtyTao: number;
  initialNotionalUsdt: number;
  entryFeeUsdt: number;
  initialStopPrice: number;
  stopPrice: number;
  riskPerTao: number;
  riskPct: number;
  tp1Price: number;
  tp2Price: number;
  tp3Price: number;
  tp1Hit: boolean;
  tp2Hit: boolean;
  tp3Hit: boolean;
  riskFreeArmed: boolean;
  realizedGrossUsdt: number;
  realizedFeesUsdt: number;
  realizedNetUsdt: number;
  obLow: number;
  obHigh: number;
  ifvgLow: number;
  ifvgHigh: number;
  fills: Array<{ ts: number; kind: string; price: number; qty: number; feeUsdt: number; netUsdt: number }>;
  notes: string;
}

export interface ClosedObIfvgTrade {
  id: string;
  dbId?: number;
  botId: BotId;
  timeframe: ObIfvgTimeframe;
  version: ObIfvgVersion;
  entryTs: number;
  exitTs: number;
  entryPrice: number;
  avgExitPrice: number;
  initialQtyTao: number;
  initialNotionalUsdt: number;
  initialStopPrice: number;
  tp1Price: number;
  tp2Price: number;
  tp3Price: number;
  tp1Hit: boolean;
  tp2Hit: boolean;
  tp3Hit: boolean;
  riskFreeArmed: boolean;
  exitReason: string;
  grossUsdt: number;
  feesUsdt: number;
  netUsdt: number;
  netPct: number;
  rMultiple: number;
  obLow: number;
  obHigh: number;
  ifvgLow: number;
  ifvgHigh: number;
  fills: OpenObIfvgPosition['fills'];
  notes: string;
}

export interface EngineCallbacks {
  onOpen?: (pos: OpenObIfvgPosition) => number | undefined;
  onUpdate?: (pos: OpenObIfvgPosition) => void;
  onClose?: (trade: ClosedObIfvgTrade) => void;
}

export interface BotSnapshot {
  botId: BotId;
  timeframe: ObIfvgTimeframe;
  version: ObIfvgVersion;
  enabled: boolean;
  status: 'SCANNING' | 'OB_TAPPED' | 'WAIT_RETEST' | 'IN_TRADE' | 'RISK_FREE_1R' | 'PAUSED';
  startUsdt: number;
  equityUsdt: number;
  realizedNetUsdt: number;
  unrealizedNetUsdt: number;
  freeUsdt: number;
  tradesCount: number;
  winsCount: number;
  lossesCount: number;
  beCount: number;
  tp1Hits: number;
  tp2Hits: number;
  tp3Hits: number;
  winRatePct: number;
  lastDecision: string;
  lastBarTs: number;
  activeObs: OrderBlock[];
  activeBearObs: OrderBlock[];
  activeFvgs: FairValueGap[];
  pendingIfvg: ActiveIfvgSetup | null;
  openPosition: OpenObIfvgPosition | null;
  config: ObIfvgConfig;
}

const STEP_SIZE = 10_000; // Binance TAOUSDT LOT_SIZE 0.0001 TAO
const MIN_NOTIONAL = 5.0; // Binance TAOUSDT MIN_NOTIONAL $5.00

export function roundQtyDown(qty: number): number {
  return Math.floor(Math.max(0, qty) * STEP_SIZE + 1e-12) / STEP_SIZE;
}

export function defaultObIfvgConfig(
  timeframe: ObIfvgTimeframe,
  version: ObIfvgVersion,
  overrides: Partial<ObIfvgConfig> = {},
): ObIfvgConfig {
  const is15m = timeframe === '15m';
  return {
    botId: `${timeframe}-${version}` as BotId,
    timeframe,
    version,
    startUsdt: 1000,
    allocationPct: 0.25,
    feeSidePct: 0.075, // 0.15% round-trip with BNB discount
    swingLookback: is15m ? 6 : 8,
    displacementBodyMult: is15m ? 1.25 : 1.35,
    minGapPct: is15m ? 0.06 : 0.04,
    maxActiveObs: 6,
    obMaxAgeBars: is15m ? 64 : 96,
    ifvgLookbackBars: is15m ? 20 : 28,
    retestMaxBars: is15m ? 10 : 12,
    slBufferPct: is15m ? 0.05 : 0.04,
    minRiskPct: 0.25,
    maxRiskPct: is15m ? 3.5 : 2.5,
    tp1Pct: 0.50, // Reel rule: 50% off @ 1R + SL -> Entry (Risk-Free)
    tp2Pct: 0.25, // 25% off @ 2R
    tp3Pct: 0.25, // 25% off @ 3R
    feeAdjustedBe: false, // Exact entry per reel; toggleable in UI
    allowBearishSignals: false,
    useBodyForOb: false,
    ...overrides,
  };
}

/**
 * Pure, deterministic Order Block -> Tap -> IFVG -> V1 (retest) / V2 (immediate)
 * with 3-target R:R exits (TP1 1R: 50% + Risk-Free BE, TP2 2R: 25%, TP3 3R: 25%).
 *
 * Used identically for BOTH live execution and historical backtesting.
 */
export class ObIfvgBotEngine {
  config: ObIfvgConfig;
  enabled = true;
  private bars: CandleRow[] = [];
  private barIndex = 0;
  private activeObs: OrderBlock[] = [];
  private activeBearObs: OrderBlock[] = [];
  private activeBearFvgs: FairValueGap[] = []; // candidate bearish FVGs that can invert bullishly
  private pendingIfvg: ActiveIfvgSetup | null = null;
  private openPos: OpenObIfvgPosition | null = null;
  private callbacks: EngineCallbacks;
  private lastPrice = 0;

  // Accounting
  realizedNetUsdt = 0;
  tradesCount = 0;
  winsCount = 0;
  lossesCount = 0;
  beCount = 0;
  tp1Hits = 0;
  tp2Hits = 0;
  tp3Hits = 0;
  lastDecision = 'Scanning closed candles for Order Block → Tap → IFVG...';
  lastBarTs = 0;
  private seq = 0;

  constructor(config: ObIfvgConfig, callbacks: EngineCallbacks = {}) {
    this.config = { ...config };
    this.callbacks = callbacks;
  }

  private nextId(prefix: string): string {
    this.seq += 1;
    return `${this.config.botId}-${prefix}-${this.seq}`;
  }

  /** Warm up OB & FVG zones from historical closed candles without firing historical trades. */
  warmup(closedBars: CandleRow[]) {
    this.bars = [];
    this.barIndex = 0;
    this.activeObs = [];
    this.activeBearObs = [];
    this.activeBearFvgs = [];
    this.pendingIfvg = null;
    for (const bar of closedBars) {
      this.ingestClosedBar(bar, false);
    }
    if (closedBars.length) {
      const last = closedBars[closedBars.length - 1];
      this.lastPrice = last.close;
      this.lastBarTs = last.open_time;
      const tapped = this.activeObs.filter(o => o.tapped).length;
      this.lastDecision = `Warmed up on ${closedBars.length} ${this.config.timeframe} bars · ${this.activeObs.length} bull OBs (${tapped} tapped) · ${this.activeBearFvgs.length} bear FVGs watching for IFVG`;
    }
  }

  reset(clearStats = true) {
    this.pendingIfvg = null;
    this.openPos = null;
    if (clearStats) {
      this.realizedNetUsdt = 0;
      this.tradesCount = 0;
      this.winsCount = 0;
      this.lossesCount = 0;
      this.beCount = 0;
      this.tp1Hits = 0;
      this.tp2Hits = 0;
      this.tp3Hits = 0;
      this.lastDecision = 'Reset wallet to $1,000.00 — scanning for OB → IFVG...';
    }
  }

  restoreStats(stats: {
    realizedNetUsdt: number;
    tradesCount: number;
    winsCount: number;
    lossesCount: number;
    beCount: number;
    tp1Hits: number;
    tp2Hits: number;
    tp3Hits: number;
    openPos: OpenObIfvgPosition | null;
  }) {
    this.realizedNetUsdt = stats.realizedNetUsdt;
    this.tradesCount = stats.tradesCount;
    this.winsCount = stats.winsCount;
    this.lossesCount = stats.lossesCount;
    this.beCount = stats.beCount;
    this.tp1Hits = stats.tp1Hits;
    this.tp2Hits = stats.tp2Hits;
    this.tp3Hits = stats.tp3Hits;
    this.openPos = stats.openPos;
    if (this.openPos) {
      this.lastDecision = this.openPos.riskFreeArmed
        ? `Restored open RISK-FREE trade @ $${this.openPos.entryPrice.toFixed(2)} (${this.openPos.remainingQtyTao.toFixed(4)} TAO left)`
        : `Restored open trade @ $${this.openPos.entryPrice.toFixed(2)} (${this.openPos.remainingQtyTao.toFixed(4)} TAO left)`;
    }
  }

  /** Process one newly closed timeframe candle (5m or 15m). */
  onClosedBar(bar: CandleRow) {
    if (bar.open_time <= this.lastBarTs && this.bars.length > 0) return;
    this.lastPrice = bar.close;
    this.ingestClosedBar(bar, true);
  }

  /** Process a live price tick (bid/ask/mid) to trigger SL/BE/TP1/TP2/TP3 and V1 intrabar retests. */
  onTick(price: number, ts = Date.now(), bid?: number, ask?: number) {
    if (!Number.isFinite(price) || price <= 0) return;
    this.lastPrice = price;
    const exitPrice = bid && bid > 0 ? bid : price;
    const entryAsk = ask && ask > 0 ? ask : price;

    if (this.openPos) {
      this.checkExitsAtPrice(exitPrice, ts);
      return;
    }

    // V1 intrabar retest check (only when enabled & not already in trade)
    if (this.enabled && this.config.version === 'V1' && this.pendingIfvg) {
      const p = this.pendingIfvg;
      if (price <= p.ifvgHigh && price >= p.ifvgLow) {
        this.tryOpenTrade(entryAsk, ts, p, 'V1_IFVG_RETEST_TICK');
      }
    }
  }

  /** Conservative 1m intrabar step (used by historical backtest for accurate SL-before-TP!). */
  onBacktest1mBar(bar1m: CandleRow) {
    this.lastPrice = bar1m.close;
    if (this.openPos) {
      // Check Stop-Loss FIRST on 1m low (conservative), then TPs on 1m high
      if (bar1m.low <= this.openPos.stopPrice) {
        this.checkExitsAtPrice(this.openPos.stopPrice, bar1m.open_time);
        return;
      }
      if (bar1m.high >= this.openPos.tp1Price && !this.openPos.tp1Hit) {
        this.checkExitsAtPrice(this.openPos.tp1Price, bar1m.open_time);
        // After TP1 moves SL to entry/BE, check if same 1m bar didn't revisit BE
      }
      if (this.openPos && bar1m.high >= this.openPos.tp2Price && !this.openPos.tp2Hit) {
        this.checkExitsAtPrice(this.openPos.tp2Price, bar1m.open_time);
      }
      if (this.openPos && bar1m.high >= this.openPos.tp3Price && !this.openPos.tp3Hit) {
        this.checkExitsAtPrice(this.openPos.tp3Price, bar1m.open_time);
      }
      return;
    }

    if (this.enabled && this.config.version === 'V1' && this.pendingIfvg) {
      const p = this.pendingIfvg;
      if (bar1m.close < p.ifvgLow) {
        this.pendingIfvg = null;
        this.lastDecision = `V1 cancelled — 1m closed below IFVG low $${p.ifvgLow.toFixed(2)}`;
        return;
      }
      if (bar1m.low <= p.ifvgHigh && bar1m.high >= p.ifvgLow) {
        // Enter conservatively at midpoint / top of IFVG zone (never better than bar high)
        const fill = Math.min(bar1m.high, Math.max(bar1m.low, p.ifvgHigh));
        this.tryOpenTrade(fill, bar1m.open_time, p, 'V1_IFVG_RETEST');
      }
    }
  }

  manualClose(exitPrice: number, ts = Date.now(), reason = 'MANUAL_CLOSE'): boolean {
    if (!this.openPos) return false;
    this.closeAllRemaining(exitPrice, ts, reason);
    return true;
  }

  private ingestClosedBar(bar: CandleRow, tradeEnabled: boolean) {
    this.bars.push(bar);
    if (this.bars.length > 260) this.bars.shift();
    const idx = this.barIndex++;
    this.lastBarTs = bar.open_time;
    const len = this.bars.length;

    // 1. Update open position barriers on closed bar if no intrabar feeder called
    if (tradeEnabled && this.openPos) {
      if (bar.low <= this.openPos.stopPrice) {
        this.checkExitsAtPrice(this.openPos.stopPrice, bar.open_time);
      } else {
        if (this.openPos && !this.openPos.tp1Hit && bar.high >= this.openPos.tp1Price) {
          this.checkExitsAtPrice(this.openPos.tp1Price, bar.open_time);
        }
        if (this.openPos && !this.openPos.tp2Hit && bar.high >= this.openPos.tp2Price) {
          this.checkExitsAtPrice(this.openPos.tp2Price, bar.open_time);
        }
        if (this.openPos && !this.openPos.tp3Hit && bar.high >= this.openPos.tp3Price) {
          this.checkExitsAtPrice(this.openPos.tp3Price, bar.open_time);
        }
      }
    }

    // 2. Check V1 pending IFVG expiration / invalidation / retest on closed bar
    if (tradeEnabled && this.pendingIfvg && !this.openPos) {
      const p = this.pendingIfvg;
      if (idx > p.expiresIdx) {
        this.pendingIfvg = null;
        this.lastDecision = `V1 expired — no IFVG retest within ${this.config.retestMaxBars} ${this.config.timeframe} bars`;
      } else if (bar.close < p.ifvgLow) {
        this.pendingIfvg = null;
        this.lastDecision = `V1 invalidated — candle closed below IFVG $${p.ifvgLow.toFixed(2)}`;
      } else if (this.enabled && this.config.version === 'V1' && bar.low <= p.ifvgHigh && bar.close >= p.ifvgLow) {
        this.tryOpenTrade(bar.close, bar.open_time, p, 'V1_IFVG_RETEST');
      }
    }

    // 3. Detect newly completed Bearish & Bullish FVGs (3-candle pattern)
    if (len >= 3) {
      const c0 = this.bars[len - 3];
      const c2 = this.bars[len - 1];
      // Bearish FVG: c0.low > c2.high (imbalance down — candidate for Bullish IFVG inversion!)
      if (c0.low > c2.high) {
        const gapPct = ((c0.low - c2.high) / c0.low) * 100;
        if (gapPct >= this.config.minGapPct) {
          this.activeBearFvgs.push({
            id: this.nextId('BFVG'),
            side: 'BEAR',
            createdIdx: idx,
            createdTs: c2.open_time,
            bottom: c2.high,
            top: c0.low,
            inverted: false,
            invertedTs: null,
            invalidated: false,
          });
          if (this.activeBearFvgs.length > 24) this.activeBearFvgs.shift();
        }
      }
    }

    // 4. Maintain existing Bullish OBs: check invalidation, expiry, and TAP
    for (const ob of this.activeObs) {
      if (ob.invalidated) continue;
      if (idx - ob.createdIdx > this.config.obMaxAgeBars) {
        ob.invalidated = true;
        continue;
      }
      // Close strictly below OB low invalidates the bullish OB
      if (bar.close < ob.low) {
        ob.invalidated = true;
        continue;
      }
      // Check if candle tapped into OB zone (after OB confirmation candle)
      if (bar.open_time > ob.confirmedTs && bar.low <= ob.high && bar.high >= ob.low) {
        if (!ob.tapped) {
          ob.tapped = true;
          ob.tapTs = bar.open_time;
          ob.tapLow = bar.low;
          ob.tapHigh = bar.high;
          if (tradeEnabled && !this.openPos && !this.pendingIfvg) {
            this.lastDecision = `OB TAPPED ($${ob.low.toFixed(2)}–$${ob.high.toFixed(2)}) — waiting for Bearish FVG inversion (IFVG)...`;
          }
        } else {
          if (bar.low < ob.tapLow) ob.tapLow = bar.low;
          if (bar.high > ob.tapHigh) ob.tapHigh = bar.high;
        }
      }
    }
    this.activeObs = this.activeObs.filter(o => !o.invalidated && !o.used);

    // Maintain informational Bearish OBs (for chart context)
    for (const ob of this.activeBearObs) {
      if (idx - ob.createdIdx > this.config.obMaxAgeBars || bar.close > ob.high) {
        ob.invalidated = true;
      }
    }
    this.activeBearObs = this.activeBearObs.filter(o => !o.invalidated).slice(-4);

    // 5. Check for IFVG formation (close ABOVE a recent Bearish FVG after an active Bullish OB was tapped!)
    const tappedOb = [...this.activeObs].reverse().find(o => o.tapped && !o.used);
    let newlyInverted: { fvg: FairValueGap; ob: OrderBlock } | null = null;
    for (const fvg of this.activeBearFvgs) {
      if (fvg.inverted || fvg.invalidated) continue;
      if (idx - fvg.createdIdx > this.config.ifvgLookbackBars) {
        fvg.invalidated = true;
        continue;
      }
      // Inversion occurs when current closed candle closes strictly above the bearish FVG top
      if (bar.close > fvg.top && fvg.createdIdx < idx) {
        fvg.inverted = true;
        fvg.invertedTs = bar.open_time;
        if (tappedOb && fvg.createdTs >= tappedOb.createdTs - 15 * 60_000 * 6 && !newlyInverted) {
          newlyInverted = { fvg, ob: tappedOb };
        }
      }
    }
    this.activeBearFvgs = this.activeBearFvgs.filter(f => !f.invalidated && !f.inverted);

    if (newlyInverted && tradeEnabled && this.enabled && !this.openPos && !this.pendingIfvg) {
      const { fvg, ob } = newlyInverted;
      const structLow = Math.min(ob.tapLow, ob.low, fvg.bottom);
      const stopPrice = structLow * (1 - this.config.slBufferPct / 100);
      const setup: ActiveIfvgSetup = {
        id: this.nextId('IFVG'),
        obId: ob.id,
        obLow: ob.low,
        obHigh: ob.high,
        ifvgLow: fvg.bottom,
        ifvgHigh: fvg.top,
        formedIdx: idx,
        formedTs: bar.open_time,
        expiresIdx: idx + this.config.retestMaxBars,
        stopPrice,
        obTapTs: ob.tapTs ?? bar.open_time,
      };
      ob.used = true; // consume OB once it produces an IFVG setup

      if (this.config.version === 'V2') {
        this.tryOpenTrade(bar.close, bar.open_time, setup, 'V2_IFVG_IMMEDIATE');
      } else {
        this.pendingIfvg = setup;
        this.lastDecision = `IFVG FORMED ($${fvg.bottom.toFixed(2)}–$${fvg.top.toFixed(2)}) after OB tap — V1 waiting for retest (≤${this.config.retestMaxBars} bars)`;
      }
    }

    // 6. Detect new Order Blocks (displacement + Break of Structure)
    this.detectNewOrderBlocks(idx);
  }

  private detectNewOrderBlocks(curIdx: number) {
    const lb = this.config.swingLookback;
    const len = this.bars.length;
    if (len < lb + 4) return;

    const impulse = this.bars[len - 1];
    const body = Math.abs(impulse.close - impulse.open);
    const avgBodySlice = this.bars.slice(Math.max(0, len - 21), len - 1);
    const avgBody = avgBodySlice.reduce((s, b) => s + Math.abs(b.close - b.open), 0) / (avgBodySlice.length || 1);

    // Recent swing high/low excluding last 2 bars
    const swingSlice = this.bars.slice(Math.max(0, len - lb - 2), len - 2);
    if (!swingSlice.length) return;
    const recentHigh = Math.max(...swingSlice.map(b => b.high));
    const recentLow = Math.min(...swingSlice.map(b => b.low));

    // Bullish displacement BOS -> last bearish candle within prior 1..4 bars is Bullish OB
    if (impulse.close > impulse.open && impulse.close > recentHigh && body >= avgBody * this.config.displacementBodyMult) {
      for (let k = len - 2; k >= Math.max(0, len - 5); k--) {
        const c = this.bars[k];
        if (c.close < c.open) {
          const obLow = this.config.useBodyForOb ? Math.min(c.open, c.close) : c.low;
          const obHigh = this.config.useBodyForOb ? Math.max(c.open, c.close) : c.high;
          const dup = this.activeObs.some(o => Math.abs(o.createdTs - c.open_time) < 1000);
          if (!dup && obHigh > obLow) {
            this.activeObs.push({
              id: this.nextId('BOB'),
              side: 'BULL',
              createdIdx: curIdx - (len - 1 - k),
              createdTs: c.open_time,
              confirmedTs: impulse.open_time,
              low: obLow,
              high: obHigh,
              tapped: false,
              tapTs: null,
              tapLow: obLow,
              tapHigh: obHigh,
              invalidated: false,
              used: false,
            });
            if (this.activeObs.length > this.config.maxActiveObs) this.activeObs.shift();
          }
          break;
        }
      }
    }

    // Bearish displacement BOS -> informational Bearish OB
    if (impulse.close < impulse.open && impulse.close < recentLow && body >= avgBody * this.config.displacementBodyMult) {
      for (let k = len - 2; k >= Math.max(0, len - 5); k--) {
        const c = this.bars[k];
        if (c.close > c.open) {
          const obLow = this.config.useBodyForOb ? Math.min(c.open, c.close) : c.low;
          const obHigh = this.config.useBodyForOb ? Math.max(c.open, c.close) : c.high;
          const dup = this.activeBearObs.some(o => Math.abs(o.createdTs - c.open_time) < 1000);
          if (!dup && obHigh > obLow) {
            this.activeBearObs.push({
              id: this.nextId('SOB'),
              side: 'BEAR',
              createdIdx: curIdx - (len - 1 - k),
              createdTs: c.open_time,
              confirmedTs: impulse.open_time,
              low: obLow,
              high: obHigh,
              tapped: false,
              tapTs: null,
              tapLow: obLow,
              tapHigh: obHigh,
              invalidated: false,
              used: false,
            });
            if (this.activeBearObs.length > 4) this.activeBearObs.shift();
          }
          break;
        }
      }
    }
  }

  private tryOpenTrade(entryPrice: number, ts: number, setup: ActiveIfvgSetup, reason: string) {
    if (this.openPos || entryPrice <= 0) return;
    const stopPrice = setup.stopPrice;
    const riskPerTao = entryPrice - stopPrice;
    const riskPct = (riskPerTao / entryPrice) * 100;

    if (riskPerTao <= 0 || riskPct < this.config.minRiskPct) {
      this.pendingIfvg = null;
      this.lastDecision = `SKIPPED ${reason} — risk ${riskPct.toFixed(2)}% < min ${this.config.minRiskPct}% (too close to SL/fees)`;
      return;
    }
    if (riskPct > this.config.maxRiskPct) {
      this.pendingIfvg = null;
      this.lastDecision = `SKIPPED ${reason} — risk ${riskPct.toFixed(2)}% > max ${this.config.maxRiskPct}% (stop too wide)`;
      return;
    }

    const equity = Math.max(0, this.config.startUsdt + this.realizedNetUsdt);
    const notionalTarget = Math.max(MIN_NOTIONAL, equity * this.config.allocationPct);
    const qty = roundQtyDown(notionalTarget / entryPrice);
    const actualNotional = qty * entryPrice;
    if (actualNotional < MIN_NOTIONAL || qty <= 0) {
      this.pendingIfvg = null;
      this.lastDecision = `SKIPPED ${reason} — below Binance $5.00 minNotional`;
      return;
    }

    const entryFeeUsdt = actualNotional * (this.config.feeSidePct / 100);
    const tp1Price = entryPrice + riskPerTao * 1;
    const tp2Price = entryPrice + riskPerTao * 2;
    const tp3Price = entryPrice + riskPerTao * 3;

    const pos: OpenObIfvgPosition = {
      id: this.nextId('TRD'),
      botId: this.config.botId,
      timeframe: this.config.timeframe,
      version: this.config.version,
      entryTs: ts,
      entryPrice,
      initialQtyTao: qty,
      remainingQtyTao: qty,
      initialNotionalUsdt: actualNotional,
      entryFeeUsdt,
      initialStopPrice: stopPrice,
      stopPrice,
      riskPerTao,
      riskPct,
      tp1Price,
      tp2Price,
      tp3Price,
      tp1Hit: false,
      tp2Hit: false,
      tp3Hit: false,
      riskFreeArmed: false,
      realizedGrossUsdt: 0,
      realizedFeesUsdt: entryFeeUsdt,
      realizedNetUsdt: -entryFeeUsdt,
      obLow: setup.obLow,
      obHigh: setup.obHigh,
      ifvgLow: setup.ifvgLow,
      ifvgHigh: setup.ifvgHigh,
      fills: [{ ts, kind: reason, price: entryPrice, qty, feeUsdt: entryFeeUsdt, netUsdt: -entryFeeUsdt }],
      notes: `OB $${setup.obLow.toFixed(2)}-${setup.obHigh.toFixed(2)} · IFVG $${setup.ifvgLow.toFixed(2)}-${setup.ifvgHigh.toFixed(2)} · Risk ${riskPct.toFixed(2)}%`,
    };

    this.pendingIfvg = null;
    this.openPos = pos;
    const dbId = this.callbacks.onOpen?.(pos);
    if (dbId !== undefined) pos.dbId = dbId;
    this.lastDecision = `BUY ${qty.toFixed(4)} TAO @ $${entryPrice.toFixed(2)} (${reason}) · SL $${stopPrice.toFixed(2)} · TP1 $${tp1Price.toFixed(2)} · TP2 $${tp2Price.toFixed(2)} · TP3 $${tp3Price.toFixed(2)}`;
  }

  private executePartialSell(qtyReq: number, exitPrice: number, ts: number, kind: string) {
    const pos = this.openPos;
    if (!pos || pos.remainingQtyTao <= 0) return;

    let sellQty = roundQtyDown(Math.min(pos.remainingQtyTao, qtyReq));
    const remAfter = roundQtyDown(pos.remainingQtyTao - sellQty);
    // Avoid leaving dust below Binance $5.00 minNotional
    if (remAfter > 0 && remAfter * exitPrice < MIN_NOTIONAL) {
      sellQty = pos.remainingQtyTao;
    }
    if (sellQty <= 0) return;

    const gross = sellQty * (exitPrice - pos.entryPrice);
    const exitFee = sellQty * exitPrice * (this.config.feeSidePct / 100);
    const netPiece = gross - exitFee;

    pos.remainingQtyTao = roundQtyDown(pos.remainingQtyTao - sellQty);
    pos.realizedGrossUsdt += gross;
    pos.realizedFeesUsdt += exitFee;
    pos.realizedNetUsdt += netPiece;
    pos.fills.push({ ts, kind, price: exitPrice, qty: sellQty, feeUsdt: exitFee, netUsdt: netPiece });
  }

  private checkExitsAtPrice(price: number, ts: number) {
    const pos = this.openPos;
    if (!pos || price <= 0) return;

    // 1. Stop Loss / Breakeven Risk-Free check
    if (price <= pos.stopPrice) {
      const reason = pos.riskFreeArmed ? (pos.tp2Hit ? 'BE_AFTER_TP2' : 'BE_AFTER_TP1') : 'STOP_LOSS';
      this.closeAllRemaining(price, ts, reason);
      return;
    }

    // 2. TP1 @ 1R -> Close 50% & Move SL to Entry (Risk-Free!)
    if (!pos.tp1Hit && price >= pos.tp1Price) {
      pos.tp1Hit = true;
      this.tp1Hits += 1;
      const chunk = roundQtyDown(pos.initialQtyTao * this.config.tp1Pct);
      this.executePartialSell(chunk, price, ts, 'TP1_1R_50%');
      pos.riskFreeArmed = true;
      pos.stopPrice = this.config.feeAdjustedBe
        ? pos.entryPrice * (1 + (this.config.feeSidePct * 2) / 100)
        : pos.entryPrice;
      this.lastDecision = `TP1 (1R) HIT @ $${price.toFixed(2)} — sold 50%, SL moved to $${pos.stopPrice.toFixed(2)} (RISK-FREE!)`;
      if (pos.remainingQtyTao <= 0) {
        this.finalizeClose(ts, 'TP1_FULL');
        return;
      }
      this.callbacks.onUpdate?.(pos);
    }

    // 3. TP2 @ 2R -> Close 25%
    if (this.openPos && !pos.tp2Hit && price >= pos.tp2Price) {
      pos.tp2Hit = true;
      this.tp2Hits += 1;
      const chunk = roundQtyDown(pos.initialQtyTao * this.config.tp2Pct);
      this.executePartialSell(chunk, price, ts, 'TP2_2R_25%');
      this.lastDecision = `TP2 (2R) HIT @ $${price.toFixed(2)} — sold 25%, holding remainder for TP3 $${pos.tp3Price.toFixed(2)}`;
      if (pos.remainingQtyTao <= 0) {
        this.finalizeClose(ts, 'TP2_FULL');
        return;
      }
      this.callbacks.onUpdate?.(pos);
    }

    // 4. TP3 @ 3R -> Close remaining 100%
    if (this.openPos && !pos.tp3Hit && price >= pos.tp3Price) {
      pos.tp3Hit = true;
      this.tp3Hits += 1;
      this.executePartialSell(pos.remainingQtyTao, price, ts, 'TP3_3R_FINAL');
      this.finalizeClose(ts, 'TP3_3R');
    }
  }

  private closeAllRemaining(price: number, ts: number, reason: string) {
    const pos = this.openPos;
    if (!pos) return;
    if (pos.remainingQtyTao > 0) {
      this.executePartialSell(pos.remainingQtyTao, price, ts, reason);
    }
    this.finalizeClose(ts, reason);
  }

  private finalizeClose(ts: number, exitReason: string) {
    const pos = this.openPos;
    if (!pos) return;

    const exitFills = pos.fills.filter(f => f.ts >= pos.entryTs && f.kind !== 'V1_IFVG_RETEST' && f.kind !== 'V1_IFVG_RETEST_TICK' && f.kind !== 'V2_IFVG_IMMEDIATE');
    const totalSoldQty = exitFills.reduce((s, f) => s + f.qty, 0);
    const avgExitPrice = totalSoldQty > 0
      ? exitFills.reduce((s, f) => s + f.price * f.qty, 0) / totalSoldQty
      : pos.entryPrice;

    const netUsdt = pos.realizedNetUsdt;
    const netPct = pos.initialNotionalUsdt > 0 ? (netUsdt / pos.initialNotionalUsdt) * 100 : 0;
    const riskUsd = pos.initialQtyTao * pos.riskPerTao;
    const rMultiple = riskUsd > 0 ? netUsdt / riskUsd : 0;

    const trade: ClosedObIfvgTrade = {
      id: pos.id,
      dbId: pos.dbId,
      botId: pos.botId,
      timeframe: pos.timeframe,
      version: pos.version,
      entryTs: pos.entryTs,
      exitTs: ts,
      entryPrice: pos.entryPrice,
      avgExitPrice,
      initialQtyTao: pos.initialQtyTao,
      initialNotionalUsdt: pos.initialNotionalUsdt,
      initialStopPrice: pos.initialStopPrice,
      tp1Price: pos.tp1Price,
      tp2Price: pos.tp2Price,
      tp3Price: pos.tp3Price,
      tp1Hit: pos.tp1Hit,
      tp2Hit: pos.tp2Hit,
      tp3Hit: pos.tp3Hit,
      riskFreeArmed: pos.riskFreeArmed,
      exitReason,
      grossUsdt: pos.realizedGrossUsdt,
      feesUsdt: pos.realizedFeesUsdt,
      netUsdt,
      netPct,
      rMultiple,
      obLow: pos.obLow,
      obHigh: pos.obHigh,
      ifvgLow: pos.ifvgLow,
      ifvgHigh: pos.ifvgHigh,
      fills: pos.fills,
      notes: pos.notes,
    };

    this.openPos = null;
    this.realizedNetUsdt += netUsdt;
    this.tradesCount += 1;
    if (netUsdt > 0.01) this.winsCount += 1;
    else if (netUsdt < -0.01) this.lossesCount += 1;
    else this.beCount += 1;

    this.lastDecision = `CLOSED ${exitReason} @ avg $${avgExitPrice.toFixed(2)} · Net ${netUsdt >= 0 ? '+' : ''}$${netUsdt.toFixed(2)} (${netPct >= 0 ? '+' : ''}${netPct.toFixed(2)}% / ${rMultiple >= 0 ? '+' : ''}${rMultiple.toFixed(2)}R)`;
    this.callbacks.onClose?.(trade);
  }

  getUnrealizedNetUsdt(curPrice = this.lastPrice): number {
    const pos = this.openPos;
    if (!pos || pos.remainingQtyTao <= 0 || curPrice <= 0) return pos ? pos.realizedNetUsdt : 0;
    const remGross = pos.remainingQtyTao * (curPrice - pos.entryPrice);
    const remExitFee = pos.remainingQtyTao * curPrice * (this.config.feeSidePct / 100);
    return pos.realizedNetUsdt + remGross - remExitFee;
  }

  snapshot(curPrice = this.lastPrice): BotSnapshot {
    const pos = this.openPos;
    const equity = this.config.startUsdt + this.realizedNetUsdt;
    const locked = pos ? pos.remainingQtyTao * pos.entryPrice : 0;
    let status: BotSnapshot['status'] = 'SCANNING';
    if (!this.enabled) status = 'PAUSED';
    else if (pos) status = pos.riskFreeArmed ? 'RISK_FREE_1R' : 'IN_TRADE';
    else if (this.pendingIfvg) status = 'WAIT_RETEST';
    else if (this.activeObs.some(o => o.tapped)) status = 'OB_TAPPED';

    return {
      botId: this.config.botId,
      timeframe: this.config.timeframe,
      version: this.config.version,
      enabled: this.enabled,
      status,
      startUsdt: this.config.startUsdt,
      equityUsdt: equity,
      realizedNetUsdt: this.realizedNetUsdt,
      unrealizedNetUsdt: pos ? this.getUnrealizedNetUsdt(curPrice) : 0,
      freeUsdt: Math.max(0, equity - locked),
      tradesCount: this.tradesCount,
      winsCount: this.winsCount,
      lossesCount: this.lossesCount,
      beCount: this.beCount,
      tp1Hits: this.tp1Hits,
      tp2Hits: this.tp2Hits,
      tp3Hits: this.tp3Hits,
      winRatePct: this.tradesCount > 0 ? +((this.winsCount / this.tradesCount) * 100).toFixed(1) : 0,
      lastDecision: this.lastDecision,
      lastBarTs: this.lastBarTs,
      activeObs: this.activeObs.slice(-6),
      activeBearObs: this.activeBearObs.slice(-3),
      activeFvgs: this.activeBearFvgs.slice(-4),
      pendingIfvg: this.pendingIfvg,
      openPosition: pos ? { ...pos } : null,
      config: { ...this.config },
    };
  }
}

/** Aggregate 1m candles into exact aligned N-minute candles (5m, 15m, etc.). */
export function aggregateCandles(bars1m: CandleRow[], tfMinutes: number): CandleRow[] {
  const bucketMs = tfMinutes * 60_000;
  const out: CandleRow[] = [];
  let cur: CandleRow | null = null;
  for (const b of bars1m) {
    const bt = Math.floor(b.open_time / bucketMs) * bucketMs;
    if (!cur || cur.open_time !== bt) {
      if (cur) out.push(cur);
      cur = {
        symbol: b.symbol,
        timeframe: `${tfMinutes}m`,
        open_time: bt,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume,
        quote_volume: b.quote_volume,
        trades: b.trades,
        taker_buy_base: b.taker_buy_base,
        taker_buy_quote: b.taker_buy_quote,
      };
    } else {
      if (b.high > cur.high) cur.high = b.high;
      if (b.low < cur.low) cur.low = b.low;
      cur.close = b.close;
      cur.volume += b.volume;
      cur.quote_volume += b.quote_volume;
      cur.trades += b.trades;
      cur.taker_buy_base += b.taker_buy_base;
      cur.taker_buy_quote += b.taker_buy_quote;
    }
  }
  if (cur) out.push(cur);
  return out;
}
