import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { CandleRow } from './db.ts';
import {
  defaultObIfvgConfig,
  ObIfvgBotEngine,
  type BotId,
  type ClosedObIfvgTrade,
  type ObIfvgTimeframe,
  type ObIfvgVersion,
} from './ob_ifvg.ts';

export interface BacktestBotReport {
  botId: BotId;
  timeframe: ObIfvgTimeframe;
  version: ObIfvgVersion;
  startUsdt: number;
  endUsdt: number;
  totalNetUsdt: number;
  totalNetPct: number;
  tradesCount: number;
  winsCount: number;
  lossesCount: number;
  beCount: number;
  winRatePct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  avgR: number;
  tp1Hits: number;
  tp2Hits: number;
  tp3Hits: number;
  tp1RatePct: number;
  tp2RatePct: number;
  tp3RatePct: number;
  sampleTrades: Array<{
    entryTs: number;
    exitTs: number;
    entryPrice: number;
    avgExitPrice: number;
    exitReason: string;
    netPct: number;
    netUsdt: number;
    rMultiple: number;
  }>;
}

export interface BacktestReport {
  generatedAt: number;
  symbol: string;
  windowLabel: string;
  fromDate: string;
  toDate: string;
  bars1m: number;
  feeRtPct: number;
  bots: BacktestBotReport[];
}

export function runObIfvgBacktest(
  dbPath = path.resolve('data/tao.db'),
  daysBack = 180,
  feeSidePct = 0.075,
): BacktestReport {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const maxRow = db.prepare(
    "SELECT MAX(open_time) AS mx FROM candles WHERE symbol='TAOUSDT' AND timeframe='1m'"
  ).get() as { mx: number | null };

  const endTs = maxRow?.mx ?? Date.now();
  const startTs = daysBack > 0 ? endTs - daysBack * 86_400_000 : 0;

  const bars1m = db.prepare(`
    SELECT symbol, timeframe, open_time, open, high, low, close, volume, quote_volume, trades, taker_buy_base, taker_buy_quote
    FROM candles
    WHERE symbol='TAOUSDT' AND timeframe='1m' AND open_time >= ?
    ORDER BY open_time ASC
  `).all(startTs) as unknown as CandleRow[];
  db.close();

  const specs: Array<{ tf: ObIfvgTimeframe; tfMin: number; version: ObIfvgVersion }> = [
    { tf: '5m', tfMin: 5, version: 'V1' },
    { tf: '5m', tfMin: 5, version: 'V2' },
    { tf: '15m', tfMin: 15, version: 'V1' },
    { tf: '15m', tfMin: 15, version: 'V2' },
  ];

  const engines = specs.map(s => {
    const trades: ClosedObIfvgTrade[] = [];
    const cfg = defaultObIfvgConfig(s.tf, s.version, { feeSidePct });
    const engine = new ObIfvgBotEngine(cfg, {
      onClose: (t) => trades.push(t),
    });
    return {
      spec: s,
      bucketMs: s.tfMin * 60_000,
      curBar: null as CandleRow | null,
      engine,
      trades,
    };
  });

  // Single streaming pass over 1m candles: feeds exact live-equivalent aligned closed 5m/15m bars
  // AND conservative 1m intrabar SL-before-TP checks.
  for (let i = 0; i < bars1m.length; i++) {
    const b = bars1m[i];
    for (let j = 0; j < engines.length; j++) {
      const slot = engines[j];
      const bt = Math.floor(b.open_time / slot.bucketMs) * slot.bucketMs;
      if (!slot.curBar) {
        slot.curBar = { ...b, timeframe: slot.spec.tf, open_time: bt };
      } else if (bt !== slot.curBar.open_time) {
        // Prior 5m/15m candle just closed!
        slot.engine.onClosedBar(slot.curBar);
        slot.curBar = { ...b, timeframe: slot.spec.tf, open_time: bt };
      } else {
        if (b.high > slot.curBar.high) slot.curBar.high = b.high;
        if (b.low < slot.curBar.low) slot.curBar.low = b.low;
        slot.curBar.close = b.close;
        slot.curBar.volume += b.volume;
        slot.curBar.quote_volume += b.quote_volume;
        slot.curBar.trades += b.trades;
        slot.curBar.taker_buy_base += b.taker_buy_base;
        slot.curBar.taker_buy_quote += b.taker_buy_quote;
      }
      slot.engine.onBacktest1mBar(b);
    }
  }

  // Close any open trade cleanly at final bar close for fair accounting
  const lastBar = bars1m[bars1m.length - 1];
  const bots: BacktestBotReport[] = engines.map(({ engine, trades }) => {
    if (lastBar) engine.manualClose(lastBar.close, lastBar.open_time, 'END_OF_TEST');
    const snap = engine.snapshot(lastBar?.close ?? 0);

    let grossWins = 0;
    let grossLosses = 0;
    let eq = snap.startUsdt;
    let peak = eq;
    let maxDdPct = 0;
    let sumR = 0;

    for (const t of trades) {
      if (t.netUsdt > 0) grossWins += t.netUsdt;
      else if (t.netUsdt < 0) grossLosses += Math.abs(t.netUsdt);
      eq += t.netUsdt;
      if (eq > peak) peak = eq;
      const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 0;
      if (dd > maxDdPct) maxDdPct = dd;
      sumR += t.rMultiple;
    }

    const totalNetUsdt = eq - snap.startUsdt;
    const totalNetPct = (totalNetUsdt / snap.startUsdt) * 100;
    const n = trades.length;
    const pf = grossLosses > 0 ? +(grossWins / grossLosses).toFixed(2) : (grossWins > 0 ? 99 : 0);

    return {
      botId: snap.botId,
      timeframe: snap.timeframe,
      version: snap.version,
      startUsdt: snap.startUsdt,
      endUsdt: +eq.toFixed(2),
      totalNetUsdt: +totalNetUsdt.toFixed(2),
      totalNetPct: +totalNetPct.toFixed(2),
      tradesCount: n,
      winsCount: snap.winsCount,
      lossesCount: snap.lossesCount,
      beCount: snap.beCount,
      winRatePct: n > 0 ? +((snap.winsCount / n) * 100).toFixed(1) : 0,
      profitFactor: pf,
      maxDrawdownPct: +maxDdPct.toFixed(2),
      avgR: n > 0 ? +(sumR / n).toFixed(3) : 0,
      tp1Hits: snap.tp1Hits,
      tp2Hits: snap.tp2Hits,
      tp3Hits: snap.tp3Hits,
      tp1RatePct: n > 0 ? +((snap.tp1Hits / n) * 100).toFixed(1) : 0,
      tp2RatePct: n > 0 ? +((snap.tp2Hits / n) * 100).toFixed(1) : 0,
      tp3RatePct: n > 0 ? +((snap.tp3Hits / n) * 100).toFixed(1) : 0,
      sampleTrades: trades.slice(-8).reverse().map(t => ({
        entryTs: t.entryTs,
        exitTs: t.exitTs,
        entryPrice: +t.entryPrice.toFixed(2),
        avgExitPrice: +t.avgExitPrice.toFixed(2),
        exitReason: t.exitReason,
        netPct: +t.netPct.toFixed(2),
        netUsdt: +t.netUsdt.toFixed(2),
        rMultiple: +t.rMultiple.toFixed(2),
      })),
    };
  });

  const report: BacktestReport = {
    generatedAt: Date.now(),
    symbol: 'TAOUSDT',
    windowLabel: daysBack > 0 ? `Last ${daysBack}d` : 'All History',
    fromDate: bars1m.length ? new Date(bars1m[0].open_time).toISOString().slice(0, 10) : '',
    toDate: bars1m.length ? new Date(bars1m[bars1m.length - 1].open_time).toISOString().slice(0, 10) : '',
    bars1m: bars1m.length,
    feeRtPct: +(feeSidePct * 2).toFixed(3),
    bots,
  };

  const outPath = path.resolve('data/ob_ifvg_backtest.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  return report;
}

// Allow direct CLI execution: node src/ob_ifvg_backtest.ts [daysBack=180]
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  const days = Number(process.argv[2] ?? '180');
  const rep = runObIfvgBacktest(undefined, Number.isFinite(days) ? days : 180);
  console.log(`OB+IFVG Backtest · ${rep.windowLabel} (${rep.fromDate} → ${rep.toDate}) · ${rep.bars1m.toLocaleString()} 1m bars · Fee ${rep.feeRtPct}% RT`);
  console.table(rep.bots.map(b => ({
    Bot: b.botId,
    Trades: b.tradesCount,
    'Win%': b.winRatePct,
    PF: b.profitFactor,
    'Net%': b.totalNetPct,
    'Net$': b.totalNetUsdt,
    'MaxDD%': b.maxDrawdownPct,
    AvgR: b.avgR,
    'TP1%': b.tp1RatePct,
    'TP2%': b.tp2RatePct,
    'TP3%': b.tp3RatePct,
  })));
}
