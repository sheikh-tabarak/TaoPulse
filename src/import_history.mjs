import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve('research/data');
const DB_PATH = path.resolve('data/tao.db');
const OUT_REGIME = path.resolve('data/regime_buckets.json');
const OUT_LEGACY = path.resolve('data/historical_buckets.json');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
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
`);

const insertStmt = db.prepare(`
  INSERT OR IGNORE INTO candles (symbol, timeframe, open_time, open, high, low, close, volume, quote_volume, trades, taker_buy_base, taker_buy_quote)
  VALUES (?, '1m', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

function importCsv(file, symbol, skipHeader = false) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  let count = 0;
  db.exec('BEGIN');
  try {
    for (let i = skipHeader ? 1 : 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const p = line.split(',');
      let ts = Number(p[0]);
      if (!Number.isFinite(ts)) continue;
      if (ts > 1e14) ts = Math.floor(ts / 1000);
      insertStmt.run(
        symbol, ts, +p[1], +p[2], +p[3], +p[4], +p[5],
        +(p[7] ?? 0), Math.round(+(p[8] ?? 0)), +(p[9] ?? 0), +(p[10] ?? 0)
      );
      count++;
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return count;
}

console.log('Importing all local CSVs into SQLite...');
let totalImported = 0;
const files = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.csv')).sort();
for (const f of files) {
  const sym = f.startsWith('BTCUSDT-') ? 'BTCUSDT' : (f.startsWith('TAOUSDT-') ? 'TAOUSDT' : null);
  if (!sym) continue;
  const n = importCsv(path.join(DATA_DIR, f), sym, false);
  totalImported += n;
  console.log(`  ${f}: ${n.toLocaleString()} rows`);
}

// Also import Dec 1-25, 2026 from TAO_rebound_lab (has header row!)
const decTao = path.resolve('research/external/chatgpt-audit/TAO_rebound_lab/data/TAO_1m.csv');
if (fs.existsSync(decTao)) {
  const n = importCsv(decTao, 'TAOUSDT', true);
  totalImported += n;
  console.log(`  TAO_rebound_lab/TAO_1m.csv: ${n.toLocaleString()} rows`);
}
const decBtc = path.resolve('research/external/chatgpt-audit/TAO_rebound_lab/data/BTC_1m.csv');
if (fs.existsSync(decBtc)) {
  const n = importCsv(decBtc, 'BTCUSDT', true);
  totalImported += n;
  console.log(`  TAO_rebound_lab/BTC_1m.csv: ${n.toLocaleString()} rows`);
}

// Compute multi-window regime buckets directly from SQLite!
console.log('Computing multi-window regime statistics (7d, 30d, 90d, all)...');
const BUCKETS = [
  { id: 'drop_extreme', label: 'TAO 1m <= -1.0%', test: r => r <= -1.0 },
  { id: 'drop_hard',    label: 'TAO 1m -1.0% to -0.5%', test: r => r > -1.0 && r <= -0.5 },
  { id: 'drop_mid',     label: 'TAO 1m -0.5% to -0.2%', test: r => r > -0.5 && r <= -0.2 },
  { id: 'drop_small',   label: 'TAO 1m -0.2% to -0.05%', test: r => r > -0.2 && r <= -0.05 },
  { id: 'flat',         label: 'TAO 1m -0.05% to +0.05%', test: r => r > -0.05 && r < 0.05 },
  { id: 'up_small',     label: 'TAO 1m +0.05% to +0.2%', test: r => r >= 0.05 && r < 0.2 },
  { id: 'up_mid',       label: 'TAO 1m +0.2% to +0.5%', test: r => r >= 0.2 && r < 0.5 },
  { id: 'up_hard',      label: 'TAO 1m +0.5% to +1.0%', test: r => r >= 0.5 && r < 1.0 },
  { id: 'up_extreme',   label: 'TAO 1m >= +1.0%', test: r => r >= 1.0 },
];
const HORIZONS = [1, 2, 5, 15];

function makeWindow() {
  const b = {};
  for (const bk of BUCKETS) {
    b[bk.id] = { label: bk.label, horizons: {} };
    for (const h of HORIZONS) b[bk.id].horizons[h] = { n: 0, up: 0, sum: 0, absSum: 0, winNet015: 0, winNet020: 0 };
  }
  return {
    bars: 0, rngSum: 0, volSum: 0,
    acN: 0, acX: 0, acY: 0, acXX: 0, acYY: 0, acXY: 0,
    buckets: b,
  };
}

const rows = db.prepare(`
  SELECT open_time, open, high, low, close, quote_volume
  FROM candles WHERE symbol='TAOUSDT' AND timeframe='1m'
  ORDER BY open_time ASC
`).all();

const maxTs = rows.length ? Number(rows[rows.length - 1].open_time) : Date.now();
const minTs = rows.length ? Number(rows[0].open_time) : Date.now();
const cut7 = maxTs - 7 * 86_400_000;
const cut30 = maxTs - 30 * 86_400_000;
const cut90 = maxTs - 90 * 86_400_000;

const wins = { all: makeWindow(), d90: makeWindow(), d30: makeWindow(), d7: makeWindow() };
const hourly = Array.from({ length: 24 }, () => ({ n: 0, rngSum: 0, touch026: 0 }));

function feedWindow(w, cur, rPct, rngPct, nxtRets, next1Ret) {
  w.bars++;
  w.rngSum += rngPct;
  w.volSum += cur.quote_volume;
  if (Number.isFinite(next1Ret)) {
    w.acN++;
    w.acX += rPct; w.acY += next1Ret;
    w.acXX += rPct * rPct; w.acYY += next1Ret * next1Ret; w.acXY += rPct * next1Ret;
  }
  const bk = BUCKETS.find(x => x.test(rPct));
  if (!bk) return;
  for (const h of HORIZONS) {
    const ret = nxtRets[h];
    const s = w.buckets[bk.id].horizons[h];
    s.n++;
    if (ret > 0) s.up++;
    s.sum += ret;
    s.absSum += Math.abs(ret);
    if (ret > 0.15) s.winNet015++;
    if (ret > 0.20) s.winNet020++;
  }
}

for (let i = 0; i < rows.length - 16; i++) {
  const cur = rows[i];
  const o = cur.open;
  if (o <= 0) continue;
  const rPct = ((cur.close - o) / o) * 100;
  const rngPct = ((cur.high - cur.low) / o) * 100;
  const hr = new Date(cur.open_time).getUTCHours();
  hourly[hr].n++;
  hourly[hr].rngSum += rngPct;
  if (rngPct >= 0.26) hourly[hr].touch026++;

  const nxtOpen = rows[i + 1].open;
  if (nxtOpen <= 0) continue;
  const nxtRets = {};
  for (const h of HORIZONS) nxtRets[h] = ((rows[i + 1 + h - 1].close - nxtOpen) / nxtOpen) * 100;
  const next1Ret = ((rows[i + 1].close - rows[i + 1].open) / rows[i + 1].open) * 100;

  feedWindow(wins.all, cur, rPct, rngPct, nxtRets, next1Ret);
  if (cur.open_time >= cut90) feedWindow(wins.d90, cur, rPct, rngPct, nxtRets, next1Ret);
  if (cur.open_time >= cut30) feedWindow(wins.d30, cur, rPct, rngPct, nxtRets, next1Ret);
  if (cur.open_time >= cut7) feedWindow(wins.d7, cur, rPct, rngPct, nxtRets, next1Ret);
}

function finalize(w) {
  const outB = {};
  for (const [id, bk] of Object.entries(w.buckets)) {
    outB[id] = { label: bk.label, horizons: {} };
    for (const h of HORIZONS) {
      const s = bk.horizons[h];
      outB[id].horizons[h] = {
        n: s.n,
        upPct: +(s.up / (s.n || 1) * 100).toFixed(1),
        avgRetPct: +(s.sum / (s.n || 1)).toFixed(4),
        avgAbsPct: +(s.absSum / (s.n || 1)).toFixed(4),
        winNet015Pct: +(s.winNet015 / (s.n || 1) * 100).toFixed(1),
        winNet020Pct: +(s.winNet020 / (s.n || 1) * 100).toFixed(1),
      };
    }
  }
  const denom = Math.sqrt(Math.max(1e-12, (w.acN * w.acXX - w.acX * w.acX) * (w.acN * w.acYY - w.acY * w.acY)));
  const autocorr1m = w.acN > 10 ? +((w.acN * w.acXY - w.acX * w.acY) / denom).toFixed(4) : 0;
  return {
    bars: w.bars,
    avg1mRangePct: +(w.rngSum / (w.bars || 1)).toFixed(4),
    avg1mVolUSDT: Math.round(w.volSum / (w.bars || 1)),
    autocorr1m,
    buckets: outB,
  };
}

const outHourly = hourly.map((x, h) => ({
  hourUTC: h,
  avg1mRangePct: +(x.rngSum / (x.n || 1)).toFixed(4),
  pctRangeGte026: +(x.touch026 / (x.n || 1) * 100).toFixed(2),
}));

const finalized = {
  updatedAt: new Date().toISOString(),
  fromUTC: new Date(minTs).toISOString(),
  toUTC: new Date(maxTs).toISOString(),
  totalTao1mBars: rows.length,
  windows: {
    all: finalize(wins.all),
    d90: finalize(wins.d90),
    d30: finalize(wins.d30),
    d7: finalize(wins.d7),
  },
  hourly: outHourly,
};

fs.writeFileSync(OUT_REGIME, JSON.stringify(finalized, null, 2));
fs.writeFileSync(OUT_LEGACY, JSON.stringify({
  source: `Binance Spot TAOUSDT 1m (${finalized.fromUTC.slice(0, 10)} to ${finalized.toUTC.slice(0, 10)})`,
  totalBars: rows.length,
  buckets: finalized.windows.all.buckets,
  hourly: outHourly,
}, null, 2));

console.log('\n=== MULTI-WINDOW REGIME SUMMARY ===');
console.table(Object.entries(finalized.windows).map(([k, v]) => ({
  Window: k,
  Bars: v.bars,
  Avg1mRange: v.avg1mRangePct + '%',
  AvgVolUSDT: '$' + v.avg1mVolUSDT,
  Autocorr1m: v.autocorr1m,
  FlushUp5m: v.buckets.drop_extreme.horizons[5].upPct + '% (n=' + v.buckets.drop_extreme.horizons[5].n + ')',
  FlushAvg15m: v.buckets.drop_extreme.horizons[15].avgRetPct + '%',
})));
console.log(`Done! Total imported rows processed: ${totalImported.toLocaleString()}`);
