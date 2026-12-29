import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { loadConfig } from './env.ts';
import { createDatabase } from './db.ts';
import { startCollector } from './collector.ts';
import { runObIfvgBacktest } from './ob_ifvg_backtest.ts';

const config = loadConfig();
const store = createDatabase();

const sseClients = new Set<http.ServerResponse>();
let lastPush = 0;

function broadcastState() {
  const now = Date.now();
  if (now - lastPush < 800 || sseClients.size === 0) return;
  lastPush = now;
  const payload = JSON.stringify({
    live: collector.state,
    counts: store.getCounts(),
    ts: now,
  });
  for (const res of sseClients) {
    try {
      res.write(`data: ${payload}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

const collector = startCollector(config, store, broadcastState);

function sendJson(res: http.ServerResponse, code: number, data: unknown) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = '';
    req.on('data', chunk => { buf += chunk; if (buf.length > 1_000_000) reject(new Error('Body too large')); });
    req.on('end', () => resolve(buf));
    req.on('error', reject);
  });
}

function toCsv(rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return '';
  const keys = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [keys.join(','), ...rows.map(r => keys.map(k => esc(r[k])).join(','))].join('\n');
}

const indexPath = path.resolve('public/index.html');
const portfolioPath = path.resolve('public/portfolio.html');
const btPath = path.resolve('data/ob_ifvg_backtest.json');

function readObIfvgBacktest() {
  try {
    if (!fs.existsSync(btPath)) return null;
    return JSON.parse(fs.readFileSync(btPath, 'utf8'));
  } catch {
    return null;
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const p = url.pathname;

    if (p === '/' || p === '/index.html') {
      const html = fs.readFileSync(indexPath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    if (p === '/portfolio' || p === '/portfolio.html') {
      const html = fs.readFileSync(portfolioPath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    if (p === '/api/stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(`data: ${JSON.stringify({ live: collector.state, counts: store.getCounts(), ts: Date.now() })}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    if (p === '/api/state') {
      return sendJson(res, 200, {
        live: collector.state,
        counts: store.getCounts(),
        liquidations: store.getLiquidations(25),
        paperTrades: store.getPaperTrades(100),
        burns: store.getBurns(15),
        predictions: store.getPredictions(60),
        predictionStats: store.getPredictionStats(),
        news: store.getNews(30),
        obIfvgBots: collector.state.obIfvgBots,
        obIfvgTrades: store.getObIfvgTrades(40),
        obIfvgBacktest: readObIfvgBacktest(),
      });
    }

    if (p === '/api/candles') {
      const tf = url.searchParams.get('tf') || '1m';
      const allowed = new Set(['1m', '5m', '15m', '1h', '1d']);
      const safeTf = allowed.has(tf) ? tf : '1m';
      const limit = Math.min(500, Math.max(20, Number(url.searchParams.get('limit') || '160')));
      const rows = store.getCandles('TAOUSDT', safeTf, limit);
      if (safeTf === '1m' && collector.state.last1mCandle) {
        const liveBar = collector.state.last1mCandle;
        if (!rows.length || rows[rows.length - 1].open_time < liveBar.open_time) rows.push(liveBar);
        else if (rows[rows.length - 1].open_time === liveBar.open_time) rows[rows.length - 1] = liveBar;
      }
      return sendJson(res, 200, { tf: safeTf, candles: rows });
    }

    if (p === '/api/events' && req.method === 'GET') {
      const limit = Math.min(200, Number(url.searchParams.get('limit') || '100'));
      return sendJson(res, 200, { events: store.getEvents(limit) });
    }

    if (p === '/api/events' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req)) as Record<string, string>;
      const title = (body.event_title || '').trim();
      const dateUtc = (body.date_utc || new Date().toISOString().slice(0, 10)).trim();
      if (!title) return sendJson(res, 400, { error: 'event_title is required' });
      store.addEvent({
        date_utc: dateUtc,
        category: (body.category || 'NOTE').toUpperCase(),
        event_title: title,
        summary: (body.summary || '').trim(),
        estimated_direction: (body.estimated_direction || 'MIXED').toUpperCase(),
        reported_price_move: (body.reported_price_move || 'LIVE').trim(),
        source_url: (body.source_url || '').trim(),
        confidence: (body.confidence || 'MANUAL').toUpperCase(),
      });
      broadcastState();
      return sendJson(res, 201, { ok: true });
    }

    if (p === '/api/account/recheck' && req.method === 'POST') {
      await collector.recheckAccount();
      return sendJson(res, 200, { account: collector.state.account });
    }

    if (p === '/api/paper/buy' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}') as { notionalPct?: number; notionalUsdt?: number };
      const resBuy = collector.manualPaperBuy(body.notionalPct ?? 0.05, body.notionalUsdt);
      return sendJson(res, resBuy.ok ? 200 : 400, resBuy);
    }

    if (p === '/api/paper/close' && req.method === 'POST') {
      const resClose = collector.manualPaperClose();
      return sendJson(res, resClose.ok ? 200 : 400, resClose);
    }

    if (p === '/api/paper/config' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}') as Partial<typeof collector.state.paper>;
      const updated = collector.updatePaperConfig(body);
      return sendJson(res, 200, { ok: true, paper: updated });
    }

    if (p === '/api/paper/reset' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}') as { startUsdt?: number };
      const paper = collector.resetPaperWallet(body.startUsdt);
      return sendJson(res, 200, { ok: true, paper });
    }

    if (p === '/api/predictions' && req.method === 'GET') {
      return sendJson(res, 200, {
        predictions: store.getPredictions(100),
        stats: store.getPredictionStats(),
        readiness: collector.state.readiness,
        mockBot: collector.state.mockBot,
      });
    }

    if (p === '/api/predict' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}') as { dir?: 'BUY' | 'DOWN' | 'SKIP'; horizonMin?: number };
      const r = collector.recordPrediction('MANUAL', body.dir, body.horizonMin);
      return sendJson(res, r.ok ? 200 : 400, { ...r, stats: store.getPredictionStats() });
    }

    if (p === '/api/predict/config' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}') as Partial<typeof collector.state.mockBot>;
      const mockBot = collector.updateMockBotConfig(body);
      return sendJson(res, 200, { ok: true, mockBot, readiness: collector.state.readiness });
    }

    if (p === '/api/predict/clear' && req.method === 'POST') {
      store.clearPredictions();
      return sendJson(res, 200, { ok: true, stats: store.getPredictionStats() });
    }

    if (p === '/api/news' && req.method === 'GET') {
      const onlyTao = url.searchParams.get('tao') === '1';
      return sendJson(res, 200, {
        summary: collector.state.newsSummary ?? store.getNewsSentimentSummary(48),
        items: store.getNews(50, onlyTao),
      });
    }

    if (p === '/api/news/refresh' && req.method === 'POST') {
      await collector.refreshNews();
      return sendJson(res, 200, { ok: true, summary: collector.state.newsSummary, count: store.getNews(50).length });
    }

    if (p === '/api/ob-ifvg' && req.method === 'GET') {
      const botId = url.searchParams.get('botId') || undefined;
      return sendJson(res, 200, {
        bots: collector.state.obIfvgBots,
        trades: store.getObIfvgTrades(80, botId),
        backtest: readObIfvgBacktest(),
      });
    }

    if (p === '/api/ob-ifvg/control' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}') as {
        action?: string;
        botId?: string;
        patch?: Record<string, unknown>;
      };
      const out = collector.controlObIfvgBot(body.action || '', body.botId || '', body.patch);
      return sendJson(res, out.ok ? 200 : 400, out);
    }

    if (p === '/api/ob-ifvg/backtest' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}') as { daysBack?: number };
      const days = Number.isFinite(body.daysBack) ? Math.max(0, Math.min(1200, Number(body.daysBack))) : 180;
      const report = runObIfvgBacktest(store.dbPath, days, (config.paperFeeRt * 100) / 2);
      return sendJson(res, 200, { ok: true, backtest: report });
    }

    if (p === '/api/export') {
      const table = url.searchParams.get('table') || 'candles';
      const allowed: Record<string, string> = {
        candles: "SELECT * FROM candles WHERE symbol='TAOUSDT' ORDER BY timeframe, open_time DESC LIMIT 50000",
        book: 'SELECT * FROM book_snapshots ORDER BY ts DESC LIMIT 50000',
        derivatives: 'SELECT * FROM derivatives_snapshots ORDER BY ts DESC LIMIT 50000',
        liquidations: 'SELECT * FROM liquidations ORDER BY ts DESC LIMIT 50000',
        events: 'SELECT * FROM market_events ORDER BY date_utc DESC',
        burns: 'SELECT * FROM burn_history ORDER BY date_utc DESC',
        paper_trades: 'SELECT * FROM paper_trades ORDER BY entry_ts DESC',
        ob_ifvg_trades: 'SELECT * FROM ob_ifvg_trades ORDER BY entry_ts DESC',
        predictions: 'SELECT * FROM predictions ORDER BY created_ts DESC',
        news: 'SELECT * FROM news_articles ORDER BY published_ts DESC',
      };
      const sql = allowed[table];
      if (!sql) return sendJson(res, 400, { error: 'Invalid table name' });
      const rows = store.db.prepare(sql).all() as Array<Record<string, unknown>>;
      const csv = toCsv(rows);
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="tao-${table}.csv"`,
      });
      res.end(csv);
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (e) {
    sendJson(res, 500, { error: (e as Error).message });
  }
});

server.listen(config.port, config.host, () => {
  console.log(`TaoPulse running at http://${config.host}:${config.port}`);
  console.log(`SQLite dataset: ${store.dbPath}`);
});

const shutdown = () => {
  collector.stop();
  server.close(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
