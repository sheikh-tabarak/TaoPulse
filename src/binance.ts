import crypto from 'node:crypto';
import type { CandleRow } from './db.ts';

const SPOT_BASE = 'https://api.binance.com';
const FAPI_BASE = 'https://fapi.binance.com';

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 15_000): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).pathname}`);
  return (await res.json()) as T;
}

export async function fetchKlines(symbol: string, interval: string, limit = 500): Promise<CandleRow[]> {
  const url = `${SPOT_BASE}/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`;
  const data = await fetchJsonWithTimeout<Array<Array<string | number>>>(url, 12_000);
  return data.map(k => ({
    symbol,
    timeframe: interval,
    open_time: Number(k[0]),
    open: Number(k[1]),
    high: Number(k[2]),
    low: Number(k[3]),
    close: Number(k[4]),
    volume: Number(k[5]),
    quote_volume: Number(k[7]),
    trades: Number(k[8]),
    taker_buy_base: Number(k[9]),
    taker_buy_quote: Number(k[10]),
  }));
}

export interface PeerTicker {
  symbol: string;
  price: number;
  change24hPct: number;
  quoteVolume24h: number;
  trades24h: number;
  high24h: number;
  low24h: number;
  vwap24h: number;
}

export async function fetchPeerTickers(symbols: string[]): Promise<PeerTicker[]> {
  const param = encodeURIComponent(JSON.stringify(symbols));
  const data = await fetchJsonWithTimeout<Array<Record<string, string>>>(
    `${SPOT_BASE}/api/v3/ticker/24hr?symbols=${param}`,
    12_000,
  );
  return data.map(d => ({
    symbol: d.symbol,
    price: Number(d.lastPrice),
    change24hPct: Number(d.priceChangePercent),
    quoteVolume24h: Number(d.quoteVolume),
    trades24h: Number(d.count),
    high24h: Number(d.highPrice),
    low24h: Number(d.lowPrice),
    vwap24h: Number(d.weightedAvgPrice),
  }));
}

export async function fetchDerivatives(symbol = 'TAOUSDT') {
  const [prem, oi] = await Promise.all([
    fetchJsonWithTimeout<{ markPrice: string; indexPrice: string; lastFundingRate: string; nextFundingTime: number }>(
      `${FAPI_BASE}/fapi/v1/premiumIndex?symbol=${symbol}`,
      15_000,
    ),
    fetchJsonWithTimeout<{ openInterest: string }>(
      `${FAPI_BASE}/fapi/v1/openInterest?symbol=${symbol}`,
      15_000,
    ),
  ]);
  const markPrice = Number(prem.markPrice);
  const indexPrice = Number(prem.indexPrice);
  const openInterest = Number(oi.openInterest);
  return {
    ts: Date.now(),
    symbol,
    mark_price: markPrice,
    index_price: indexPrice,
    basis_pct: indexPrice > 0 ? ((markPrice - indexPrice) / indexPrice) * 100 : 0,
    funding_rate: Number(prem.lastFundingRate),
    next_funding_time: Number(prem.nextFundingTime),
    open_interest: openInterest,
    open_interest_usdt: openInterest * markPrice,
  };
}

export async function fetchFearAndGreed() {
  const json = await fetchJsonWithTimeout<{ data?: Array<{ value: string; value_classification: string; timestamp: string }> }>(
    'https://api.alternative.me/fng/?limit=1',
    12_000,
  );
  const item = json.data?.[0];
  if (!item) throw new Error('FNG empty payload');
  return {
    ts: Number(item.timestamp) * 1000,
    value: Number(item.value),
    label: item.value_classification,
  };
}

export interface AccountStatus {
  configured: boolean;
  connected: boolean;
  baseUrl: string;
  keyLength: number;
  secretLength: number;
  keyValidFormat: boolean;
  checkedAt: number;
  message: string;
  canTrade?: boolean;
  canWithdraw?: boolean;
  makerFeePct?: number;
  takerFeePct?: number;
  balances?: Array<{ asset: string; free: number; locked: number }>;
  openOrders?: Array<{ orderId: number; side: string; type: string; price: number; origQty: number; status: string }>;
  openOrdersCount?: number;
}

export async function checkBinanceAccount(
  apiKey: string,
  apiSecret: string,
  baseUrl = SPOT_BASE,
): Promise<AccountStatus> {
  const keyValidFormat = /^[A-Za-z0-9]{64}$/.test(apiKey) && /^[A-Za-z0-9]{64}$/.test(apiSecret);
  const base: AccountStatus = {
    configured: Boolean(apiKey && apiSecret),
    connected: false,
    baseUrl,
    keyLength: apiKey.length,
    secretLength: apiSecret.length,
    keyValidFormat,
    checkedAt: Date.now(),
    message: 'Not configured',
  };

  if (!base.configured) {
    base.message = 'Add BINANCE_API_KEY & BINANCE_API_SECRET to .ENV';
    return base;
  }

  if (!keyValidFormat) {
    const issues: string[] = [];
    if (apiKey.length !== 64 || apiSecret.length !== 64) {
      issues.push(`length ${apiKey.length}/${apiSecret.length} (expected 64/64)`);
    }
    if (!/^[A-Za-z0-9]+$/.test(apiKey) || !/^[A-Za-z0-9]+$/.test(apiSecret)) {
      issues.push('contains non-alphanumeric chars');
    }
    base.message = `Invalid Binance Spot key format: ${issues.join(', ')}`;
    return base;
  }

  try {
    const { serverTime } = await fetchJsonWithTimeout<{ serverTime: number }>(`${baseUrl}/api/v3/time`, 10_000);
    const offset = serverTime - Date.now();

    const signedGet = async (endpoint: string, extra: Record<string, string> = {}) => {
      const params = new URLSearchParams({
        ...extra,
        timestamp: String(Date.now() + offset),
        recvWindow: '10000',
      }).toString();
      const sig = crypto.createHmac('sha256', apiSecret).update(params).digest('hex');
      const r = await fetch(`${baseUrl}${endpoint}?${params}&signature=${sig}`, {
        headers: { 'X-MBX-APIKEY': apiKey },
        signal: AbortSignal.timeout(12_000),
      });
      const json = (await r.json()) as Record<string, unknown>;
      return { ok: r.ok, status: r.status, json };
    };

    const acc = await signedGet('/api/v3/account', { omitZeroBalances: 'true' });
    if (!acc.ok) {
      base.message = `Binance ${acc.json.code ?? acc.status}: ${String(acc.json.msg ?? 'Unauthorized')}`;
      return base;
    }

    const d = acc.json;
    const balancesRaw = (d.balances as Array<{ asset: string; free: string; locked: string }>) || [];
    const priority = new Map([['USDT', 0], ['TAO', 1], ['BNB', 2], ['USDC', 3], ['BTC', 4]]);
    const tracked = balancesRaw
      .map(b => ({ asset: b.asset, free: Number(b.free), locked: Number(b.locked) }))
      .filter(b => b.free + b.locked > 0)
      .sort((a, b) => (priority.get(a.asset) ?? 99) - (priority.get(b.asset) ?? 99));

    const [openOrdersRes, restRes] = await Promise.all([
      signedGet('/api/v3/openOrders', { symbol: 'TAOUSDT' }),
      signedGet('/sapi/v1/account/apiRestrictions'),
    ]);
    const rawOrders = openOrdersRes.ok && Array.isArray(openOrdersRes.json)
      ? (openOrdersRes.json as Array<{ orderId: number; side: string; type: string; price: string; origQty: string; status: string }>)
      : [];

    const keyPerms = restRes.ok ? restRes.json : null;
    const keyCanTrade = keyPerms ? Boolean(keyPerms.enableSpotAndMarginTrading) : Boolean(d.canTrade);
    const keyCanWithdraw = keyPerms ? Boolean(keyPerms.enableWithdrawals) : Boolean(d.canWithdraw);

    const rates = (d.commissionRates as { maker?: string; taker?: string }) || {};
    base.connected = true;
    base.canTrade = keyCanTrade;
    base.canWithdraw = keyCanWithdraw;
    base.makerFeePct = rates.maker ? Number(rates.maker) * 100 : undefined;
    base.takerFeePct = rates.taker ? Number(rates.taker) * 100 : undefined;
    base.balances = tracked.slice(0, 12);
    base.openOrdersCount = rawOrders.length;
    base.openOrders = rawOrders.slice(0, 10).map(o => ({
      orderId: o.orderId,
      side: o.side,
      type: o.type,
      price: Number(o.price),
      origQty: Number(o.origQty),
      status: o.status,
    }));
    base.message = keyCanWithdraw
      ? 'Connected (WARNING: API key withdrawals enabled — disable!)'
      : `Connected (safe: ${keyCanTrade ? 'Spot trading ON' : 'read-only'}, withdrawals OFF)`;
    return base;
  } catch (e) {
    base.message = `Connection error: ${(e as Error).message}`;
    return base;
  }
}
