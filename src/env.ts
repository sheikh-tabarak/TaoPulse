import fs from 'node:fs';
import path from 'node:path';

export interface AppConfig {
  port: number;
  host: string;
  binanceBaseUrl: string;
  binanceApiKey: string;
  binanceApiSecret: string;
  taostatsApiKey: string;
  paperStartUsdt: number;
  paperFeeRt: number; // e.g., 0.0015 (BNB 0.075% x 2) or 0.0020 (std)
  flushThresholdPct: number; // e.g., -1.2 (%)
  btcFlushThresholdPct: number; // e.g., -0.5 (%)
  paperHoldMinutes: number;
  paperTpPct: number; // e.g., 0.8 (%) — 0 disables
  paperSlPct: number; // e.g., 0.6 (%) — 0 disables
}

function parseEnvFile(filePath: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fs.existsSync(filePath)) return out;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

export function loadConfig(): AppConfig {
  const root = process.cwd();
  const envFile = fs.existsSync(path.join(root, '.env'))
    ? path.join(root, '.env')
    : path.join(root, '.ENV');
  const fileVars = parseEnvFile(envFile);
  const get = (k: string, fallback = '') => process.env[k] ?? fileVars[k] ?? fallback;

  return {
    port: Number(get('PORT', '3030')),
    host: get('HOST', '127.0.0.1'),
    binanceBaseUrl: get('BINANCE_BASE_URL', 'https://api.binance.com').replace(/\/+$/, ''),
    binanceApiKey: get('BINANCE_API_KEY', ''),
    binanceApiSecret: get('BINANCE_API_SECRET', ''),
    taostatsApiKey: get('TAOSTATS_API_KEY', ''),
    paperStartUsdt: Number(get('PAPER_START_USDT', '1000')),
    paperFeeRt: Number(get('PAPER_FEE_RT', '0.0015')),
    flushThresholdPct: Number(get('FLUSH_THRESHOLD_PCT', '-1.2')),
    btcFlushThresholdPct: Number(get('BTC_FLUSH_THRESHOLD_PCT', '-0.5')),
    paperHoldMinutes: Number(get('PAPER_HOLD_MINUTES', '15')),
    paperTpPct: Number(get('PAPER_TP_PCT', '0')), // 0 = uncapped trailing stop (verified winner!)
    paperSlPct: Number(get('PAPER_SL_PCT', '0.8')),
  };
}
