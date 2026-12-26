import fs from 'node:fs';
import path from 'node:path';

const MONTHS = [
  '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05',
  '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'
];

function load12m(symbol) {
  const rows = [];
  for (const m of MONTHS) {
    const f = path.resolve('research/data', `${symbol}-1m-${m}.csv`);
    if (!fs.existsSync(f)) continue;
    for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
      if (!line) continue;
      const p = line.split(',');
      let ts = Number(p[0]);
      if (!Number.isFinite(ts)) continue;
      if (ts > 1e14) ts = Math.floor(ts / 1000);
      rows.push({ ts, o: +p[1], h: +p[2], l: +p[3], c: +p[4], v: +p[5], tb: +p[9] });
    }
  }
  rows.sort((a, b) => a.ts - b.ts);
  return rows;
}

function loadDecOos(file) {
  const rows = [];
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
  for (let i = 1; i < lines.length; i++) {
    const p = lines[i].split(',');
    const ts = Number(p[0]);
    if (!Number.isFinite(ts)) continue;
    rows.push({ ts, o: +p[1], h: +p[2], l: +p[3], c: +p[4], v: +p[5], tb: +p[8] || 0 });
  }
  rows.sort((a, b) => a.ts - b.ts);
  return rows;
}

function align(tao, btc) {
  const bMap = new Map(btc.map(r => [r.ts, r]));
  const out = [];
  for (const r of tao) {
    const b = bMap.get(r.ts);
    out.push({ ...r, bo: b?.o ?? 0, bc: b?.c ?? 0 });
  }
  return out;
}

const tao12 = load12m('TAOUSDT');
const btc12 = load12m('BTCUSDT');
const ds12 = align(tao12, btc12);

const taoDec = loadDecOos('research/external/chatgpt-audit/TAO_rebound_lab/data/TAO_1m.csv');
const btcDec = loadDecOos('research/external/chatgpt-audit/TAO_rebound_lab/data/BTC_1m.csv');
const dsDec = align(taoDec, btcDec);

// Entry generators return indices of entry BAR (enter at open[entryIdx])
function genBlindFlush(data, thresh, cooldown = 15) {
  const entries = [];
  let lastSig = -999;
  for (let i = 20; i < data.length - 25; i++) {
    const r = (data[i].c - data[i].o) / data[i].o;
    if (r <= thresh && i - lastSig > cooldown) {
      entries.push(i + 1); // enter at next bar open
      lastSig = i;
    }
  }
  return entries;
}

// Stabilization gate: flush fires at i, wait up to maxWait bars for first GREEN 1m bar (c > o) -> enter at bar AFTER green bar!
function genStabilizedFlush(data, thresh, maxWait = 3, cooldown = 15) {
  const entries = [];
  let i = 20;
  let lastSig = -999;
  while (i < data.length - 25) {
    const r = (data[i].c - data[i].o) / data[i].o;
    if (r <= thresh && i - lastSig > cooldown) {
      lastSig = i;
      for (let w = 1; w <= maxWait; w++) {
        const b = data[i + w];
        if (!b) break;
        if (b.c > b.o) {
          entries.push(i + w + 1);
          i = i + w + 1;
          break;
        }
      }
    }
    i++;
  }
  return entries;
}

// Rejection-wick flush: 1m drop <= thresh AND lower wick >= 30% of full candle range (buyers already absorbing!)
function genWickFlush(data, thresh, minWickFrac = 0.30, cooldown = 15) {
  const entries = [];
  let lastSig = -999;
  for (let i = 20; i < data.length - 25; i++) {
    const b = data[i];
    const r = (b.c - b.o) / b.o;
    const rng = b.h - b.l;
    const lowerWick = Math.min(b.o, b.c) - b.l;
    if (r <= thresh && rng > 0 && lowerWick / rng >= minWickFrac && i - lastSig > cooldown) {
      entries.push(i + 1);
      lastSig = i;
    }
  }
  return entries;
}

// Micro-dip in US peak hours (13-17 UTC)
function genUsMicroDip(data, thresh = -0.004, cooldown = 15) {
  const entries = [];
  let lastSig = -999;
  for (let i = 20; i < data.length - 25; i++) {
    const b = data[i];
    const hr = new Date(b.ts).getUTCHours();
    const r = (b.c - b.o) / b.o;
    const br = b.bo > 0 ? (b.bc - b.bo) / b.bo : 0;
    if (hr >= 13 && hr <= 17 && r <= thresh && br > -0.003 && i - lastSig > cooldown) {
      entries.push(i + 1);
      lastSig = i;
    }
  }
  return entries;
}

// Conservative exit simulator: SL checked BEFORE TP inside same bar; trailing checks peak then giveback
function simulateExit(data, entries, cfg, rtFee) {
  const rets = [];
  let lastExit = -1;
  let tpHits = 0, slHits = 0, trHits = 0, toHits = 0;

  for (const eIdx of entries) {
    if (eIdx <= lastExit || eIdx >= data.length - cfg.maxHold - 1) continue;
    const entry = data[eIdx].o;
    let exitPrice = data[eIdx + cfg.maxHold - 1].c;
    let exitIdx = eIdx + cfg.maxHold - 1;
    let hit = 'TO';
    let peakPct = -Infinity;

    for (let j = 0; j < cfg.maxHold; j++) {
      const b = data[eIdx + j];
      const loPct = (b.l - entry) / entry;
      const hiPct = (b.h - entry) / entry;
      const clPct = (b.c - entry) / entry;

      // 1. Hard SL first (conservative)
      if (cfg.sl !== null && loPct <= -cfg.sl) {
        exitPrice = entry * (1 - cfg.sl);
        exitIdx = eIdx + j;
        hit = 'SL';
        break;
      }
      // 2. Hard TP ceiling
      if (cfg.tp !== null && hiPct >= cfg.tp) {
        exitPrice = entry * (1 + cfg.tp);
        exitIdx = eIdx + j;
        hit = 'TP';
        break;
      }
      // 3. Armed trailing stop (conservative: check peak from high, then check close pullback)
      if (cfg.arm !== null && cfg.giveback !== null) {
        if (hiPct > peakPct) peakPct = hiPct;
        if (peakPct >= cfg.arm && (peakPct - clPct) >= cfg.giveback) {
          exitPrice = entry * (1 + Math.max(clPct, peakPct - cfg.giveback));
          exitIdx = eIdx + j;
          hit = 'TR';
          break;
        }
      }
    }

    if (hit === 'TP') tpHits++;
    else if (hit === 'SL') slHits++;
    else if (hit === 'TR') trHits++;
    else toHits++;

    const gross = (exitPrice - entry) / entry;
    rets.push(gross - rtFee);
    lastExit = exitIdx;
  }

  const n = rets.length;
  if (n === 0) return { n: 0, win: '0%', avgNet: '0%', totNet: '0%', dd: '0%', pf: 0, hits: '0/0/0/0' };
  const mean = rets.reduce((a, b) => a + b, 0) / n;
  const wins = rets.filter(r => r > 0).length;
  const pos = rets.filter(r => r > 0).reduce((a, b) => a + b, 0);
  const neg = Math.abs(rets.filter(r => r < 0).reduce((a, b) => a + b, 0));
  let eq = 1, peak = 1, dd = 0;
  for (const r of rets) { eq *= (1 + r); peak = Math.max(peak, eq); dd = Math.max(dd, (peak - eq) / peak); }
  return {
    n,
    win: (wins / n * 100).toFixed(1) + '%',
    avgNet: (mean * 100).toFixed(3) + '%',
    totNet: ((eq - 1) * 100).toFixed(1) + '%',
    dd: (dd * 100).toFixed(1) + '%',
    pf: +(pos / (neg || 1e-9)).toFixed(2),
    hits: `${tpHits}/${slHits}/${trHits}/${toHits}`,
  };
}

const EXIT_CFGS = [
  { name: 'X1: Instant TP +0.25% / SL -0.60% / 15m', tp: 0.0025, sl: 0.0060, arm: null, giveback: null, maxHold: 15 },
  { name: 'X2: Instant TP +0.35% / SL -0.60% / 15m', tp: 0.0035, sl: 0.0060, arm: null, giveback: null, maxHold: 15 },
  { name: 'X3: Balanced TP +0.50% / SL -0.50% / 15m', tp: 0.0050, sl: 0.0050, arm: null, giveback: null, maxHold: 15 },
  { name: 'X4: Asymm TP +0.80% / SL -0.50% / 15m', tp: 0.0080, sl: 0.0050, arm: null, giveback: null, maxHold: 15 },
  { name: 'X5: Asymm TP +1.00% / SL -0.60% / 20m', tp: 0.0100, sl: 0.0060, arm: null, giveback: null, maxHold: 20 },
  { name: 'X6: Hold 15m (Catastrophe SL -1.50%)', tp: null, sl: 0.0150, arm: null, giveback: null, maxHold: 15 },
  { name: 'X7: Tight Trail +0.25%/0.10% / SL -0.60%', tp: null, sl: 0.0060, arm: 0.0025, giveback: 0.0010, maxHold: 15 },
  { name: 'X8: Wide Trail +0.60%/0.25% / SL -0.80%', tp: null, sl: 0.0080, arm: 0.0060, giveback: 0.0025, maxHold: 20 },
];

const ENTRY_SPECS = [
  { name: 'E1: Blind Flush <= -1.0%', fn: d => genBlindFlush(d, -0.010) },
  { name: 'E2: Blind Flush <= -1.2%', fn: d => genBlindFlush(d, -0.012) },
  { name: 'E3: Stabilized Green <= -1.0%', fn: d => genStabilizedFlush(d, -0.010, 3) },
  { name: 'E4: Stabilized Green <= -1.2%', fn: d => genStabilizedFlush(d, -0.012, 3) },
  { name: 'E5: Wick>=30% Flush <= -1.0%', fn: d => genWickFlush(d, -0.010, 0.30) },
  { name: 'E6: Wick>=30% Flush <= -1.2%', fn: d => genWickFlush(d, -0.012, 0.30) },
  { name: 'E7: US Hours Micro-Dip <= -0.4%', fn: d => genUsMicroDip(d, -0.004) },
];

console.log('=== FEE ASSUMPTION: 0.15% RT (BNB Spot) | SL checked BEFORE TP in same bar ===');
console.log('=== Datasets: 12M (525,600 bars Dec25-Nov26) | OOS Dec (36,016 bars Dec1-25 2026) ===\n');

const fullRows = [];
for (const e of ENTRY_SPECS) {
  const e12 = e.fn(ds12);
  const eDec = e.fn(dsDec);
  console.log(`\n>>> ${e.name}  (12M signals=${e12.length} | Dec OOS signals=${eDec.length})`);
  const table = EXIT_CFGS.map(x => {
    const r12 = simulateExit(ds12, e12, x, 0.0015);
    const rDec = simulateExit(dsDec, eDec, x, 0.0015);
    const r12_mkt = simulateExit(ds12, e12, x, 0.00206);
    fullRows.push({ entry: e.name, exit: x.name, r12, r12_mkt, rDec });
    return {
      Exit: x.name.slice(0, 38),
      N12: r12.n,
      Win12: r12.win,
      Avg12: r12.avgNet,
      Tot12: r12.totNet,
      PF12: r12.pf,
      DD12: r12.dd,
      AvgMkt206: r12_mkt.avgNet,
      N_Dec: rDec.n,
      Tot_Dec: rDec.totNet,
      Avg_Dec: rDec.avgNet,
      'TP/SL/TR/TO': r12.hits,
    };
  });
  console.table(table);
}

fs.writeFileSync('research/entry_exit_matrix.json', JSON.stringify(fullRows, null, 2));
