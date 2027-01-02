import { loadConfig, type AppConfig } from './env.ts';
import type { CandleRow, createDatabase } from './db.ts';
import {
  checkBinanceAccount,
  fetchDerivatives,
  fetchFearAndGreed,
  fetchKlines,
  fetchPeerTickers,
  type AccountStatus,
  type PeerTicker,
} from './binance.ts';
import { evaluateReadiness, type ReadinessResult } from './predictor.ts';
import { fetchLiveNews } from './news.ts';
import { evaluateMarketEfficiency, type EfficiencyReport } from './efficiency.ts';
import { scanMultiStrategies, type MultiStrategyEvaluation } from './strategies.ts';
import {
  aggregateCandles,
  defaultObIfvgConfig,
  ObIfvgBotEngine,
  type BotId,
  type BotSnapshot,
  type ClosedObIfvgTrade,
  type ObIfvgConfig,
  type ObIfvgTimeframe,
  type ObIfvgVersion,
  type OpenObIfvgPosition,
} from './ob_ifvg.ts';
import {
  bidDepth,
  normOfi,
  sweep,
  volumeToxicity,
  type Level,
  type Print,
  type Top,
} from '../research/external/chatgpt-audit/TAO_rebound_lab/signals.ts';

const PEER_SYMBOLS = ['TAOUSDT', 'BTCUSDT', 'ETHUSDT', 'RENDERUSDT', 'FETUSDT', 'NEARUSDT'];

export interface LiveState {
  startedAt: number;
  spotWsConnected: boolean;
  liqWsConnected: boolean;
  lastTickTs: number;
  taoPrice: number;
  bid: number;
  ask: number;
  spreadAbs: number;
  spreadPct: number;
  bidQty5: number;
  askQty5: number;
  bidQty20: number;
  askQty20: number;
  imbalance5: number;
  imbalance20: number;
  normOfi: number | null;
  top3BidDepthUsd: number;
  top3DepthRatio: number;
  vpin: number | null;
  sweepSlippageBp: number | null;
  cvd1m: number;
  takerBuyPct1m: number;
  volQuote1m: number;
  last1mCandle: CandleRow | null;
  last1mReturnPct: number;
  btc1mReturnPct: number;
  lastClosedBarTs: number;
  peers: PeerTicker[];
  taoBtcRatio: number;
  derivatives: {
    ts: number;
    mark_price: number;
    index_price: number;
    basis_pct: number;
    funding_rate: number;
    next_funding_time: number;
    open_interest: number;
    open_interest_usdt: number;
  } | null;
  sentiment: { ts: number; value: number; label: string } | null;
  newsSummary: { count: number; taoCount: number; avgScore: number; bull: number; bear: number; shockRisk: boolean; breakingShock?: boolean; latestTaoTitle: string } | null;
  account: AccountStatus;
  paper: {
    autoEnabled: boolean;
    mode: 'EFFICIENT' | 'SMART' | 'ACTIVE';
    tradeSizePct: number;
    startUsdt: number;
    feeRtPct: number;
    flushThresholdPct: number;
    btcFlushThresholdPct: number;
    holdMinutes: number;
    tpPct: number;
    slPct: number;
    lockArmNetPct: number;
    lockFloorNetPct: number;
    profitLockArmed: boolean;
    equityUsdt: number;
    liveBalanceUsdt: number;
    totalPnlUsdt: number;
    totalPnlPct: number;
    totalFeesUsdt: number;
    unrealizedPnlUsdt: number;
    unrealizedPct: number;
    realizedPnlUsdt: number;
    openPositionId: number | null;
    openEntryPrice: number | null;
    openEntryTs: number | null;
    openQtyTao: number;
    openNotionalUsdt: number;
    freeUsdt: number;
    tradesCount: number;
    winsCount: number;
    lossesCount: number;
    lastDecision: string;
    dailyPnlUsdt: number;
    maxDailyLossUsdt: number;
    halted: boolean;
    trailArmPct: number;
    trailGivebackPct: number;
    peakGrossPct: number;
    armedKnife: {
      active: boolean;
      trigger: string;
      sizePct: number;
      armedAt: number;
      expiresAt: number;
      lowPrice: number;
    } | null;
  };
  readiness: ReadinessResult | null;
  mockBot: {
    auto1mEnabled: boolean;
    horizonMin: number;
    feeRtPct: number;
    regimeMode: 'AUTO' | 'd7' | 'd30' | 'd90' | 'all';
  };
  obIfvgBots: BotSnapshot[];
  efficiency: EfficiencyReport | null;
  strategyRadar: MultiStrategyEvaluation | null;
  errors: string[];
}

export function startCollector(
  initialConfig: AppConfig,
  store: ReturnType<typeof createDatabase>,
  onUpdate: () => void,
) {
  const state: LiveState = {
    startedAt: Date.now(),
    spotWsConnected: false,
    liqWsConnected: false,
    lastTickTs: 0,
    taoPrice: 0,
    bid: 0,
    ask: 0,
    spreadAbs: 0,
    spreadPct: 0,
    bidQty5: 0,
    askQty5: 0,
    bidQty20: 0,
    askQty20: 0,
    imbalance5: 0,
    imbalance20: 0,
    normOfi: null,
    top3BidDepthUsd: 0,
    top3DepthRatio: 1,
    vpin: null,
    sweepSlippageBp: null,
    cvd1m: 0,
    takerBuyPct1m: 50,
    volQuote1m: 0,
    last1mCandle: null,
    last1mReturnPct: 0,
    btc1mReturnPct: 0,
    lastClosedBarTs: 0,
    peers: [],
    taoBtcRatio: 0,
    derivatives: null,
    sentiment: null,
    newsSummary: null,
    account: {
      configured: Boolean(initialConfig.binanceApiKey && initialConfig.binanceApiSecret),
      connected: false,
      baseUrl: initialConfig.binanceBaseUrl,
      keyLength: initialConfig.binanceApiKey.length,
      secretLength: initialConfig.binanceApiSecret.length,
      keyValidFormat: false,
      checkedAt: 0,
      message: 'Checking...',
    },
    paper: {
      autoEnabled: true,
      mode: 'EFFICIENT',
      tradeSizePct: 25,
      startUsdt: initialConfig.paperStartUsdt,
      feeRtPct: initialConfig.paperFeeRt * 100,
      flushThresholdPct: -1.0,
      btcFlushThresholdPct: initialConfig.btcFlushThresholdPct,
      holdMinutes: 20,
      tpPct: 0,
      slPct: 1.0,
      lockArmNetPct: 0.20,
      lockFloorNetPct: 0.05,
      profitLockArmed: false,
      equityUsdt: initialConfig.paperStartUsdt,
      liveBalanceUsdt: initialConfig.paperStartUsdt,
      totalPnlUsdt: 0,
      totalPnlPct: 0,
      totalFeesUsdt: 0,
      unrealizedPnlUsdt: 0,
      unrealizedPct: 0,
      realizedPnlUsdt: 0,
      openPositionId: null,
      openEntryPrice: null,
      openEntryTs: null,
      openQtyTao: 0,
      openNotionalUsdt: 0,
      freeUsdt: initialConfig.paperStartUsdt,
      tradesCount: 0,
      winsCount: 0,
      lossesCount: 0,
      lastDecision: 'WAIT in USDT — waiting for high-probability setup (BUY ≥ 60% or TAO 1m ≤ -1.0%)',
      dailyPnlUsdt: 0,
      maxDailyLossUsdt: 30,
      halted: false,
      trailArmPct: 0.55, // verified 365d Strategy J winner: +0.55%/0.20%, Profit-Lock +0.20%->+0.05% net, SL -1.0%
      trailGivebackPct: 0.20,
      peakGrossPct: 0,
      armedKnife: null,
    },
    readiness: null,
    mockBot: {
      auto1mEnabled: false,
      horizonMin: 1,
      feeRtPct: initialConfig.paperFeeRt * 100,
      regimeMode: 'AUTO',
    },
    obIfvgBots: [],
    efficiency: null,
    strategyRadar: null,
    errors: [],
  };

  // --- Independent OB + IFVG Bot Suite (5m & 15m separate engines, V1 retest & V2 immediate) ---
  const BOT_SPECS: Array<{ tf: ObIfvgTimeframe; version: ObIfvgVersion }> = [
    { tf: '5m', version: 'V1' },
    { tf: '5m', version: 'V2' },
    { tf: '15m', version: 'V1' },
    { tf: '15m', version: 'V2' },
  ];

  const obIfvgEngines = new Map<BotId, ObIfvgBotEngine>();
  for (const spec of BOT_SPECS) {
    const cfg = defaultObIfvgConfig(spec.tf, spec.version, {
      feeSidePct: (initialConfig.paperFeeRt * 100) / 2,
      startUsdt: initialConfig.paperStartUsdt,
    });
    const engine = new ObIfvgBotEngine(cfg, {
      onOpen(pos: OpenObIfvgPosition) {
        try {
          return store.insertObIfvgOpen({
            trade_uid: pos.id,
            bot_id: pos.botId,
            timeframe: pos.timeframe,
            version: pos.version,
            entry_ts: pos.entryTs,
            entry_price: pos.entryPrice,
            initial_qty_tao: pos.initialQtyTao,
            remaining_qty_tao: pos.remainingQtyTao,
            initial_notional_usdt: pos.initialNotionalUsdt,
            initial_stop_price: pos.initialStopPrice,
            stop_price: pos.stopPrice,
            risk_per_tao: pos.riskPerTao,
            risk_pct: pos.riskPct,
            tp1_price: pos.tp1Price,
            tp2_price: pos.tp2Price,
            tp3_price: pos.tp3Price,
            fees_usdt: pos.realizedFeesUsdt,
            ob_low: pos.obLow,
            ob_high: pos.obHigh,
            ifvg_low: pos.ifvgLow,
            ifvg_high: pos.ifvgHigh,
            fills_json: JSON.stringify(pos.fills),
            notes: pos.notes,
          });
        } catch (e) {
          pushErr(`OB/IFVG open DB: ${(e as Error).message}`);
          return undefined;
        }
      },
      onUpdate(pos: OpenObIfvgPosition) {
        if (!pos.dbId) return;
        try {
          store.updateObIfvgOpen(pos.dbId, {
            remaining_qty_tao: pos.remainingQtyTao,
            stop_price: pos.stopPrice,
            tp1_hit: pos.tp1Hit,
            tp2_hit: pos.tp2Hit,
            tp3_hit: pos.tp3Hit,
            risk_free_armed: pos.riskFreeArmed,
            gross_usdt: pos.realizedGrossUsdt,
            fees_usdt: pos.realizedFeesUsdt,
            net_usdt: pos.realizedNetUsdt,
            fills_json: JSON.stringify(pos.fills),
          });
        } catch (e) {
          pushErr(`OB/IFVG upd DB: ${(e as Error).message}`);
        }
      },
      onClose(trade: ClosedObIfvgTrade) {
        try {
          store.closeObIfvgTrade(trade.id, {
            remaining_qty_tao: 0,
            stop_price: trade.initialStopPrice,
            tp1_hit: trade.tp1Hit,
            tp2_hit: trade.tp2Hit,
            tp3_hit: trade.tp3Hit,
            risk_free_armed: trade.riskFreeArmed,
            exit_ts: trade.exitTs,
            avg_exit_price: trade.avgExitPrice,
            exit_reason: trade.exitReason,
            gross_usdt: trade.grossUsdt,
            fees_usdt: trade.feesUsdt,
            net_usdt: trade.netUsdt,
            net_pct: trade.netPct,
            r_multiple: trade.rMultiple,
            fills_json: JSON.stringify(trade.fills),
          });
        } catch (e) {
          pushErr(`OB/IFVG close DB: ${(e as Error).message}`);
        }
      },
    });
    obIfvgEngines.set(cfg.botId, engine);
  }

  let cur5mBar: CandleRow | null = null;
  let cur15mBar: CandleRow | null = null;

  function syncObIfvgSnapshots() {
    const px = state.bid > 0 ? state.bid : state.taoPrice;
    state.obIfvgBots = BOT_SPECS.map(s => obIfvgEngines.get(`${s.tf}-${s.version}` as BotId)!.snapshot(px));
  }

  function restoreObIfvgFromDb() {
    for (const [botId, engine] of obIfvgEngines.entries()) {
      const rows = store.getObIfvgTrades(500, botId);
      let realizedNetUsdt = 0, tradesCount = 0, winsCount = 0, lossesCount = 0, beCount = 0;
      let tp1Hits = 0, tp2Hits = 0, tp3Hits = 0;
      let openPos: OpenObIfvgPosition | null = null;
      for (const r of rows) {
        if (r.tp1_hit) tp1Hits++;
        if (r.tp2_hit) tp2Hits++;
        if (r.tp3_hit) tp3Hits++;
        if (r.status === 'OPEN' && !openPos) {
          let fills: OpenObIfvgPosition['fills'] = [];
          try { fills = JSON.parse(String(r.fills_json || '[]')); } catch {}
          openPos = {
            id: String(r.trade_uid),
            dbId: Number(r.id),
            botId,
            timeframe: String(r.timeframe) as ObIfvgTimeframe,
            version: String(r.version) as ObIfvgVersion,
            entryTs: Number(r.entry_ts),
            entryPrice: Number(r.entry_price),
            initialQtyTao: Number(r.initial_qty_tao),
            remainingQtyTao: Number(r.remaining_qty_tao),
            initialNotionalUsdt: Number(r.initial_notional_usdt),
            entryFeeUsdt: Number(r.fees_usdt),
            initialStopPrice: Number(r.initial_stop_price),
            stopPrice: Number(r.stop_price),
            riskPerTao: Number(r.risk_per_tao),
            riskPct: Number(r.risk_pct),
            tp1Price: Number(r.tp1_price),
            tp2Price: Number(r.tp2_price),
            tp3Price: Number(r.tp3_price),
            tp1Hit: Boolean(r.tp1_hit),
            tp2Hit: Boolean(r.tp2_hit),
            tp3Hit: Boolean(r.tp3_hit),
            riskFreeArmed: Boolean(r.risk_free_armed),
            realizedGrossUsdt: Number(r.gross_usdt),
            realizedFeesUsdt: Number(r.fees_usdt),
            realizedNetUsdt: Number(r.net_usdt),
            obLow: Number(r.ob_low),
            obHigh: Number(r.ob_high),
            ifvgLow: Number(r.ifvg_low),
            ifvgHigh: Number(r.ifvg_high),
            fills,
            notes: String(r.notes || ''),
          };
        } else if (r.status === 'CLOSED') {
          tradesCount++;
          const net = Number(r.net_usdt || 0);
          realizedNetUsdt += net;
          if (net > 0.01) winsCount++;
          else if (net < -0.01) lossesCount++;
          else beCount++;
        }
      }
      engine.restoreStats({ realizedNetUsdt, tradesCount, winsCount, lossesCount, beCount, tp1Hits, tp2Hits, tp3Hits, openPos });
    }
  }

  function warmupObIfvgEngines() {
    restoreObIfvgFromDb();
    // Use stored 5m / 15m candles (or aggregate from recent 1m bars if sparse)
    let bars5m = store.getCandles('TAOUSDT', '5m', 240);
    let bars15m = store.getCandles('TAOUSDT', '15m', 200);
    if (bars5m.length < 40) {
      bars5m = aggregateCandles(store.getCandles('TAOUSDT', '1m', 1500), 5);
    }
    if (bars15m.length < 40) {
      bars15m = aggregateCandles(store.getCandles('TAOUSDT', '1m', 3500), 15);
    }
    const nowBucket5 = Math.floor(Date.now() / (5 * 60_000)) * (5 * 60_000);
    const nowBucket15 = Math.floor(Date.now() / (15 * 60_000)) * (15 * 60_000);
    const closed5m = bars5m.filter(b => b.open_time < nowBucket5);
    const closed15m = bars15m.filter(b => b.open_time < nowBucket15);
    cur5mBar = bars5m.find(b => b.open_time === nowBucket5) ?? null;
    cur15mBar = bars15m.find(b => b.open_time === nowBucket15) ?? null;

    obIfvgEngines.get('5m-V1')!.warmup(closed5m);
    obIfvgEngines.get('5m-V2')!.warmup(closed5m);
    obIfvgEngines.get('15m-V1')!.warmup(closed15m);
    obIfvgEngines.get('15m-V2')!.warmup(closed15m);
    syncObIfvgSnapshots();
  }

  function feedClosed1mToObIfvg(bar1m: CandleRow) {
    // 5m rollup
    const b5 = Math.floor(bar1m.open_time / (5 * 60_000)) * (5 * 60_000);
    if (!cur5mBar || cur5mBar.open_time !== b5) {
      if (cur5mBar) {
        store.upsertCandles([cur5mBar]);
        obIfvgEngines.get('5m-V1')!.onClosedBar(cur5mBar);
        obIfvgEngines.get('5m-V2')!.onClosedBar(cur5mBar);
      }
      cur5mBar = { ...bar1m, timeframe: '5m', open_time: b5 };
    } else {
      if (bar1m.high > cur5mBar.high) cur5mBar.high = bar1m.high;
      if (bar1m.low < cur5mBar.low) cur5mBar.low = bar1m.low;
      cur5mBar.close = bar1m.close;
      cur5mBar.volume += bar1m.volume;
      cur5mBar.quote_volume += bar1m.quote_volume;
      cur5mBar.trades += bar1m.trades;
      cur5mBar.taker_buy_base += bar1m.taker_buy_base;
      cur5mBar.taker_buy_quote += bar1m.taker_buy_quote;
    }
    // Check if this 1m bar is the final minute of its 5m bucket (e.g. :04, :09, :14...)
    if ((bar1m.open_time + 60_000) % (5 * 60_000) === 0 && cur5mBar) {
      store.upsertCandles([cur5mBar]);
      obIfvgEngines.get('5m-V1')!.onClosedBar(cur5mBar);
      obIfvgEngines.get('5m-V2')!.onClosedBar(cur5mBar);
      cur5mBar = null;
    }

    // 15m rollup
    const b15 = Math.floor(bar1m.open_time / (15 * 60_000)) * (15 * 60_000);
    if (!cur15mBar || cur15mBar.open_time !== b15) {
      if (cur15mBar) {
        store.upsertCandles([cur15mBar]);
        obIfvgEngines.get('15m-V1')!.onClosedBar(cur15mBar);
        obIfvgEngines.get('15m-V2')!.onClosedBar(cur15mBar);
      }
      cur15mBar = { ...bar1m, timeframe: '15m', open_time: b15 };
    } else {
      if (bar1m.high > cur15mBar.high) cur15mBar.high = bar1m.high;
      if (bar1m.low < cur15mBar.low) cur15mBar.low = bar1m.low;
      cur15mBar.close = bar1m.close;
      cur15mBar.volume += bar1m.volume;
      cur15mBar.quote_volume += bar1m.quote_volume;
      cur15mBar.trades += bar1m.trades;
      cur15mBar.taker_buy_base += bar1m.taker_buy_base;
      cur15mBar.taker_buy_quote += bar1m.taker_buy_quote;
    }
    if ((bar1m.open_time + 60_000) % (15 * 60_000) === 0 && cur15mBar) {
      store.upsertCandles([cur15mBar]);
      obIfvgEngines.get('15m-V1')!.onClosedBar(cur15mBar);
      obIfvgEngines.get('15m-V2')!.onClosedBar(cur15mBar);
      cur15mBar = null;
    }
    syncObIfvgSnapshots();
  }

  function controlObIfvgBot(action: string, botId?: string, patch?: Partial<ObIfvgConfig> & { enabled?: boolean }) {
    const targets = botId && obIfvgEngines.has(botId as BotId)
      ? [botId as BotId]
      : (botId === 'ALL' ? [...obIfvgEngines.keys()] : []);
    if (!targets.length) return { ok: false, error: `Unknown botId: ${botId}` };
    for (const id of targets) {
      const eng = obIfvgEngines.get(id)!;
      if (action === 'toggle' || action === 'enable' || action === 'disable') {
        eng.enabled = action === 'enable' ? true : (action === 'disable' ? false : !eng.enabled);
      } else if (action === 'close') {
        const px = state.bid > 0 ? state.bid : state.taoPrice;
        if (px > 0) eng.manualClose(px, Date.now(), 'MANUAL_CLOSE');
      } else if (action === 'reset') {
        store.clearObIfvgTrades(id);
        eng.reset(true);
      } else if (action === 'config' && patch) {
        if (typeof patch.enabled === 'boolean') eng.enabled = patch.enabled;
        if (Number.isFinite(patch.allocationPct)) eng.config.allocationPct = Math.min(1, Math.max(0.05, Number(patch.allocationPct)));
        if (Number.isFinite(patch.feeSidePct)) eng.config.feeSidePct = Math.min(0.5, Math.max(0, Number(patch.feeSidePct)));
        if (Number.isFinite(patch.tp1Pct)) eng.config.tp1Pct = Math.min(0.9, Math.max(0.1, Number(patch.tp1Pct)));
        if (Number.isFinite(patch.tp2Pct)) eng.config.tp2Pct = Math.min(0.9, Math.max(0, Number(patch.tp2Pct)));
        if (typeof patch.feeAdjustedBe === 'boolean') eng.config.feeAdjustedBe = patch.feeAdjustedBe;
        if (Number.isFinite(patch.minRiskPct)) eng.config.minRiskPct = Math.max(0.05, Math.min(2, Number(patch.minRiskPct)));
        if (Number.isFinite(patch.maxRiskPct)) eng.config.maxRiskPct = Math.max(0.5, Math.min(10, Number(patch.maxRiskPct)));
      } else {
        return { ok: false, error: `Unknown action: ${action}` };
      }
    }
    syncObIfvgSnapshots();
    onUpdate();
    return { ok: true, bots: state.obIfvgBots };
  }

  let cvdWindowStart = Math.floor(Date.now() / 60_000) * 60_000;
  let cvdAccum = 0;
  let recentTops: Top[] = [];
  let recentPrints: Print[] = [];
  let lastBids: Level[] = [];
  let lastAsks: Level[] = [];
  let depthHistory: Array<{ ts: number; usd: number }> = [];
  let spotWs: WebSocket | null = null;
  let liqWs: WebSocket | null = null;
  let stopped = false;

  const pushErr = (msg: string) => {
    const entry = `[${new Date().toISOString().slice(11, 19)}] ${msg}`;
    state.errors = [entry, ...state.errors].slice(0, 8);
  };

  let lastPaperExitTs = 0;
  let lastPaperExitWasLoss = false;

  function loadPersistedPaperConfig() {
    const saved = store.getKv<Partial<LiveState['paper']>>('paper_bot_config');
    if (!saved) return;
    if (typeof saved.autoEnabled === 'boolean') state.paper.autoEnabled = saved.autoEnabled;
    if (saved.mode === 'EFFICIENT' || saved.mode === 'SMART' || saved.mode === 'ACTIVE') state.paper.mode = saved.mode;
    if (Number.isFinite(saved.tradeSizePct)) state.paper.tradeSizePct = Math.max(5, Math.min(100, Number(saved.tradeSizePct)));
    if (Number.isFinite(saved.startUsdt) && Number(saved.startUsdt) >= 10) state.paper.startUsdt = Number(saved.startUsdt);
    if (Number.isFinite(saved.feeRtPct)) state.paper.feeRtPct = Math.max(0, Math.min(1, Number(saved.feeRtPct)));
    if (Number.isFinite(saved.flushThresholdPct)) state.paper.flushThresholdPct = Math.min(-0.1, Number(saved.flushThresholdPct));
    if (Number.isFinite(saved.btcFlushThresholdPct)) state.paper.btcFlushThresholdPct = Math.min(-0.1, Number(saved.btcFlushThresholdPct));
    if (Number.isFinite(saved.holdMinutes)) state.paper.holdMinutes = Math.max(1, Math.min(240, Math.round(Number(saved.holdMinutes))));
    if (Number.isFinite(saved.tpPct)) state.paper.tpPct = Math.max(0, Math.min(20, Number(saved.tpPct)));
    if (Number.isFinite(saved.slPct)) state.paper.slPct = Math.max(0, Math.min(20, Number(saved.slPct)));
    if (Number.isFinite(saved.lockArmNetPct)) state.paper.lockArmNetPct = Math.max(0, Math.min(5, Number(saved.lockArmNetPct)));
    if (Number.isFinite(saved.lockFloorNetPct)) state.paper.lockFloorNetPct = Math.max(0, Math.min(5, Number(saved.lockFloorNetPct)));
    if (Number.isFinite(saved.trailArmPct)) state.paper.trailArmPct = Math.max(0.1, Math.min(10, Number(saved.trailArmPct)));
    if (Number.isFinite(saved.trailGivebackPct)) state.paper.trailGivebackPct = Math.max(0.05, Math.min(5, Number(saved.trailGivebackPct)));
    if (Number.isFinite(saved.maxDailyLossUsdt) && Number(saved.maxDailyLossUsdt) >= 1) state.paper.maxDailyLossUsdt = Number(saved.maxDailyLossUsdt);
  }

  function persistPaperConfig() {
    store.setKv('paper_bot_config', {
      autoEnabled: state.paper.autoEnabled,
      mode: state.paper.mode,
      tradeSizePct: state.paper.tradeSizePct,
      startUsdt: state.paper.startUsdt,
      feeRtPct: state.paper.feeRtPct,
      flushThresholdPct: state.paper.flushThresholdPct,
      btcFlushThresholdPct: state.paper.btcFlushThresholdPct,
      holdMinutes: state.paper.holdMinutes,
      tpPct: state.paper.tpPct,
      slPct: state.paper.slPct,
      lockArmNetPct: state.paper.lockArmNetPct,
      lockFloorNetPct: state.paper.lockFloorNetPct,
      trailArmPct: state.paper.trailArmPct,
      trailGivebackPct: state.paper.trailGivebackPct,
      maxDailyLossUsdt: state.paper.maxDailyLossUsdt,
    });
  }

  loadPersistedPaperConfig();

  function recomputePaperSummary() {
    const trades = store.getPaperTrades(500);
    const dayStart = new Date().setUTCHours(0, 0, 0, 0);
    let realized = 0;
    let totalFees = 0;
    let dailyPnl = 0;
    let wins = 0;
    let losses = 0;
    let closedCount = 0;
    let openRow: (typeof trades)[number] | null = null;
    for (const t of trades) {
      if (t.status === 'OPEN' && !openRow) openRow = t;
      if (t.status === 'CLOSED') {
        closedCount++;
        const pnl = t.net_usdt ?? 0;
        const feeUsd = t.notional_usdt * (t.fee_rt_pct / 100);
        realized += pnl;
        totalFees += feeUsd;
        if ((t.exit_ts ?? 0) >= dayStart) dailyPnl += pnl;
        if ((t.exit_ts ?? 0) > lastPaperExitTs) {
          lastPaperExitTs = t.exit_ts ?? 0;
          lastPaperExitWasLoss = pnl < 0;
        }
        if (pnl > 0) wins++;
        else losses++;
      }
    }
    state.paper.realizedPnlUsdt = realized;
    state.paper.totalFeesUsdt = totalFees;
    state.paper.dailyPnlUsdt = dailyPnl;
    state.paper.halted = state.paper.mode !== 'ACTIVE' && dailyPnl <= -state.paper.maxDailyLossUsdt;
    state.paper.equityUsdt = Math.max(0, state.paper.startUsdt + realized);
    state.paper.openPositionId = openRow?.id ?? null;
    state.paper.openEntryPrice = openRow?.entry_price ?? null;
    state.paper.openEntryTs = openRow?.entry_ts ?? null;
    state.paper.openQtyTao = openRow?.qty_tao ?? 0;
    state.paper.openNotionalUsdt = openRow?.notional_usdt ?? 0;
    state.paper.freeUsdt = Math.max(0, state.paper.equityUsdt - state.paper.openNotionalUsdt);
    state.paper.tradesCount = closedCount;
    state.paper.winsCount = wins;
    state.paper.lossesCount = losses;
    updateUnrealized();
  }

  function updateUnrealized() {
    if (!state.paper.openPositionId || !state.paper.openEntryPrice) {
      state.paper.unrealizedPnlUsdt = 0;
      state.paper.unrealizedPct = 0;
      state.paper.liveBalanceUsdt = state.paper.equityUsdt;
      state.paper.totalPnlUsdt = state.paper.equityUsdt - state.paper.startUsdt;
      state.paper.totalPnlPct = state.paper.startUsdt > 0 ? (state.paper.totalPnlUsdt / state.paper.startUsdt) * 100 : 0;
      return;
    }
    const open = store.getPaperTrades(20).find(t => t.id === state.paper.openPositionId);
    const notional = open?.notional_usdt ?? (state.paper.equityUsdt * 0.15);
    const exitRef = state.bid > 0 ? state.bid : state.taoPrice;
    if (exitRef <= 0) return;
    const grossPct = ((exitRef - state.paper.openEntryPrice) / state.paper.openEntryPrice) * 100;
    const netPct = grossPct - state.paper.feeRtPct;
    state.paper.unrealizedPct = netPct;
    state.paper.unrealizedPnlUsdt = notional * (netPct / 100);
    state.paper.liveBalanceUsdt = state.paper.equityUsdt + state.paper.unrealizedPnlUsdt;
    state.paper.totalPnlUsdt = state.paper.liveBalanceUsdt - state.paper.startUsdt;
    state.paper.totalPnlPct = state.paper.startUsdt > 0 ? (state.paper.totalPnlUsdt / state.paper.startUsdt) * 100 : 0;
  }

  function checkLiveBarriers() {
    if (!state.paper.openPositionId || !state.paper.openEntryPrice) {
      state.paper.peakGrossPct = 0;
      state.paper.profitLockArmed = false;
      return;
    }
    const open = store.getPaperTrades(20).find(t => t.id === state.paper.openPositionId);
    const qty = open?.qty_tao ?? 0;
    // Realistic executable SELL VWAP via signals.ts sweep() when depth is available
    let exitRef = state.bid > 0 ? state.bid : state.taoPrice;
    if (lastBids.length > 0 && qty > 0) {
      try {
        const sw = sweep('SELL', lastBids, qty);
        if (sw.vwap) exitRef = sw.vwap;
      } catch {}
    }
    if (exitRef <= 0) return;
    const grossPct = ((exitRef - state.paper.openEntryPrice) / state.paper.openEntryPrice) * 100;
    const netPct = grossPct - state.paper.feeRtPct;
    if (grossPct > state.paper.peakGrossPct) state.paper.peakGrossPct = grossPct;
    const peakNetPct = state.paper.peakGrossPct - state.paper.feeRtPct;
    const heldMin = state.paper.openEntryTs ? (Date.now() - state.paper.openEntryTs) / 60_000 : 0;

    // Small-Profit Lock Ratchet (Strategy J — 365d verified 71.4% WR, PF 1.49):
    // Once net profit hits lockArmNetPct (+0.20% net), auto-sell if it slips back to lockFloorNetPct (+0.05% net)
    if (state.paper.lockArmNetPct > 0 && peakNetPct >= state.paper.lockArmNetPct) {
      state.paper.profitLockArmed = true;
    }

    let reason: string | null = null;
    if (state.paper.slPct > 0 && grossPct <= -state.paper.slPct) {
      reason = `SL_${grossPct.toFixed(2)}%`;
    } else if (state.paper.tpPct > 0 && grossPct >= state.paper.tpPct && netPct > 0) {
      reason = `INSTANT_TP_+${grossPct.toFixed(2)}%`;
    } else if (
      state.paper.profitLockArmed &&
      state.paper.lockFloorNetPct >= 0 &&
      netPct <= state.paper.lockFloorNetPct
    ) {
      reason = `PROFIT_LOCK_+${Math.max(0, netPct).toFixed(2)}%`;
    } else if (
      state.paper.peakGrossPct >= state.paper.trailArmPct &&
      state.paper.peakGrossPct - grossPct >= state.paper.trailGivebackPct &&
      netPct > 0
    ) {
      reason = `TRAIL_${state.paper.peakGrossPct.toFixed(2)}→${grossPct.toFixed(2)}%`;
    } else if (state.readiness && state.readiness.sellPct >= 70 && heldMin >= 2 && netPct > 0.03) {
      reason = `SELL_SIG_${state.readiness.sellPct}%`;
    } else if (heldMin >= state.paper.holdMinutes) {
      reason = `TIME_${state.paper.holdMinutes}M`;
    }
    if (reason) {
      store.closePaperTrade(state.paper.openPositionId, Date.now(), exitRef, reason, state.paper.feeRtPct / 100);
      state.paper.peakGrossPct = 0;
      state.paper.profitLockArmed = false;
      state.paper.lastDecision = `SOLD TAO (${reason}) @ $${exitRef.toFixed(2)} — net ${netPct >= 0 ? '+' : ''}${netPct.toFixed(2)}%`;
      recomputePaperSummary();
      onUpdate();
    }
  }

  function tryExecuteArmedKnife() {
    const ak = state.paper.armedKnife;
    if (!ak || !ak.active || state.paper.openPositionId || !state.paper.autoEnabled || state.paper.halted) return;
    const now = Date.now();
    const curPrice = state.bid > 0 ? state.bid : state.taoPrice;
    if (curPrice > 0 && curPrice < ak.lowPrice) ak.lowPrice = curPrice;

    if (now > ak.expiresAt) {
      state.paper.armedKnife = null;
      state.paper.lastDecision = `KNIFE AVOIDED (${ak.trigger}) — no stabilization within 3m (saved capital!)`;
      onUpdate();
      return;
    }

    // Stabilization checks based on TAO_rebound_lab (avoid Dec 4 waterfall!)
    const ofiOk = state.normOfi === null || state.normOfi >= -0.15;
    const depthOk = state.top3BidDepthUsd === 0 || (state.top3BidDepthUsd >= 2000 && state.top3DepthRatio >= 0.55);
    const bounceOk = curPrice >= ak.lowPrice * 1.0006; // bounced +6 bp off local flush low
    const spreadOk = state.spreadPct <= 0.12;
    const slipOk = state.sweepSlippageBp === null || state.sweepSlippageBp <= 10;

    if (ofiOk && depthOk && bounceOk && spreadOk && slipOk) {
      const qtyEst = (state.paper.equityUsdt * ak.sizePct) / (state.ask || curPrice);
      let entryPrice = state.ask > 0 ? state.ask : curPrice;
      if (lastAsks.length > 0 && qtyEst > 0) {
        try {
          const sw = sweep('BUY', lastAsks, qtyEst);
          if (sw.vwap) entryPrice = sw.vwap;
        } catch {}
      }
      const notional = Math.max(5, Math.min(state.paper.equityUsdt, state.paper.equityUsdt * ak.sizePct));
      // Round strictly down to Binance TAOUSDT LOT_SIZE stepSize (0.0001 TAO)
      const qty = Math.floor((notional / entryPrice) * 10_000) / 10_000;
      const actualNotional = qty * entryPrice;
      if (actualNotional < 5 || qty <= 0) {
        state.paper.armedKnife = null;
        state.paper.lastDecision = `SKIPPED — below Binance $5.00 minNotional`;
        return;
      }
      store.openPaperTrade({
        trigger_type: `${ak.trigger}_CONF (${qty.toFixed(4)} TAO)`,
        signal_ts: ak.armedAt,
        entry_ts: now,
        entry_price: entryPrice,
        qty_tao: qty,
        notional_usdt: actualNotional,
        fee_rt_pct: state.paper.feeRtPct,
        hold_target_min: state.paper.holdMinutes,
        notes: `ofi=${state.normOfi?.toFixed(2) ?? 'n/a'}, d3=$${Math.round(state.top3BidDepthUsd)}, vpin=${state.vpin?.toFixed(2) ?? 'n/a'}, slip=${state.sweepSlippageBp?.toFixed(1) ?? 'n/a'}bp`,
      });
      state.paper.armedKnife = null;
      state.paper.peakGrossPct = 0;
      state.paper.lastDecision = `CONFIRMED BUY ${qty.toFixed(4)} TAO ($${actualNotional.toFixed(2)}) @ $${entryPrice.toFixed(2)} — will sell 100% back to USDT`;
      recomputePaperSummary();
      onUpdate();
    } else {
      const waitSec = Math.max(0, Math.ceil((ak.expiresAt - now) / 1000));
      state.paper.lastDecision = `ARMED (${waitSec}s) · waiting stabilizer: ${ofiOk ? 'OFI✓' : 'OFI…'} ${depthOk ? 'Depth✓' : 'Depth…'} ${bounceOk ? 'Bounce✓' : 'Low…'} ${spreadOk ? 'Spr✓' : 'Spr!'}`;
    }
  }

  function manualPaperBuy(notionalPct = 0.5, notionalUsdtOverride?: number) {
    if (state.paper.openPositionId) return { ok: false, error: 'Position already open' };
    const entryPrice = state.ask > 0 ? state.ask : state.taoPrice;
    if (entryPrice <= 0) return { ok: false, error: 'Waiting for live TAO price' };
    const notional = Number.isFinite(notionalUsdtOverride) && Number(notionalUsdtOverride) >= 5
      ? Math.min(state.paper.equityUsdt, Number(notionalUsdtOverride))
      : Math.max(5, state.paper.equityUsdt * Math.min(1, Math.max(0.01, notionalPct)));
    const qty = Math.floor((notional / entryPrice) * 10_000) / 10_000;
    const actualNotional = qty * entryPrice;
    if (actualNotional < 5 || qty <= 0) return { ok: false, error: 'Below Binance $5.00 minNotional' };
    store.openPaperTrade({
      trigger_type: `MANUAL (${qty.toFixed(4)} TAO)`,
      signal_ts: Date.now(),
      entry_ts: Date.now(),
      entry_price: entryPrice,
      qty_tao: qty,
      notional_usdt: actualNotional,
      fee_rt_pct: state.paper.feeRtPct,
      hold_target_min: state.paper.holdMinutes,
      notes: `spread=${state.spreadPct.toFixed(3)}%, imb20=${state.imbalance20.toFixed(2)}, tbr=${state.takerBuyPct1m.toFixed(1)}%`,
    });
    state.paper.lastDecision = `BOUGHT ${qty.toFixed(4)} TAO ($${actualNotional.toFixed(2)}) @ $${entryPrice.toFixed(2)} — will sell 100% back to USDT`;
    recomputePaperSummary();
    onUpdate();
    return { ok: true, entryPrice, qty, notional: actualNotional };
  }

  function manualPaperClose() {
    if (!state.paper.openPositionId) return { ok: false, error: 'No open position' };
    const exitPrice = state.bid > 0 ? state.bid : state.taoPrice;
    const res = store.closePaperTrade(state.paper.openPositionId, Date.now(), exitPrice, 'MANUAL_CLOSE', state.paper.feeRtPct / 100);
    recomputePaperSummary();
    onUpdate();
    return { ok: true, exitPrice, ...res };
  }

  function updatePaperConfig(patch: Partial<LiveState['paper']>) {
    if (typeof patch.autoEnabled === 'boolean') state.paper.autoEnabled = patch.autoEnabled;
    if (patch.mode === 'EFFICIENT' || patch.mode === 'SMART' || patch.mode === 'ACTIVE') {
      state.paper.mode = patch.mode;
      state.paper.armedKnife = null;
      if (patch.mode === 'EFFICIENT') {
        // Apply Strategy J verified 365d winner defaults unless caller explicitly overrides them
        if (!Number.isFinite(patch.flushThresholdPct)) state.paper.flushThresholdPct = -0.75;
        if (!Number.isFinite(patch.slPct)) state.paper.slPct = 1.0;
        if (!Number.isFinite(patch.tpPct)) state.paper.tpPct = 0;
        if (!Number.isFinite(patch.holdMinutes)) state.paper.holdMinutes = 20;
        if (!Number.isFinite(patch.lockArmNetPct)) state.paper.lockArmNetPct = 0.20;
        if (!Number.isFinite(patch.lockFloorNetPct)) state.paper.lockFloorNetPct = 0.05;
        state.paper.trailArmPct = 0.55;
        state.paper.trailGivebackPct = 0.20;
        state.paper.lastDecision = 'EFFICIENT Mode ON (365d verified: 71.4% WR, PF 1.49) — Profit-Lock +0.20%→+0.05% net, skipping condensed/down markets';
      } else if (patch.mode === 'ACTIVE') {
        state.paper.lastDecision = `ACTIVE Mock Mode ON — trading ${state.paper.tradeSizePct}% of $${state.paper.equityUsdt.toFixed(2)} balance on live 1m setups (high fee drag!)`;
      } else {
        state.paper.lastDecision = 'SMART Mode ON — waiting for panic flush or BUY ≥ 60%';
      }
    }
    if (Number.isFinite(patch.tradeSizePct)) state.paper.tradeSizePct = Math.max(5, Math.min(100, Number(patch.tradeSizePct)));
    if (Number.isFinite(patch.startUsdt) && Number(patch.startUsdt) >= 10) {
      state.paper.startUsdt = Number(patch.startUsdt);
      recomputePaperSummary();
    }
    if (Number.isFinite(patch.flushThresholdPct)) state.paper.flushThresholdPct = Math.min(-0.1, Number(patch.flushThresholdPct));
    if (Number.isFinite(patch.btcFlushThresholdPct)) state.paper.btcFlushThresholdPct = Math.min(-0.1, Number(patch.btcFlushThresholdPct));
    if (Number.isFinite(patch.holdMinutes)) state.paper.holdMinutes = Math.max(1, Math.min(240, Math.round(Number(patch.holdMinutes))));
    if (Number.isFinite(patch.feeRtPct)) state.paper.feeRtPct = Math.max(0, Math.min(1, Number(patch.feeRtPct)));
    if (Number.isFinite(patch.tpPct)) state.paper.tpPct = Math.max(0, Math.min(20, Number(patch.tpPct)));
    if (Number.isFinite(patch.slPct)) state.paper.slPct = Math.max(0, Math.min(20, Number(patch.slPct)));
    if (Number.isFinite(patch.lockArmNetPct)) state.paper.lockArmNetPct = Math.max(0, Math.min(5, Number(patch.lockArmNetPct)));
    if (Number.isFinite(patch.lockFloorNetPct)) state.paper.lockFloorNetPct = Math.max(0, Math.min(5, Number(patch.lockFloorNetPct)));
    if (Number.isFinite(patch.trailArmPct)) state.paper.trailArmPct = Math.max(0.1, Math.min(10, Number(patch.trailArmPct)));
    if (Number.isFinite(patch.trailGivebackPct)) state.paper.trailGivebackPct = Math.max(0.05, Math.min(5, Number(patch.trailGivebackPct)));
    if (Number.isFinite(patch.maxDailyLossUsdt) && Number(patch.maxDailyLossUsdt) >= 1) state.paper.maxDailyLossUsdt = Number(patch.maxDailyLossUsdt);
    persistPaperConfig();
    recomputePaperSummary();
    refreshEfficiency();
    onUpdate();
    return state.paper;
  }

  function computeLiveTechnicals() {
    const recent = store.getCandles('TAOUSDT', '1m', 40);
    if (state.last1mCandle) {
      if (!recent.length || recent[recent.length - 1].open_time < state.last1mCandle.open_time) {
        recent.push(state.last1mCandle);
      } else if (recent[recent.length - 1].open_time === state.last1mCandle.open_time) {
        recent[recent.length - 1] = state.last1mCandle;
      }
    }
    if (recent.length < 22) {
      return { volRange20mPct: 0.136, tao5mPct: 0, tao15mPct: 0, rsi14: 50, ema9: state.taoPrice, ema21: state.taoPrice, rvol20m: 1 };
    }
    const last = recent[recent.length - 1];
    const bar5 = recent[Math.max(0, recent.length - 6)];
    const bar15 = recent[Math.max(0, recent.length - 16)];
    const slice20 = recent.slice(-21, -1);
    const volRange20mPct = slice20.reduce((s, c) => s + (c.open > 0 ? ((c.high - c.low) / c.open) * 100 : 0), 0) / (slice20.length || 1);
    const avgVol20 = slice20.reduce((s, c) => s + c.volume, 0) / (slice20.length || 1);
    const rvol20m = avgVol20 > 0 ? last.volume / avgVol20 : 1;

    // Simple Wilder RSI(14)
    let gain = 0, loss = 0;
    const start = Math.max(1, recent.length - 14);
    for (let i = start; i < recent.length; i++) {
      const d = recent[i].close - recent[i - 1].close;
      if (d > 0) gain += d; else loss -= d;
    }
    const avgG = gain / 14;
    const avgL = loss / 14;
    const rsi14 = avgL === 0 ? (avgG === 0 ? 50 : 100) : 100 - 100 / (1 + avgG / avgL);

    // EMA 9 and 21
    const calcEma = (n: number) => {
      const k = 2 / (n + 1);
      let e = recent[0].close;
      for (let i = 1; i < recent.length; i++) e = recent[i].close * k + e * (1 - k);
      return e;
    };

    return {
      volRange20mPct,
      tao5mPct: bar5.close > 0 ? ((last.close - bar5.close) / bar5.close) * 100 : 0,
      tao15mPct: bar15.close > 0 ? ((last.close - bar15.close) / bar15.close) * 100 : 0,
      rsi14,
      ema9: calcEma(9),
      ema21: calcEma(21),
      rvol20m,
    };
  }

  function computeReadinessInput(horizonMin: number) {
    const tech = computeLiveTechnicals();
    const peer = (sym: string) => state.peers.find(p => p.symbol === sym)?.change24hPct ?? 0;
    const tao24hPct = peer('TAOUSDT');
    const btc24hPct = peer('BTCUSDT');
    const eth24hPct = peer('ETHUSDT');
    const render24hPct = peer('RENDERUSDT');
    const fet24hPct = peer('FETUSDT');
    const near24hPct = peer('NEARUSDT');
    const aiPeers24hAvgPct = (render24hPct + fet24hPct + near24hPct) / 3;

    // 15m forced liquidations from SQLite
    const cutoff = Date.now() - 15 * 60_000;
    const liqs = store.getLiquidations(100) as Array<{ ts: number; symbol: string; side: string; usd_value: number }>;
    let longLiqUsd15m = 0, shortLiqUsd15m = 0;
    for (const l of liqs) {
      if (l.ts >= cutoff && l.symbol === 'TAOUSDT') {
        if (l.side === 'LONG_LIQ') longLiqUsd15m += l.usd_value;
        else shortLiqUsd15m += l.usd_value;
      }
    }

    // OI delta vs ~15m ago
    const prevDeriv = store.db.prepare('SELECT open_interest FROM derivatives_snapshots WHERE ts <= ? ORDER BY ts DESC LIMIT 1')
      .get(cutoff) as { open_interest: number } | undefined;
    const oiCur = state.derivatives?.open_interest ?? 0;
    const oiDeltaPct = prevDeriv && prevDeriv.open_interest > 0 ? ((oiCur - prevDeriv.open_interest) / prevDeriv.open_interest) * 100 : 0;

    // Latest V508 burn
    const latestBurn = store.getBurns(1)[0];
    const v508BurnTaoDay = latestBurn?.burned_tao ?? 1042;
    const newsSum = state.newsSummary ?? store.getNewsSentimentSummary(48);
    const now = new Date();

    return {
      tech,
      input: {
        tao1mPct: state.last1mReturnPct,
        tao5mPct: tech.tao5mPct,
        tao15mPct: tech.tao15mPct,
        tao24hPct,
        rsi14: tech.rsi14,
        ema9: tech.ema9,
        ema21: tech.ema21,
        rvol20m: tech.rvol20m,
        btc1mPct: state.btc1mReturnPct,
        btc24hPct,
        aiPeers24hAvgPct,
        render24hPct,
        eth24hPct,
        volRange20mPct: tech.volRange20mPct,
        spreadPct: state.spreadPct,
        imbalance5: state.imbalance5,
        imbalance20: state.imbalance20,
        normOfi: state.normOfi,
        top3BidDepthUsd: state.top3BidDepthUsd,
        top3DepthRatio: state.top3DepthRatio,
        vpin: state.vpin,
        sweepSlippageBp: state.sweepSlippageBp,
        takerBuyPct1m: state.takerBuyPct1m,
        cvd1m: state.cvd1m,
        fundingRate: state.derivatives?.funding_rate ?? 0,
        basisPct: state.derivatives?.basis_pct ?? 0,
        oiDeltaPct,
        longLiqUsd15m,
        shortLiqUsd15m,
        fngValue: state.sentiment?.value ?? 50,
        fngLabel: state.sentiment?.label ?? 'Neutral',
        newsAvgScore: newsSum.avgScore,
        newsTaoCount: newsSum.taoCount,
        newsShockRisk: newsSum.shockRisk,
        v508BurnTaoDay,
        hourUTC: now.getUTCHours(),
        dayOfWeekUTC: now.getUTCDay(),
        feeRtPct: state.mockBot.feeRtPct,
        horizonMin,
        regimeMode: state.mockBot.regimeMode,
      },
    };
  }

  function refreshEfficiency(closedBar?: CandleRow) {
    const recent = store.getCandles('TAOUSDT', '1m', 190);
    if (closedBar) {
      if (!recent.length || recent[recent.length - 1].open_time < closedBar.open_time) recent.push(closedBar);
      else if (recent[recent.length - 1].open_time === closedBar.open_time) recent[recent.length - 1] = closedBar;
    } else if (state.last1mCandle) {
      if (!recent.length || recent[recent.length - 1].open_time < state.last1mCandle.open_time) recent.push(state.last1mCandle);
      else if (recent[recent.length - 1].open_time === state.last1mCandle.open_time) recent[recent.length - 1] = state.last1mCandle;
    }
    const cdMs = (lastPaperExitWasLoss ? 10 : 5) * 60_000;
    const cooldownRemainingSec = lastPaperExitTs > 0 ? Math.max(0, (lastPaperExitTs + cdMs - Date.now()) / 1000) : 0;
    const tech = computeLiveTechnicals();
    const newsSum = state.newsSummary ?? store.getNewsSentimentSummary(48);
    // FIX: Use 4h breakingShock (not 48h recap news!) so old post-mortem articles don't lock the bot for 2 days
    const breakingShock = Boolean(newsSum.breakingShock);
    const eff = evaluateMarketEfficiency({
      candles1m: recent,
      taoPrice: state.bid > 0 ? state.bid : state.taoPrice,
      tao1mPct: state.last1mReturnPct,
      tao5mPct: tech.tao5mPct,
      btc1mPct: state.btc1mReturnPct,
      spreadPct: state.spreadPct,
      normOfi: state.normOfi,
      imbalance20: state.imbalance20,
      takerBuyPct1m: state.takerBuyPct1m,
      sweepSlippageBp: state.sweepSlippageBp,
      buyPct: state.readiness?.buyPct ?? 0,
      sellPct: state.readiness?.sellPct ?? 0,
      feeRtPct: state.paper.feeRtPct,
      newsShockRisk: breakingShock,
      obIfvgBots: state.obIfvgBots,
      cooldownRemainingSec,
      flushThresholdPct: Math.max(-1.0, Math.min(-0.5, state.paper.flushThresholdPct)),
      minRvolFlush: 2.0,
    });
    state.efficiency = eff;

    // Also run the 6-strategy multi-timeframe radar (1m + 15m + cross-asset + OB/IFVG)
    const nowMinBucket = Math.floor(Date.now() / 60_000) * 60_000;
    const closed1mList = recent.filter(b => b.open_time < nowMinBucket);
    const targetClosed = closedBar ?? closed1mList[closed1mList.length - 1] ?? null;
    if (targetClosed && closed1mList.length >= 10) {
      const now15 = Math.floor(Date.now() / 900_000) * 900_000;
      let bars15m = store.getCandles('TAOUSDT', '15m', 60).filter(b => b.open_time < now15);
      if (bars15m.length < 22) {
        bars15m = aggregateCandles(store.getCandles('TAOUSDT', '1m', 900), 15).filter(b => b.open_time < now15);
      }
      state.strategyRadar = scanMultiStrategies({
        closed1mBar: targetClosed,
        candles1m: closed1mList,
        candles15m: bars15m,
        taoPrice: state.bid > 0 ? state.bid : state.taoPrice,
        btc1mPct: state.btc1mReturnPct,
        spreadPct: state.spreadPct,
        normOfi: state.normOfi,
        takerBuyPct1m: state.takerBuyPct1m,
        buyPct: state.readiness?.buyPct ?? 0,
        sellPct: state.readiness?.sellPct ?? 0,
        bbwPct: eff.bbwPct,
        isCondensed: eff.isCondensed,
        htfTrend: eff.htfTrend,
        breakingShock,
        obIfvgBots: state.obIfvgBots,
        obConfluence: eff.obConfluence,
        flushThresholdPct: Math.max(-1.0, Math.min(-0.5, state.paper.flushThresholdPct)),
        minRvolFlush: 2.0,
      });
    }
    return eff;
  }

  function refreshReadiness() {
    state.readiness = evaluateReadiness(computeReadinessInput(state.mockBot.horizonMin).input);
    refreshEfficiency();
  }

  function recordPrediction(mode: 'MANUAL' | 'AUTO_1M', forcedDir?: 'BUY' | 'DOWN' | 'SKIP', horizonOverride?: number) {
    const horizon = [1, 2, 5, 15].includes(Number(horizonOverride)) ? Number(horizonOverride) : state.mockBot.horizonMin;
    const { tech, input } = computeReadinessInput(horizon);
    const evalRes = evaluateReadiness(input);
    const dir = forcedDir ?? evalRes.call;
    const entryPrice = dir === 'BUY'
      ? (state.ask > 0 ? state.ask : state.taoPrice)
      : dir === 'DOWN'
        ? (state.bid > 0 ? state.bid : state.taoPrice)
        : (state.taoPrice || state.bid || state.ask);
    if (entryPrice <= 0) return { ok: false, error: 'Waiting for live TAO price' };
    const now = Date.now();
    store.insertPrediction({
      mode,
      created_ts: now,
      resolve_due_ts: now + horizon * 60_000,
      horizon_min: horizon,
      symbol: 'TAOUSDT',
      predicted_dir: dir,
      readiness_score: evalRes.score,
      confidence_pct: evalRes.confidencePct,
      fee_rt_pct: state.mockBot.feeRtPct,
      entry_price: entryPrice,
      spread_pct: state.spreadPct,
      imb20: state.imbalance20,
      taker_buy_pct: state.takerBuyPct1m,
      tao_1m_pct: state.last1mReturnPct,
      btc_1m_pct: state.btc1mReturnPct,
      vol_range_20m_pct: tech.volRange20mPct,
      funding_rate: state.derivatives?.funding_rate ?? 0,
      session_utc: new Date(now).getUTCHours(),
      hist_bucket: evalRes.historicalBucket?.label ?? 'Live',
      summary: evalRes.summary,
    });
    state.readiness = evalRes;
    onUpdate();
    return { ok: true, dir, entryPrice, horizon, score: evalRes.score };
  }

  function settleDuePredictions() {
    const now = Date.now();
    const pending = store.getPendingPredictions();
    let changed = false;
    for (const p of pending) {
      if (now >= Number(p.resolve_due_ts)) {
        const dir = String(p.predicted_dir);
        const exitPrice = dir === 'BUY'
          ? (state.bid > 0 ? state.bid : state.taoPrice)
          : dir === 'DOWN'
            ? (state.ask > 0 ? state.ask : state.taoPrice)
            : (state.taoPrice || state.bid || state.ask);
        if (exitPrice > 0) {
          store.settlePrediction(Number(p.id), now, exitPrice);
          changed = true;
        }
      }
    }
    if (changed) onUpdate();
  }

  function updateMockBotConfig(patch: Partial<LiveState['mockBot']>) {
    if (typeof patch.auto1mEnabled === 'boolean') state.mockBot.auto1mEnabled = patch.auto1mEnabled;
    if ([1, 2, 5, 15].includes(Number(patch.horizonMin))) state.mockBot.horizonMin = Number(patch.horizonMin);
    if (Number.isFinite(patch.feeRtPct)) state.mockBot.feeRtPct = Math.max(0, Math.min(1, Number(patch.feeRtPct)));
    if (patch.regimeMode && ['AUTO', 'd7', 'd30', 'd90', 'all'].includes(patch.regimeMode)) {
      state.mockBot.regimeMode = patch.regimeMode;
    }
    refreshReadiness();
    onUpdate();
    return state.mockBot;
  }

  function evaluatePaperSignals(closedBar: CandleRow) {
    // Auto mock prediction on every closed 1m bar (when enabled)
    if (state.mockBot.auto1mEnabled && closedBar.open_time > state.lastClosedBarTs) {
      const retPct = closedBar.open > 0 ? ((closedBar.close - closedBar.open) / closedBar.open) * 100 : 0;
      state.last1mReturnPct = retPct;
      recordPrediction('AUTO_1M');
    }
    if (state.paper.openPositionId) {
      checkLiveBarriers();
      return;
    }
    if (!state.paper.autoEnabled) return;
    if (state.paper.halted) {
      state.paper.lastDecision = `PAUSED — daily loss limit (-$${state.paper.maxDailyLossUsdt}) reached`;
      return;
    }
    if (closedBar.open_time <= state.lastClosedBarTs) return;
    state.lastClosedBarTs = closedBar.open_time;
    const retPct = ((closedBar.close - closedBar.open) / closedBar.open) * 100;
    state.last1mReturnPct = retPct;
    refreshReadiness();

    // Risk guardrail: skip when spread blows out dangerously wide
    if (state.spreadPct > 0.12) {
      state.paper.lastDecision = `SKIPPED — spread too wide (${state.spreadPct.toFixed(3)}% > 0.12%)`;
      return;
    }

    // --- EFFICIENT Mode (Multi-Strategy 6-Signal Engine + Profit-Lock Ratchet) ---
    if (state.paper.mode === 'EFFICIENT') {
      const eff = refreshEfficiency(closedBar);
      const cdMs = (lastPaperExitWasLoss ? 10 : 5) * 60_000;
      const cdLeft = lastPaperExitTs > 0 ? Math.max(0, (lastPaperExitTs + cdMs - Date.now()) / 1000) : 0;
      if (cdLeft > 0) {
        state.paper.lastDecision = `COOLDOWN (${Math.ceil(cdLeft)}s) — avoiding overtrading after last exit`;
        return;
      }
      const sig = state.strategyRadar?.best;
      if (!sig) {
        const d = state.strategyRadar?.diagnostics;
        state.paper.lastDecision = d
          ? `SCANNING 6 strategies — 1m ${d.tao1mPct >= 0 ? '+' : ''}${d.tao1mPct}% (RVOL ${d.rvol1m}×) · 15m RSI ${d.rsi15mCur} · BB2.5 $${d.bb15mLower} · ${eff.htfTrend}`
          : eff.summary;
        return;
      }
      const rawPrice = state.ask > 0 ? state.ask : closedBar.close;
      const pct = Math.min(Math.max(0.10, state.paper.tradeSizePct / 100), sig.sizePct);
      const targetNotional = Math.max(5, Math.min(state.paper.equityUsdt, state.paper.equityUsdt * pct));
      let entryPrice = rawPrice;
      if (lastAsks.length > 0 && rawPrice > 0) {
        try {
          const sw = sweep('BUY', lastAsks, targetNotional / rawPrice);
          if (sw.vwap) entryPrice = sw.vwap;
        } catch {}
      }
      const qty = Math.floor((targetNotional / entryPrice) * 10_000) / 10_000;
      const actualNotional = qty * entryPrice;
      if (actualNotional < 5 || qty <= 0) {
        state.paper.lastDecision = `EFFICIENT SKIPPED — below Binance $5.00 minNotional`;
        return;
      }
      store.openPaperTrade({
        trigger_type: sig.label,
        signal_ts: Date.now(),
        entry_ts: Date.now(),
        entry_price: entryPrice,
        qty_tao: qty,
        notional_usdt: actualNotional,
        fee_rt_pct: state.paper.feeRtPct,
        hold_target_min: state.paper.holdMinutes,
        notes: `${sig.id} (${sig.winHint}) · ${sig.reason} · lock=${state.paper.lockArmNetPct}%->${state.paper.lockFloorNetPct}%`,
      });
      state.paper.peakGrossPct = 0;
      state.paper.profitLockArmed = false;
      state.paper.lastDecision = `BUY ${qty.toFixed(4)} TAO ($${actualNotional.toFixed(2)}) @ $${entryPrice.toFixed(2)} [${sig.label}] — ${sig.reason}`;
      recomputePaperSummary();
      onUpdate();
      return;
    }

    // --- ACTIVE Mock Trading Mode (cycles live mock trades regularly so balance/P&L updates!) ---
    if (state.paper.mode === 'ACTIVE') {
      const sinceExitMs = Date.now() - lastPaperExitTs;
      if (sinceExitMs < 45_000) {
        state.paper.lastDecision = `ACTIVE cooldown (${Math.ceil((45_000 - sinceExitMs) / 1000)}s) · Balance $${state.paper.equityUsdt.toFixed(2)}`;
        return;
      }
      const buyPct = state.readiness?.buyPct ?? 0;
      const tech = computeLiveTechnicals();
      let activeTrig: string | null = null;
      if (retPct <= -0.15) activeTrig = `ACTIVE_FLUSH_${retPct.toFixed(2)}%`;
      else if (retPct <= -0.05 && ((state.normOfi ?? 0) >= 0 || state.imbalance20 >= 0.05)) activeTrig = `ACTIVE_DIP_OFI`;
      else if (retPct >= 0.08 && state.takerBuyPct1m >= 52) activeTrig = `ACTIVE_MOMO_+${retPct.toFixed(2)}%`;
      else if (buyPct >= 50 || tech.rsi14 <= 45) activeTrig = `ACTIVE_RSI_${tech.rsi14.toFixed(0)}`;
      else if (sinceExitMs >= 120_000 && state.spreadPct <= 0.08) activeTrig = `ACTIVE_SCALP`;

      if (activeTrig) {
        const sizePct = state.paper.tradeSizePct / 100;
        const rawPrice = state.ask > 0 ? state.ask : closedBar.close;
        const targetNotional = Math.max(5, Math.min(state.paper.equityUsdt, state.paper.equityUsdt * sizePct));
        let entryPrice = rawPrice;
        if (lastAsks.length > 0 && rawPrice > 0) {
          try {
            const sw = sweep('BUY', lastAsks, targetNotional / rawPrice);
            if (sw.vwap) entryPrice = sw.vwap;
          } catch {}
        }
        const qty = Math.floor((targetNotional / entryPrice) * 10_000) / 10_000;
        const actualNotional = qty * entryPrice;
        if (actualNotional < 5 || qty <= 0) {
          state.paper.lastDecision = `ACTIVE SKIPPED — balance $${state.paper.equityUsdt.toFixed(2)} below $5.00 min trade`;
          return;
        }
        store.openPaperTrade({
          trigger_type: activeTrig,
          signal_ts: Date.now(),
          entry_ts: Date.now(),
          entry_price: entryPrice,
          qty_tao: qty,
          notional_usdt: actualNotional,
          fee_rt_pct: state.paper.feeRtPct,
          hold_target_min: state.paper.holdMinutes,
          notes: `ACTIVE ${state.paper.tradeSizePct}% of $${state.paper.equityUsdt.toFixed(2)} · rsi=${tech.rsi14.toFixed(0)} · ofi=${state.normOfi?.toFixed(2) ?? 'n/a'}`,
        });
        state.paper.peakGrossPct = 0;
        state.paper.lastDecision = `ACTIVE BUY ${qty.toFixed(4)} TAO ($${actualNotional.toFixed(2)}) @ $${entryPrice.toFixed(2)} [${activeTrig}]`;
        recomputePaperSummary();
        onUpdate();
      } else {
        state.paper.lastDecision = `ACTIVE scanning — waiting for 1m tick/setup (Balance $${state.paper.equityUsdt.toFixed(2)})`;
      }
      return;
    }

    // --- SMART Mode: Dynamic smart position sizing out of the wallet (never all-in!) ---
    let trigger: string | null = null;
    let sizePct = 0;
    const buyPct = state.readiness?.buyPct ?? 0;
    const score = state.readiness?.score ?? 0;

    if (retPct <= -1.2) {
      trigger = `TAO_EXTREME_FLUSH_${retPct.toFixed(2)}%`;
      sizePct = 0.25; // $250 of $1,000 (strongest historical edge: 10/12 months profitable)
    } else if (retPct <= state.paper.flushThresholdPct) {
      trigger = `TAO_FLUSH_${retPct.toFixed(2)}%`;
      sizePct = 0.15; // $150 of $1,000
    } else if (state.btc1mReturnPct <= state.paper.btcFlushThresholdPct) {
      trigger = `BTC_FLUSH_${state.btc1mReturnPct.toFixed(2)}%`;
      sizePct = 0.15; // $150 of $1,000
    } else if (buyPct >= 68 && score >= 60) {
      trigger = `AUTO_BUY_${buyPct}%`;
      sizePct = 0.20; // $200 of $1,000
    } else if (buyPct >= 60 && score >= 55) {
      trigger = `AUTO_BUY_${buyPct}%`;
      sizePct = 0.12; // $120 of $1,000
    } else {
      state.paper.lastDecision = `WAIT in USDT — BUY ${buyPct}% (<60%), TAO 1m ${retPct >= 0 ? '+' : ''}${retPct.toFixed(2)}%`;
    }

    if (trigger && sizePct > 0) {
      // Arm Falling-Knife Stabilization Gate instead of blindly catching the first -1.2% bar!
      const now = Date.now();
      state.paper.armedKnife = {
        active: true,
        trigger,
        sizePct,
        armedAt: now,
        expiresAt: now + 3 * 60_000, // 3-minute confirmation window
        lowPrice: state.bid > 0 ? state.bid : closedBar.close,
      };
      state.paper.lastDecision = `ARMED ${trigger} — waiting for OFI/depth/bounce confirmation (max 3m) before buying $${(state.paper.equityUsdt * sizePct).toFixed(0)}`;
      tryExecuteArmedKnife();
    }
  }

  function resetPaperWallet(newStartUsdt?: number) {
    store.clearPaperTrades();
    if (Number.isFinite(newStartUsdt) && Number(newStartUsdt) >= 10) {
      state.paper.startUsdt = Number(newStartUsdt);
      persistPaperConfig();
    }
    lastPaperExitTs = 0;
    state.paper.armedKnife = null;
    state.paper.peakGrossPct = 0;
    state.paper.lastDecision = state.paper.mode === 'ACTIVE'
      ? `Reset $${state.paper.startUsdt.toFixed(2)} wallet — ACTIVE mode ready to trade`
      : `Reset $${state.paper.startUsdt.toFixed(2)} wallet — SMART mode watching with Falling-Knife Gate`;
    recomputePaperSummary();
    onUpdate();
    return state.paper;
  }

  async function backfillInitial() {
    recomputePaperSummary();
    const jobs: Array<[string, string, number]> = [
      ['TAOUSDT', '1m', 360],
      ['TAOUSDT', '5m', 240],
      ['TAOUSDT', '15m', 200],
      ['TAOUSDT', '1h', 200],
      ['TAOUSDT', '1d', 200],
      ['BTCUSDT', '1m', 120],
    ];
    for (const [sym, tf, lim] of jobs) {
      try {
        const rows = await fetchKlines(sym, tf, lim);
        store.upsertCandles(rows);
        if (sym === 'TAOUSDT' && tf === '1m' && rows.length > 0) {
          const last = rows[rows.length - 1];
          state.last1mCandle = last;
          state.volQuote1m = last.quote_volume;
          state.takerBuyPct1m = last.volume > 0 ? (last.taker_buy_base / last.volume) * 100 : 50;
          if (!state.taoPrice) state.taoPrice = last.close;
          const prev = rows[rows.length - 2];
          if (prev) state.last1mReturnPct = ((prev.close - prev.open) / prev.open) * 100;
        }
      } catch (e) {
        pushErr(`Backfill ${sym} ${tf}: ${(e as Error).message}`);
      }
    }
  }

  async function pollRestFast() {
    try {
      const tickers = await fetchPeerTickers(PEER_SYMBOLS);
      state.peers = tickers;
      const tao = tickers.find(t => t.symbol === 'TAOUSDT');
      const btc = tickers.find(t => t.symbol === 'BTCUSDT');
      if (tao && !state.taoPrice) state.taoPrice = tao.price;
      if (tao && btc && btc.price > 0) state.taoBtcRatio = tao.price / btc.price;
    } catch (e) {
      pushErr(`Peers: ${(e as Error).message}`);
    }
    try {
      const d = await fetchDerivatives('TAOUSDT');
      state.derivatives = d;
      store.insertDeriv(d);
    } catch (e) {
      pushErr(`Derivatives: ${(e as Error).message}`);
    }
    onUpdate();
  }

  async function pollSentiment() {
    try {
      const s = await fetchFearAndGreed();
      state.sentiment = s;
      store.upsertSentiment(s.ts, s.value, s.label);
      onUpdate();
    } catch (e) {
      pushErr(`FNG: ${(e as Error).message}`);
    }
  }

  async function pollNews() {
    try {
      const items = await fetchLiveNews();
      if (items.length > 0) store.upsertNews(items);
      state.newsSummary = store.getNewsSentimentSummary(48);
      refreshReadiness();
      onUpdate();
    } catch (e) {
      pushErr(`News: ${(e as Error).message}`);
    }
  }

  // Always reload .ENV dynamically so updating keys connects automatically without restart!
  async function pollAccount() {
    const fresh = loadConfig();
    state.account = await checkBinanceAccount(fresh.binanceApiKey, fresh.binanceApiSecret, fresh.binanceBaseUrl);
    onUpdate();
  }

  function connectSpotWs() {
    if (stopped) return;
    const streams = [
      'taousdt@kline_1m',
      'btcusdt@kline_1m',
      'taousdt@bookTicker',
      'taousdt@depth20@1000ms',
      'taousdt@aggTrade',
    ].join('/');
    const ws = new WebSocket(`wss://stream.binance.com:9443/stream?streams=${streams}`);
    spotWs = ws;

    ws.addEventListener('open', () => {
      state.spotWsConnected = true;
      onUpdate();
    });

    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as { stream?: string; data?: Record<string, unknown> };
        const stream = msg.stream || '';
        const d = msg.data;
        if (!d) return;
        const now = Date.now();
        state.lastTickTs = now;

        if (stream === 'taousdt@bookTicker') {
          const bid = Number(d.b);
          const ask = Number(d.a);
          const qb = Number(d.B);
          const qa = Number(d.A);
          if (bid > 0 && ask > 0) {
            state.bid = bid;
            state.ask = ask;
            state.spreadAbs = ask - bid;
            state.spreadPct = ((ask - bid) / bid) * 100;
            if (qb > 0 && qa > 0 && ask > bid) {
              recentTops.push({ bid, ask, qb, qa });
              if (recentTops.length > 60) recentTops.shift();
              try { state.normOfi = normOfi(recentTops); } catch {}
            }
            updateUnrealized();
            checkLiveBarriers();
            tryExecuteArmedKnife();
            for (const eng of obIfvgEngines.values()) {
              eng.onTick((bid + ask) / 2, now, bid, ask);
            }
            syncObIfvgSnapshots();
          }
        } else if (stream === 'taousdt@depth20@1000ms') {
          const bids = (d.bids as Array<[string, string]>) || [];
          const asks = (d.asks as Array<[string, string]>) || [];
          lastBids = bids.map(([p, q]) => [Number(p), Number(q)] as const).filter(([p, q]) => p > 0 && q > 0);
          lastAsks = asks.map(([p, q]) => [Number(p), Number(q)] as const).filter(([p, q]) => p > 0 && q > 0);
          const sumQty = (arr: Array<[string, string]>, n: number) =>
            arr.slice(0, n).reduce((s, [, q]) => s + Number(q), 0);
          state.bidQty5 = sumQty(bids, 5);
          state.askQty5 = sumQty(asks, 5);
          state.bidQty20 = sumQty(bids, 20);
          state.askQty20 = sumQty(asks, 20);
          state.imbalance5 = state.bidQty5 + state.askQty5 > 0 ? (state.bidQty5 - state.askQty5) / (state.bidQty5 + state.askQty5) : 0;
          state.imbalance20 = state.bidQty20 + state.askQty20 > 0 ? (state.bidQty20 - state.askQty20) / (state.bidQty20 + state.askQty20) : 0;

          if (lastBids.length > 0) {
            try {
              const d3 = bidDepth(lastBids, 0.1, 3);
              state.top3BidDepthUsd = d3;
              depthHistory.push({ ts: now, usd: d3 });
              const cutoff5m = now - 5 * 60_000;
              depthHistory = depthHistory.filter(x => x.ts >= cutoff5m);
              const sorted = depthHistory.map(x => x.usd).sort((a, b) => a - b);
              const med = sorted[Math.floor(sorted.length / 2)] || d3;
              state.top3DepthRatio = med > 0 ? d3 / med : 1;
            } catch {}
          }
          if (lastAsks.length > 0 && state.ask > 0 && state.bid > 0) {
            try {
              const mid = (state.ask + state.bid) / 2;
              const sw = sweep('BUY', lastAsks, 200 / mid);
              state.sweepSlippageBp = sw.vwap ? ((sw.vwap - mid) / mid) * 1e4 : null;
            } catch {}
          }
          tryExecuteArmedKnife();
        } else if (stream === 'taousdt@aggTrade') {
          const p = Number(d.p);
          const q = Number(d.q);
          const isBuyerMaker = Boolean(d.m);
          state.taoPrice = p;
          if (p > 0 && q > 0) {
            recentPrints.push({ p, q, m: isBuyerMaker });
            if (recentPrints.length > 400) recentPrints.shift();
            try { state.vpin = volumeToxicity(recentPrints, 10, 5); } catch {}
          }
          const bucket = Math.floor(now / 60_000) * 60_000;
          if (bucket !== cvdWindowStart) {
            cvdWindowStart = bucket;
            cvdAccum = 0;
          }
          cvdAccum += isBuyerMaker ? -q : q;
          state.cvd1m = cvdAccum;
          updateUnrealized();
          tryExecuteArmedKnife();
        } else if (stream === 'taousdt@kline_1m') {
          const k = d.k as Record<string, string | number | boolean>;
          const row: CandleRow = {
            symbol: 'TAOUSDT',
            timeframe: '1m',
            open_time: Number(k.t),
            open: Number(k.o),
            high: Number(k.h),
            low: Number(k.l),
            close: Number(k.c),
            volume: Number(k.v),
            quote_volume: Number(k.q),
            trades: Number(k.n),
            taker_buy_base: Number(k.V),
            taker_buy_quote: Number(k.Q),
          };
          state.last1mCandle = row;
          state.taoPrice = row.close;
          state.volQuote1m = row.quote_volume;
          state.takerBuyPct1m = row.volume > 0 ? (row.taker_buy_base / row.volume) * 100 : 50;
          state.last1mReturnPct = row.open > 0 ? ((row.close - row.open) / row.open) * 100 : 0;
          if (Boolean(k.x)) {
            store.upsertCandles([row]);
            evaluatePaperSignals(row);
            feedClosed1mToObIfvg(row);
          }
        } else if (stream === 'btcusdt@kline_1m') {
          const k = d.k as Record<string, string | number | boolean>;
          const o = Number(k.o), c = Number(k.c);
          state.btc1mReturnPct = o > 0 ? ((c - o) / o) * 100 : 0;
          if (Boolean(k.x)) {
            store.upsertCandles([{
              symbol: 'BTCUSDT',
              timeframe: '1m',
              open_time: Number(k.t),
              open: o,
              high: Number(k.h),
              low: Number(k.l),
              close: c,
              volume: Number(k.v),
              quote_volume: Number(k.q),
              trades: Number(k.n),
              taker_buy_base: Number(k.V),
              taker_buy_quote: Number(k.Q),
            }]);
          }
        }
      } catch {
        // ignore malformed frame
      }
    });

    const reconnect = () => {
      state.spotWsConnected = false;
      onUpdate();
      if (!stopped) setTimeout(connectSpotWs, 4000);
    };
    ws.addEventListener('close', reconnect);
    ws.addEventListener('error', () => {
      try { ws.close(); } catch {}
    });
  }

  function connectLiqWs() {
    if (stopped) return;
    const ws = new WebSocket('wss://fstream.binance.com/ws/!forceOrder@arr');
    liqWs = ws;

    ws.addEventListener('open', () => {
      state.liqWsConnected = true;
      onUpdate();
    });

    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as { o?: { s?: string; S?: string; p?: string; q?: string; T?: number } };
        const o = msg.o;
        if (!o || (o.s !== 'TAOUSDT' && o.s !== 'BTCUSDT')) return;
        const price = Number(o.p || 0);
        const qty = Number(o.q || 0);
        const usdValue = price * qty;
        if (o.s === 'TAOUSDT' || usdValue >= 50_000) {
          store.insertLiq({
            ts: Number(o.T || Date.now()),
            symbol: o.s,
            side: o.S === 'SELL' ? 'LONG_LIQ' : 'SHORT_LIQ',
            price,
            qty,
            usd_value: usdValue,
          });
          onUpdate();
        }
      } catch {
        // ignore
      }
    });

    const reconnect = () => {
      state.liqWsConnected = false;
      onUpdate();
      if (!stopped) setTimeout(connectLiqWs, 5000);
    };
    ws.addEventListener('close', reconnect);
    ws.addEventListener('error', () => {
      try { ws.close(); } catch {}
    });
  }

  const bookTimer = setInterval(() => {
    if (state.bid > 0 && state.ask > 0) {
      try {
        store.insertBook({
          ts: Date.now(),
          symbol: 'TAOUSDT',
          bid: state.bid,
          ask: state.ask,
          spread_abs: state.spreadAbs,
          spread_pct: state.spreadPct,
          bid_qty_5: state.bidQty5,
          ask_qty_5: state.askQty5,
          bid_qty_20: state.bidQty20,
          ask_qty_20: state.askQty20,
          imbalance_5: state.imbalance5,
          imbalance_20: state.imbalance20,
          cvd_1m: state.cvd1m,
        });
      } catch (e) {
        pushErr(`Book DB: ${(e as Error).message}`);
      }
    }
    checkLiveBarriers();
    settleDuePredictions();
    refreshReadiness();
    syncObIfvgSnapshots();
    onUpdate();
  }, 15_000);

  const fastTimer = setInterval(pollRestFast, 30_000);
  const fngTimer = setInterval(pollSentiment, 30 * 60_000);
  const newsTimer = setInterval(pollNews, 5 * 60_000);
  const accTimer = setInterval(pollAccount, 60_000);
  const settleTimer = setInterval(() => { settleDuePredictions(); refreshReadiness(); }, 1000);
  const pushTimer = setInterval(onUpdate, 2000);

  (async () => {
    await Promise.allSettled([backfillInitial(), pollRestFast(), pollSentiment(), pollNews(), pollAccount()]);
    warmupObIfvgEngines();
    refreshReadiness();
    connectSpotWs();
    connectLiqWs();
    onUpdate();
  })();

  return {
    state,
    recheckAccount: pollAccount,
    refreshNews: pollNews,
    manualPaperBuy,
    manualPaperClose,
    updatePaperConfig,
    resetPaperWallet,
    recordPrediction,
    updateMockBotConfig,
    controlObIfvgBot,
    getObIfvgBarInfo() { return { cur5mBar, cur15mBar }; },
    stop() {
      stopped = true;
      clearInterval(bookTimer);
      clearInterval(fastTimer);
      clearInterval(fngTimer);
      clearInterval(newsTimer);
      clearInterval(accTimer);
      clearInterval(settleTimer);
      clearInterval(pushTimer);
      try { spotWs?.close(); } catch {}
      try { liqWs?.close(); } catch {}
    },
  };
}
