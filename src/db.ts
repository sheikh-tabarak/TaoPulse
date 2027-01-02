import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface CandleRow {
  symbol: string;
  timeframe: string;
  open_time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  quote_volume: number;
  trades: number;
  taker_buy_base: number;
  taker_buy_quote: number;
}

export interface EventRow {
  id?: number;
  date_utc: string;
  category: string;
  event_title: string;
  summary: string;
  estimated_direction: string;
  reported_price_move: string;
  source_url: string;
  confidence: string;
}

export interface BurnRow {
  date_utc: string;
  window_label: string;
  blocks: number;
  gross_tao: number;
  burned_tao: number;
  net_tao: number;
  source_url: string;
}

export interface PaperTradeRow {
  id: number;
  status: string;
  trigger_type: string;
  signal_ts: number;
  entry_ts: number;
  entry_price: number;
  qty_tao: number;
  notional_usdt: number;
  exit_ts: number | null;
  exit_price: number | null;
  exit_reason: string | null;
  fee_rt_pct: number;
  gross_pct: number | null;
  net_pct: number | null;
  net_usdt: number | null;
  hold_target_min: number;
  notes: string;
}

function parseCsvLine(line: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur);
  return cols;
}

export function createDatabase(dbPath = path.resolve('data/tao.db')) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA busy_timeout = 15000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS candles (
      symbol TEXT NOT NULL,
      timeframe TEXT NOT NULL,
      open_time INTEGER NOT NULL,
      open REAL NOT NULL,
      high REAL NOT NULL,
      low REAL NOT NULL,
      close REAL NOT NULL,
      volume REAL NOT NULL,
      quote_volume REAL NOT NULL,
      trades INTEGER NOT NULL,
      taker_buy_base REAL NOT NULL,
      taker_buy_quote REAL NOT NULL,
      PRIMARY KEY (symbol, timeframe, open_time)
    );

    CREATE TABLE IF NOT EXISTS book_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      symbol TEXT NOT NULL,
      bid REAL NOT NULL,
      ask REAL NOT NULL,
      spread_abs REAL NOT NULL,
      spread_pct REAL NOT NULL,
      bid_qty_5 REAL NOT NULL,
      ask_qty_5 REAL NOT NULL,
      bid_qty_20 REAL NOT NULL,
      ask_qty_20 REAL NOT NULL,
      imbalance_5 REAL NOT NULL,
      imbalance_20 REAL NOT NULL,
      cvd_1m REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_book_ts ON book_snapshots(ts);

    CREATE TABLE IF NOT EXISTS derivatives_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      symbol TEXT NOT NULL,
      mark_price REAL NOT NULL,
      index_price REAL NOT NULL,
      basis_pct REAL NOT NULL,
      funding_rate REAL NOT NULL,
      open_interest REAL NOT NULL,
      open_interest_usdt REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_deriv_ts ON derivatives_snapshots(ts);

    CREATE TABLE IF NOT EXISTS liquidations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      symbol TEXT NOT NULL,
      side TEXT NOT NULL,
      price REAL NOT NULL,
      qty REAL NOT NULL,
      usd_value REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_liq_ts ON liquidations(ts);

    CREATE TABLE IF NOT EXISTS sentiment_snapshots (
      ts INTEGER PRIMARY KEY,
      fng_value INTEGER NOT NULL,
      fng_label TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS market_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date_utc TEXT NOT NULL,
      category TEXT NOT NULL,
      event_title TEXT NOT NULL,
      summary TEXT NOT NULL,
      estimated_direction TEXT NOT NULL,
      reported_price_move TEXT NOT NULL,
      source_url TEXT NOT NULL,
      confidence TEXT NOT NULL,
      UNIQUE(date_utc, event_title)
    );

    CREATE TABLE IF NOT EXISTS burn_history (
      date_utc TEXT PRIMARY KEY,
      window_label TEXT NOT NULL,
      blocks INTEGER NOT NULL,
      gross_tao REAL NOT NULL,
      burned_tao REAL NOT NULL,
      net_tao REAL NOT NULL,
      source_url TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS paper_trades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      status TEXT NOT NULL,
      trigger_type TEXT NOT NULL,
      signal_ts INTEGER NOT NULL,
      entry_ts INTEGER NOT NULL,
      entry_price REAL NOT NULL,
      qty_tao REAL NOT NULL,
      notional_usdt REAL NOT NULL,
      exit_ts INTEGER,
      exit_price REAL,
      exit_reason TEXT,
      fee_rt_pct REAL NOT NULL,
      gross_pct REAL,
      net_pct REAL,
      net_usdt REAL,
      hold_target_min INTEGER NOT NULL,
      notes TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS predictions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mode TEXT NOT NULL,
      created_ts INTEGER NOT NULL,
      resolve_due_ts INTEGER NOT NULL,
      horizon_min INTEGER NOT NULL,
      symbol TEXT NOT NULL,
      predicted_dir TEXT NOT NULL,
      readiness_score INTEGER NOT NULL,
      confidence_pct INTEGER NOT NULL,
      fee_rt_pct REAL NOT NULL,
      entry_price REAL NOT NULL,
      spread_pct REAL NOT NULL,
      imb20 REAL NOT NULL,
      taker_buy_pct REAL NOT NULL,
      tao_1m_pct REAL NOT NULL,
      btc_1m_pct REAL NOT NULL,
      vol_range_20m_pct REAL NOT NULL,
      funding_rate REAL NOT NULL,
      session_utc INTEGER NOT NULL,
      hist_bucket TEXT NOT NULL,
      summary TEXT NOT NULL,
      status TEXT NOT NULL,
      resolved_ts INTEGER,
      exit_price REAL,
      raw_move_pct REAL,
      gross_pnl_pct REAL,
      net_pnl_pct REAL,
      dir_result TEXT,
      net_result TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_pred_status ON predictions(status, resolve_due_ts);

    CREATE TABLE IF NOT EXISTS news_articles (
      url TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      title TEXT NOT NULL,
      published_ts INTEGER NOT NULL,
      relevance TEXT NOT NULL,
      sentiment_score INTEGER NOT NULL,
      sentiment_label TEXT NOT NULL,
      matched_keywords TEXT NOT NULL,
      fetched_ts INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_news_pub ON news_articles(published_ts DESC);

    CREATE TABLE IF NOT EXISTS ob_ifvg_trades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trade_uid TEXT UNIQUE,
      bot_id TEXT NOT NULL,
      timeframe TEXT NOT NULL,
      version TEXT NOT NULL,
      status TEXT NOT NULL,
      entry_ts INTEGER NOT NULL,
      entry_price REAL NOT NULL,
      initial_qty_tao REAL NOT NULL,
      remaining_qty_tao REAL NOT NULL,
      initial_notional_usdt REAL NOT NULL,
      initial_stop_price REAL NOT NULL,
      stop_price REAL NOT NULL,
      risk_per_tao REAL NOT NULL,
      risk_pct REAL NOT NULL,
      tp1_price REAL NOT NULL,
      tp2_price REAL NOT NULL,
      tp3_price REAL NOT NULL,
      tp1_hit INTEGER NOT NULL DEFAULT 0,
      tp2_hit INTEGER NOT NULL DEFAULT 0,
      tp3_hit INTEGER NOT NULL DEFAULT 0,
      risk_free_armed INTEGER NOT NULL DEFAULT 0,
      exit_ts INTEGER,
      avg_exit_price REAL,
      exit_reason TEXT,
      gross_usdt REAL NOT NULL DEFAULT 0,
      fees_usdt REAL NOT NULL DEFAULT 0,
      net_usdt REAL NOT NULL DEFAULT 0,
      net_pct REAL NOT NULL DEFAULT 0,
      r_multiple REAL NOT NULL DEFAULT 0,
      ob_low REAL NOT NULL,
      ob_high REAL NOT NULL,
      ifvg_low REAL NOT NULL,
      ifvg_high REAL NOT NULL,
      fills_json TEXT NOT NULL,
      notes TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ob_ifvg_bot ON ob_ifvg_trades(bot_id, entry_ts DESC);

    CREATE TABLE IF NOT EXISTS kv_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_ts INTEGER NOT NULL
    );
  `);

  const upsertCandleStmt = db.prepare(`
    INSERT INTO candles (symbol, timeframe, open_time, open, high, low, close, volume, quote_volume, trades, taker_buy_base, taker_buy_quote)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(symbol, timeframe, open_time) DO UPDATE SET
      high=excluded.high, low=excluded.low, close=excluded.close,
      volume=excluded.volume, quote_volume=excluded.quote_volume,
      trades=excluded.trades, taker_buy_base=excluded.taker_buy_base,
      taker_buy_quote=excluded.taker_buy_quote
  `);

  const insertBookStmt = db.prepare(`
    INSERT INTO book_snapshots (ts, symbol, bid, ask, spread_abs, spread_pct, bid_qty_5, ask_qty_5, bid_qty_20, ask_qty_20, imbalance_5, imbalance_20, cvd_1m)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertDerivStmt = db.prepare(`
    INSERT INTO derivatives_snapshots (ts, symbol, mark_price, index_price, basis_pct, funding_rate, open_interest, open_interest_usdt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertLiqStmt = db.prepare(`
    INSERT INTO liquidations (ts, symbol, side, price, qty, usd_value)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const upsertSentimentStmt = db.prepare(`
    INSERT INTO sentiment_snapshots (ts, fng_value, fng_label)
    VALUES (?, ?, ?)
    ON CONFLICT(ts) DO UPDATE SET fng_value=excluded.fng_value, fng_label=excluded.fng_label
  `);

  const upsertEventStmt = db.prepare(`
    INSERT OR IGNORE INTO market_events (date_utc, category, event_title, summary, estimated_direction, reported_price_move, source_url, confidence)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const upsertBurnStmt = db.prepare(`
    INSERT INTO burn_history (date_utc, window_label, blocks, gross_tao, burned_tao, net_tao, source_url)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(date_utc) DO UPDATE SET
      window_label=excluded.window_label, blocks=excluded.blocks,
      gross_tao=excluded.gross_tao, burned_tao=excluded.burned_tao,
      net_tao=excluded.net_tao, source_url=excluded.source_url
  `);

  // Seed verified events & burn history from external audit CSVs if tables are empty
  seedResearchCsvs(db, upsertEventStmt, upsertBurnStmt);

  return {
    db,
    dbPath,
    upsertCandles(rows: CandleRow[]) {
      db.exec('BEGIN');
      try {
        for (const r of rows) {
          upsertCandleStmt.run(
            r.symbol, r.timeframe, r.open_time, r.open, r.high, r.low, r.close,
            r.volume, r.quote_volume, r.trades, r.taker_buy_base, r.taker_buy_quote
          );
        }
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    insertBook(row: {
      ts: number; symbol: string; bid: number; ask: number; spread_abs: number; spread_pct: number;
      bid_qty_5: number; ask_qty_5: number; bid_qty_20: number; ask_qty_20: number;
      imbalance_5: number; imbalance_20: number; cvd_1m: number;
    }) {
      insertBookStmt.run(
        row.ts, row.symbol, row.bid, row.ask, row.spread_abs, row.spread_pct,
        row.bid_qty_5, row.ask_qty_5, row.bid_qty_20, row.ask_qty_20,
        row.imbalance_5, row.imbalance_20, row.cvd_1m
      );
    },
    insertDeriv(row: {
      ts: number; symbol: string; mark_price: number; index_price: number;
      basis_pct: number; funding_rate: number; open_interest: number; open_interest_usdt: number;
    }) {
      insertDerivStmt.run(
        row.ts, row.symbol, row.mark_price, row.index_price,
        row.basis_pct, row.funding_rate, row.open_interest, row.open_interest_usdt
      );
    },
    insertLiq(row: { ts: number; symbol: string; side: string; price: number; qty: number; usd_value: number }) {
      insertLiqStmt.run(row.ts, row.symbol, row.side, row.price, row.qty, row.usd_value);
    },
    upsertSentiment(ts: number, value: number, label: string) {
      upsertSentimentStmt.run(ts, value, label);
    },
    addEvent(e: EventRow) {
      upsertEventStmt.run(
        e.date_utc, e.category, e.event_title, e.summary,
        e.estimated_direction, e.reported_price_move, e.source_url, e.confidence
      );
    },
    getCandles(symbol: string, timeframe: string, limit = 180): CandleRow[] {
      const rows = db.prepare(`
        SELECT symbol, timeframe, open_time, open, high, low, close, volume, quote_volume, trades, taker_buy_base, taker_buy_quote
        FROM candles WHERE symbol = ? AND timeframe = ?
        ORDER BY open_time DESC LIMIT ?
      `).all(symbol, timeframe, limit) as unknown as CandleRow[];
      return rows.reverse();
    },
    getEvents(limit = 120): EventRow[] {
      return db.prepare(`
        SELECT id, date_utc, category, event_title, summary, estimated_direction, reported_price_move, source_url, confidence
        FROM market_events ORDER BY date_utc DESC, id DESC LIMIT ?
      `).all(limit) as unknown as EventRow[];
    },
    getBurns(limit = 30): BurnRow[] {
      return db.prepare(`
        SELECT date_utc, window_label, blocks, gross_tao, burned_tao, net_tao, source_url
        FROM burn_history ORDER BY date_utc DESC LIMIT ?
      `).all(limit) as unknown as BurnRow[];
    },
    getLiquidations(limit = 30) {
      return db.prepare(`
        SELECT id, ts, symbol, side, price, qty, usd_value
        FROM liquidations ORDER BY ts DESC LIMIT ?
      `).all(limit);
    },
    getPaperTrades(limit = 50): PaperTradeRow[] {
      return db.prepare(`
        SELECT * FROM paper_trades ORDER BY entry_ts DESC LIMIT ?
      `).all(limit) as unknown as PaperTradeRow[];
    },
    openPaperTrade(t: {
      trigger_type: string; signal_ts: number; entry_ts: number; entry_price: number;
      qty_tao: number; notional_usdt: number; fee_rt_pct: number; hold_target_min: number; notes: string;
    }) {
      const stmt = db.prepare(`
        INSERT INTO paper_trades (status, trigger_type, signal_ts, entry_ts, entry_price, qty_tao, notional_usdt, fee_rt_pct, hold_target_min, notes)
        VALUES ('OPEN', ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      return stmt.run(
        t.trigger_type, t.signal_ts, t.entry_ts, t.entry_price,
        t.qty_tao, t.notional_usdt, t.fee_rt_pct, t.hold_target_min, t.notes
      );
    },
    closePaperTrade(id: number, exit_ts: number, exit_price: number, exit_reason: string, fee_rt_pct: number) {
      const row = db.prepare('SELECT * FROM paper_trades WHERE id = ?').get(id) as unknown as PaperTradeRow | undefined;
      if (!row || row.status !== 'OPEN') return null;
      const grossPct = ((exit_price - row.entry_price) / row.entry_price) * 100;
      const netPct = grossPct - fee_rt_pct * 100;
      const netUsdt = row.notional_usdt * (netPct / 100);
      db.prepare(`
        UPDATE paper_trades
        SET status = 'CLOSED', exit_ts = ?, exit_price = ?, exit_reason = ?, gross_pct = ?, net_pct = ?, net_usdt = ?
        WHERE id = ?
      `).run(exit_ts, exit_price, exit_reason, grossPct, netPct, netUsdt, id);
      return { grossPct, netPct, netUsdt };
    },
    getCounts() {
      const c = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
      return {
        candles_1m: c("SELECT COUNT(*) AS n FROM candles WHERE symbol='TAOUSDT' AND timeframe='1m'"),
        candles_all: c('SELECT COUNT(*) AS n FROM candles'),
        book_snapshots: c('SELECT COUNT(*) AS n FROM book_snapshots'),
        derivatives_snapshots: c('SELECT COUNT(*) AS n FROM derivatives_snapshots'),
        liquidations: c('SELECT COUNT(*) AS n FROM liquidations'),
        sentiment_snapshots: c('SELECT COUNT(*) AS n FROM sentiment_snapshots'),
        market_events: c('SELECT COUNT(*) AS n FROM market_events'),
        burn_history: c('SELECT COUNT(*) AS n FROM burn_history'),
        paper_trades: c('SELECT COUNT(*) AS n FROM paper_trades'),
        ob_ifvg_trades: c('SELECT COUNT(*) AS n FROM ob_ifvg_trades'),
        predictions: c('SELECT COUNT(*) AS n FROM predictions'),
        news_articles: c('SELECT COUNT(*) AS n FROM news_articles'),
      };
    },
    upsertNews(items: Array<{
      url: string; source: string; title: string; published_ts: number;
      relevance: string; sentiment_score: number; sentiment_label: string; matched_keywords: string;
    }>) {
      const stmt = db.prepare(`
        INSERT INTO news_articles (url, source, title, published_ts, relevance, sentiment_score, sentiment_label, matched_keywords, fetched_ts)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(url) DO UPDATE SET
          sentiment_score=excluded.sentiment_score,
          sentiment_label=excluded.sentiment_label,
          matched_keywords=excluded.matched_keywords
      `);
      const now = Date.now();
      db.exec('BEGIN');
      try {
        for (const it of items) {
          stmt.run(it.url, it.source, it.title, it.published_ts, it.relevance, it.sentiment_score, it.sentiment_label, it.matched_keywords, now);
        }
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    getNews(limit = 40, onlyTao = false) {
      const sql = onlyTao
        ? "SELECT * FROM news_articles WHERE relevance='TAO' ORDER BY published_ts DESC LIMIT ?"
        : 'SELECT * FROM news_articles ORDER BY published_ts DESC LIMIT ?';
      return db.prepare(sql).all(limit) as Array<Record<string, unknown>>;
    },
    getNewsSentimentSummary(hoursBack = 48) {
      const cutoff = Date.now() - hoursBack * 3600_000;
      const breakingCutoff = Date.now() - 4 * 3600_000; // Breaking exploit/halt window = 4h (not 48h recap lockout!)
      const rows = db.prepare(
        "SELECT sentiment_score, relevance, title, published_ts FROM news_articles WHERE published_ts >= ? ORDER BY published_ts DESC LIMIT 50"
      ).all(cutoff) as Array<{ sentiment_score: number; relevance: string; title: string; published_ts: number }>;
      if (!rows.length) return { count: 0, taoCount: 0, avgScore: 0, bull: 0, bear: 0, shockRisk: false, breakingShock: false, latestTaoTitle: '' };
      let sum = 0, wSum = 0, bull = 0, bear = 0, taoCount = 0, shockRisk = false, breakingShock = false, latestTaoTitle = '';
      for (const r of rows) {
        const w = r.relevance === 'TAO' ? 2.5 : (r.relevance === 'AI' ? 1.2 : 0.8);
        sum += r.sentiment_score * w;
        wSum += w;
        if (r.sentiment_score > 0) bull++;
        if (r.sentiment_score < 0) bear++;
        if (r.relevance === 'TAO') {
          taoCount++;
          if (!latestTaoTitle) latestTaoTitle = r.title;
          if (r.sentiment_score <= -2) {
            shockRisk = true;
            if (r.published_ts >= breakingCutoff) breakingShock = true;
          }
        }
      }
      return {
        count: rows.length,
        taoCount,
        avgScore: wSum > 0 ? +(sum / wSum).toFixed(2) : 0,
        bull,
        bear,
        shockRisk,
        breakingShock,
        latestTaoTitle,
      };
    },
    insertPrediction(p: {
      mode: string; created_ts: number; resolve_due_ts: number; horizon_min: number;
      symbol: string; predicted_dir: string; readiness_score: number; confidence_pct: number;
      fee_rt_pct: number; entry_price: number; spread_pct: number; imb20: number;
      taker_buy_pct: number; tao_1m_pct: number; btc_1m_pct: number; vol_range_20m_pct: number;
      funding_rate: number; session_utc: number; hist_bucket: string; summary: string;
    }) {
      return db.prepare(`
        INSERT INTO predictions (
          mode, created_ts, resolve_due_ts, horizon_min, symbol, predicted_dir,
          readiness_score, confidence_pct, fee_rt_pct, entry_price, spread_pct,
          imb20, taker_buy_pct, tao_1m_pct, btc_1m_pct, vol_range_20m_pct,
          funding_rate, session_utc, hist_bucket, summary, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')
      `).run(
        p.mode, p.created_ts, p.resolve_due_ts, p.horizon_min, p.symbol, p.predicted_dir,
        p.readiness_score, p.confidence_pct, p.fee_rt_pct, p.entry_price, p.spread_pct,
        p.imb20, p.taker_buy_pct, p.tao_1m_pct, p.btc_1m_pct, p.vol_range_20m_pct,
        p.funding_rate, p.session_utc, p.hist_bucket, p.summary
      );
    },
    getPendingPredictions() {
      return db.prepare("SELECT * FROM predictions WHERE status='PENDING' ORDER BY resolve_due_ts ASC").all() as Array<Record<string, unknown>>;
    },
    settlePrediction(id: number, resolved_ts: number, exit_price: number) {
      const row = db.prepare('SELECT * FROM predictions WHERE id = ?').get(id) as Record<string, unknown> | undefined;
      if (!row || row.status !== 'PENDING') return null;
      const entry = Number(row.entry_price);
      const dir = String(row.predicted_dir);
      const feeRt = Number(row.fee_rt_pct);
      const spread = Number(row.spread_pct);
      const rawMovePct = entry > 0 ? ((exit_price - entry) / entry) * 100 : 0;

      let grossPnlPct = 0;
      let netPnlPct = 0;
      let dirResult = 'FLAT';
      let netResult = 'SKIPPED';

      if (dir === 'BUY' || dir === 'UP') {
        grossPnlPct = rawMovePct;
        netPnlPct = grossPnlPct - feeRt;
        dirResult = rawMovePct > 0 ? 'WIN' : 'LOSS';
        netResult = netPnlPct > 0 ? 'WIN' : 'LOSS';
      } else if (dir === 'DOWN') {
        grossPnlPct = -rawMovePct;
        netPnlPct = grossPnlPct - feeRt;
        dirResult = rawMovePct < 0 ? 'WIN' : 'LOSS';
        netResult = netPnlPct > 0 ? 'WIN' : 'LOSS';
      } else {
        // SKIP grading: if absolute move didn't clear fee+spread, skipping SAVED money!
        const hurdle = feeRt + Math.max(0, spread);
        dirResult = Math.abs(rawMovePct) < hurdle ? 'SKIP_OK' : 'MISSED';
        netResult = dirResult === 'SKIP_OK' ? 'SAVED_FEE' : 'MISSED';
      }

      db.prepare(`
        UPDATE predictions
        SET status='SETTLED', resolved_ts=?, exit_price=?, raw_move_pct=?, gross_pnl_pct=?, net_pnl_pct=?, dir_result=?, net_result=?
        WHERE id=?
      `).run(resolved_ts, exit_price, rawMovePct, grossPnlPct, netPnlPct, dirResult, netResult, id);
      return { id, dir, rawMovePct, netPnlPct, dirResult, netResult };
    },
    getPredictions(limit = 60) {
      return db.prepare('SELECT * FROM predictions ORDER BY created_ts DESC LIMIT ?').all(limit);
    },
    getPredictionStats() {
      const rows = db.prepare('SELECT * FROM predictions ORDER BY created_ts ASC').all() as Array<Record<string, unknown>>;
      let pending = 0, settled = 0;
      let dirCalls = 0, dirWins = 0, netWins = 0, netLosses = 0;
      let skipTotal = 0, skipSaved = 0, skipMissed = 0;
      let sumGross = 0, sumNet = 0, compEq = 1;
      for (const r of rows) {
        if (r.status === 'PENDING') { pending++; continue; }
        settled++;
        const dir = String(r.predicted_dir);
        if (dir === 'SKIP') {
          skipTotal++;
          if (r.dir_result === 'SKIP_OK') skipSaved++;
          else skipMissed++;
        } else {
          dirCalls++;
          if (r.dir_result === 'WIN') dirWins++;
          if (r.net_result === 'WIN') netWins++;
          else netLosses++;
          const g = Number(r.gross_pnl_pct || 0);
          const n = Number(r.net_pnl_pct || 0);
          sumGross += g;
          sumNet += n;
          compEq *= (1 + n / 100);
        }
      }
      return {
        total: rows.length,
        pending,
        settled,
        dirCalls,
        dirWins,
        dirWinPct: dirCalls > 0 ? +((dirWins / dirCalls) * 100).toFixed(1) : 0,
        netWins,
        netLosses,
        netWinPct: dirCalls > 0 ? +((netWins / dirCalls) * 100).toFixed(1) : 0,
        skipTotal,
        skipSaved,
        skipMissed,
        skipSavePct: skipTotal > 0 ? +((skipSaved / skipTotal) * 100).toFixed(1) : 0,
        avgGrossPct: dirCalls > 0 ? +(sumGross / dirCalls).toFixed(4) : 0,
        avgNetPct: dirCalls > 0 ? +(sumNet / dirCalls).toFixed(4) : 0,
        totalNetPct: +((compEq - 1) * 100).toFixed(2),
      };
    },
    clearPredictions() {
      db.exec('DELETE FROM predictions;');
    },
    clearPaperTrades() {
      db.exec('DELETE FROM paper_trades;');
    },
    getKv<T = unknown>(key: string): T | null {
      const row = db.prepare('SELECT value FROM kv_state WHERE key = ?').get(key) as { value: string } | undefined;
      if (!row) return null;
      try { return JSON.parse(row.value) as T; } catch { return null; }
    },
    setKv(key: string, value: unknown) {
      db.prepare(`
        INSERT INTO kv_state (key, value, updated_ts)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_ts=excluded.updated_ts
      `).run(key, JSON.stringify(value), Date.now());
    },
    insertObIfvgOpen(p: {
      trade_uid: string; bot_id: string; timeframe: string; version: string;
      entry_ts: number; entry_price: number; initial_qty_tao: number; remaining_qty_tao: number;
      initial_notional_usdt: number; initial_stop_price: number; stop_price: number;
      risk_per_tao: number; risk_pct: number; tp1_price: number; tp2_price: number; tp3_price: number;
      fees_usdt: number; ob_low: number; ob_high: number; ifvg_low: number; ifvg_high: number;
      fills_json: string; notes: string;
    }): number {
      const r = db.prepare(`
        INSERT INTO ob_ifvg_trades (
          trade_uid, bot_id, timeframe, version, status,
          entry_ts, entry_price, initial_qty_tao, remaining_qty_tao, initial_notional_usdt,
          initial_stop_price, stop_price, risk_per_tao, risk_pct,
          tp1_price, tp2_price, tp3_price, fees_usdt, net_usdt,
          ob_low, ob_high, ifvg_low, ifvg_high, fills_json, notes
        ) VALUES (?, ?, ?, ?, 'OPEN', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        p.trade_uid, p.bot_id, p.timeframe, p.version,
        p.entry_ts, p.entry_price, p.initial_qty_tao, p.remaining_qty_tao, p.initial_notional_usdt,
        p.initial_stop_price, p.stop_price, p.risk_per_tao, p.risk_pct,
        p.tp1_price, p.tp2_price, p.tp3_price, p.fees_usdt, -p.fees_usdt,
        p.ob_low, p.ob_high, p.ifvg_low, p.ifvg_high, p.fills_json, p.notes,
      );
      return Number(r.lastInsertRowid);
    },
    updateObIfvgOpen(id: number, p: {
      remaining_qty_tao: number; stop_price: number;
      tp1_hit: boolean; tp2_hit: boolean; tp3_hit: boolean; risk_free_armed: boolean;
      gross_usdt: number; fees_usdt: number; net_usdt: number; fills_json: string;
    }) {
      db.prepare(`
        UPDATE ob_ifvg_trades
        SET remaining_qty_tao=?, stop_price=?, tp1_hit=?, tp2_hit=?, tp3_hit=?, risk_free_armed=?,
            gross_usdt=?, fees_usdt=?, net_usdt=?, fills_json=?
        WHERE id=?
      `).run(
        p.remaining_qty_tao, p.stop_price,
        p.tp1_hit ? 1 : 0, p.tp2_hit ? 1 : 0, p.tp3_hit ? 1 : 0, p.risk_free_armed ? 1 : 0,
        p.gross_usdt, p.fees_usdt, p.net_usdt, p.fills_json, id,
      );
    },
    closeObIfvgTrade(tradeUid: string, p: {
      remaining_qty_tao: number; stop_price: number;
      tp1_hit: boolean; tp2_hit: boolean; tp3_hit: boolean; risk_free_armed: boolean;
      exit_ts: number; avg_exit_price: number; exit_reason: string;
      gross_usdt: number; fees_usdt: number; net_usdt: number; net_pct: number; r_multiple: number;
      fills_json: string;
    }) {
      db.prepare(`
        UPDATE ob_ifvg_trades
        SET status='CLOSED', remaining_qty_tao=0, stop_price=?, tp1_hit=?, tp2_hit=?, tp3_hit=?, risk_free_armed=?,
            exit_ts=?, avg_exit_price=?, exit_reason=?, gross_usdt=?, fees_usdt=?, net_usdt=?, net_pct=?, r_multiple=?, fills_json=?
        WHERE trade_uid=?
      `).run(
        p.stop_price,
        p.tp1_hit ? 1 : 0, p.tp2_hit ? 1 : 0, p.tp3_hit ? 1 : 0, p.risk_free_armed ? 1 : 0,
        p.exit_ts, p.avg_exit_price, p.exit_reason,
        p.gross_usdt, p.fees_usdt, p.net_usdt, p.net_pct, p.r_multiple, p.fills_json, tradeUid,
      );
    },
    getObIfvgTrades(limit = 60, botId?: string) {
      if (botId) {
        return db.prepare('SELECT * FROM ob_ifvg_trades WHERE bot_id=? ORDER BY entry_ts DESC LIMIT ?').all(botId, limit) as Array<Record<string, unknown>>;
      }
      return db.prepare('SELECT * FROM ob_ifvg_trades ORDER BY entry_ts DESC LIMIT ?').all(limit) as Array<Record<string, unknown>>;
    },
    clearObIfvgTrades(botId?: string) {
      if (botId) db.prepare('DELETE FROM ob_ifvg_trades WHERE bot_id=?').run(botId);
      else db.exec('DELETE FROM ob_ifvg_trades;');
    },
  };
}

function seedResearchCsvs(
  db: DatabaseSync,
  upsertEventStmt: ReturnType<DatabaseSync['prepare']>,
  upsertBurnStmt: ReturnType<DatabaseSync['prepare']>,
) {
  const eventsCount = (db.prepare('SELECT COUNT(*) AS n FROM market_events').get() as { n: number }).n;
  const eventsCsv = path.resolve('research/external/chatgpt-audit/TAO_events.csv');
  if (eventsCount === 0 && fs.existsSync(eventsCsv)) {
    const lines = fs.readFileSync(eventsCsv, 'utf8').split(/\r?\n/).filter(Boolean);
    if (lines.length > 1) {
      const header = parseCsvLine(lines[0]).map(h => h.trim());
      const idx = (name: string) => header.indexOf(name);
      db.exec('BEGIN');
      try {
        for (let i = 1; i < lines.length; i++) {
          const cols = parseCsvLine(lines[i]);
          const dateUtc = cols[idx('date_utc')] || '';
          const title = cols[idx('event_title')] || '';
          if (!dateUtc || !title) continue;
          upsertEventStmt.run(
            dateUtc,
            cols[idx('category')] || 'OTHER',
            title,
            cols[idx('summary')] || '',
            cols[idx('estimated_direction')] || 'MIXED',
            cols[idx('reported_price_move')] || 'UNVERIFIED',
            (cols[idx('source_url')] || '').split(' ')[0] || '',
            cols[idx('confidence')] || 'MEDIUM',
          );
        }
        db.exec('COMMIT');
      } catch {
        db.exec('ROLLBACK');
      }
    }
  }

  const burnCount = (db.prepare('SELECT COUNT(*) AS n FROM burn_history').get() as { n: number }).n;
  const burnCsv = path.resolve('research/external/chatgpt-audit/TAO_research_data/burn_history.csv');
  if (burnCount === 0 && fs.existsSync(burnCsv)) {
    const lines = fs.readFileSync(burnCsv, 'utf8').split(/\r?\n/).filter(Boolean);
    if (lines.length > 1) {
      const header = parseCsvLine(lines[0]).map(h => h.trim());
      const idx = (name: string) => header.indexOf(name);
      db.exec('BEGIN');
      try {
        for (let i = 1; i < lines.length; i++) {
          const cols = parseCsvLine(lines[i]);
          const dateUtc = cols[idx('date_utc')] || '';
          if (!dateUtc) continue;
          upsertBurnStmt.run(
            dateUtc,
            cols[idx('window')] || 'UTC day',
            Number(cols[idx('blocks')] || 0),
            Number(cols[idx('gross_tao')] || 0),
            Number(cols[idx('burned_tao')] || 0),
            Number(cols[idx('net_tao')] || 0),
            cols[idx('source_url')] || '',
          );
        }
        db.exec('COMMIT');
      } catch {
        db.exec('ROLLBACK');
      }
    }
  }
}
