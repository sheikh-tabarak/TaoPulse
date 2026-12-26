# TaoPulse — Bittensor (`TAO/USDT`) Real-Time Analytics, Adaptive Predictor & Smart Spot Mock Trader

A **zero-dependency Node.js 24 + TypeScript** system for **Binance Spot `TAOUSDT`** that continuously collects live market microstructure, derivatives, news, and inception-to-present historical data in **SQLite**, predicts short-term **Spot `BUY %` vs. `SELL %`** using **23 weighted live factors + adaptive regime detection**, and runs a **`$1,000` Smart Auto Mock Trader** with exact `TAO` quantity sizing, falling-knife protection, realistic order-book slippage (`sweep`), and **100% return to `USDT`** on every exit.

![TaoPulse Live Dashboard](docs/dashboard.jpg)

---

## 1. How the System Works

```text
Live Free Feeds (No Paid APIs)
 ├── Binance Spot WS  (TAOUSDT 1m kline, bookTicker, depth20, aggTrade + BTCUSDT 1m)
 ├── Binance Spot REST (BTC, ETH, RENDER, FET, NEAR tickers + optional signed account)
 ├── Binance Futures  (!forceOrder@arr liquidations, fundingRate, openInterest, basis)
 ├── Live News RSS    (Google News TAO, Cointelegraph, Decrypt, Bittensor Official Blog)
 └── Fear & Greed API (Alternative.me)
          │
          ▼
   SQLite Dataset (data/tao.db · WAL + busy_timeout)
   (2.83M+ candles since 2023-03-03 · book · derivs · liqs · events · burns · news · trades)
          │
          ▼
   Adaptive 23-Factor Predictor (src/predictor.ts + data/regime_buckets.json)
   (Compares 7d / 30d / 90d vs. All History → outputs transparent BUY % & SELL %)
          │
          ▼
   $1,000 Smart Auto Mock Trader (src/collector.ts + TAO_rebound_lab/signals.ts)
   (Falling-Knife Gate → Dynamic Sizing → Exact 0.0001 TAO qty → sweep VWAP → 100% exit to USDT)
          │
          ▼
   Simple Web Dashboard (http://127.0.0.1:3030 · SSE live updates · CSV exports)
```

---

## 2. Exact Trading Rules (Buy, Quantity, Safety Gate & Sell to `USDT`)

### A. Pre-Trade Safety Checks
Before arming any trade, **all** must be true:
- **`Auto`** is enabled and the bot is **flat** (`0.0000 TAO` open — all capital in `Free USDT`)
- **Daily loss kill-switch** has not tripped (`Daily PnL > -$30.00`, i.e., `-3%` of `$1,000`)
- **Live top-of-book spread** is tight (**`≤ 0.12%`**)

### B. Buy Triggers & Dynamic Position Sizing (Checked Every Closed `1m` Candle)

| Trigger Condition | Allocation (of Equity) | On `$1,000` | Rationale |
|---|---:|---:|---|
| **`TAO 1m ≤ -1.2%`** | **`25%`** | `$250` | Strongest verified flush rebound (`829` events, Apr 2024–Dec 2026) |
| **`BUY % ≥ 68%`** & readiness `≥ 60` | **`20%`** | `$200` | High multi-factor alignment |
| **`TAO 1m ≤ -1.0%`** | **`15%`** | `$150` | Standard panic-flush rebound |
| **`BTC 1m ≤ -0.5%`** | **`15%`** | `$150` | BTC liquidation spill into TAO |
| **`BUY % 60–67%`** & readiness `≥ 55` | **`12%`** | `$120` | Moderate qualified setup |
| Everything weaker | **`0%`** | **`$0` (`WAIT`)** | Stays in `USDT` to avoid fee bleed |

### C. Falling-Knife Stabilization Gate (Max `3 min` Confirmation Window)
Instead of blindly catching the first falling `-1.2%` candle *(preventing Dec 4-style waterfall crashes)*, the bot enters **`ARMED ⏳`** and only executes `BUY` once **all 5 checks pass**:
1. **Normalized OFI** (Cont-Kukanov-Stoikov) recovering (`≥ -0.15`)
2. **Top-3-tick bid depth** healthy (`≥ $2,000` **and** `≥ 55%` of 5m median)
3. **Price bounced** **`≥ +0.06%`** (`+6 bp`) above the local flush low
4. **Live spread** still `≤ 0.12%`
5. **Simulated `sweep` slippage** for order size `≤ 0.10%` (`10 bp`)

If it fails to stabilize within **3 minutes**, the bot cancels cleanly (**`KNIFE AVOIDED`**).

### D. Exact Quantity Selection & Full Return to `USDT`
- **Buy quantity** follows Binance `TAOUSDT` exchange rules (`LOT_SIZE` **`0.0001 TAO`**, `NOTIONAL` **`$5.00` minimum**):
  ```ts
  qty = Math.floor((notionalUsdt / entryPrice) * 10_000) / 10_000
  ```
  Example: `$250` at `$178.00` buys **`1.4044 TAO`** (`$249.98` invested, **`$748.52` Free USDT** remaining).
- **Entry fill price** walks the real live L20 ask book (`sweep('BUY')` VWAP).
- **Always sells `100%` of the exact `qty_tao` bought** back into **`USDT`** on exit — walking the real live L20 bid book (`sweep('SELL')` VWAP) and deducting the round-trip fee (**`0.15%`** BNB default, editable).
- **Live wallet breakdown:** Dashboard shows `Free USDT`, exact `X.XXXX TAO` held, unrealized `$` / `%`, break-even (`BE`) price, and active exit rule.

### E. Sell Rules (Checked on Every Live Tick — First Hit Closes Immediately)

| Priority | Exit Condition | Default Setting |
|---:|---|---|
| **1** | **Hard Stop Loss** | Gross PnL **`≤ -0.80%`** *(editable `SL%`)* |
| **2** | **Take Profit Ceiling** | **`0%` (uncapped)** — if set `> 0`, exits instantly on any tick `≥ TP%` & net `> 0` |
| **3** | **Armed Trailing Stop** | Arms at **`+0.50%`** gross → sells if price drops **`0.20%`** from peak (only when net `> 0`) |
| **4** | **Signal Reversal Exit** | **`SELL % ≥ 72%`** after holding `≥ 2 min` and net `> +0.03%` |
| **5** | **Time Stop** | Closes at **`15 minutes`** *(editable `Hold(m)`)* |

> **Why uncapped trailing beats tiny fixed TP:** In our strict `561,616`-bar test (`Dec 2025 – Dec 2026`), a fixed `+0.35%` TP with `-0.60%` SL **lost `-9.3%`** even with a `63.9%` win rate (one loss erased 3.75 wins after fees!). The **`+0.50% / 0.20%` trail + `-0.80%` SL** stayed positive across the year (`+6.7%`, `PF 1.27`, max DD `5.6%`) while limiting the Dec 4 crash to `-0.4%`.

---

## 3. Adaptive 23-Factor Prediction Engine

The dashboard calculates live **`BUY %`** and **`SELL %`** from a **historical probability base** (`data/regime_buckets.json`) plus transparent impacts from **23 live factors**:

- **Price / History (`18%`):** `TAO 1m Return` (mean-reversion / flush anchor)
- **Execution (`16%`):** `Move vs Fee Hurdle`, `Sweep Slippage ($200)`
- **Technical (`19%`):** `5m / 15m Momentum`, `RSI(14, 1m)`, `EMA 9/21 Gap`, `RVOL (20m)`
- **Microstructure (`33%`):** `Order Book L5/L20`, `Spread`, `Taker Buy % / CVD`, **`OFI (CKS Normalized)`**, **`Top-3-Tick Bid Depth`**, **`VPIN Toxicity`**
- **Cross-Asset & AI Sector (`16%`):** `BTC 1m Lead-Lag`, `BTC/ETH 24h Beta`, `RENDER / FET / NEAR` basket & RS
- **Derivatives (`12%`):** `Funding Rate (8h)`, `Basis & OI 15m Shift`, `Forced Liquidations (15m)`
- **News, Sentiment, On-Chain & Calendar (`14%`):** `TAO News Sentiment (48h RSS)` *(shock keywords flag `SHOCK RISK`)*, `Fear & Greed Index`, `V508 Daily Burn Rate`, `UTC Session Hour / Day of Week`

**Adaptive Regime Switching (`AUTO` / `7d` / `30d` / `90d` / `All`):**
- Automatically compares recent volatility and `1m` autocorrelation against the full **`Apr 2024 – Dec 2026`** baseline.
- Shifts to `7d` / `30d` when behavior drifts sharply (e.g., late Dec 2026 ran `-28%` to `-40%` quieter than lifetime average), and falls back to `90d` / `All` when rare extreme flushes lack enough samples in shorter windows.

---

## 4. Dataset Coverage (SQLite: `data/tao.db`)

| Symbol / Table | Timeframe | Coverage | Notes |
|---|---|---|---|
| `TAO_EARLY_USD` | `1d` | `2023-03-03` → `2024-04-11` (`406` rows) | First CEX listing era (MEXC composite) |
| `TAO_GATE_USDT` | `1d` | `2023-09-05` → `2024-04-12` (`221` rows) | Gate.io Spot API |
| `TAO_KUCOIN_USDT` | `1d` | `2023-12-20` → `2024-04-11` (`114` rows) | KuCoin Spot API |
| `TAOUSDT` | `1d` | `2024-04-11` → live (`990+` rows) | Binance Spot launch → present |
| **`TAOUSDT`** | **`1m`** | **`2024-04-11 12:00` → live (`1.42M+` rows)** | Every Binance minute + live WS |
| **`BTCUSDT`** | **`1m`** | **`2024-04-01` → live (`1.40M+` rows)** | Aligned lead-lag benchmark |
| `book_snapshots` | `15s` | Live continuous | Spread, L5/L20 imbalance, CVD |
| `derivatives_snapshots` | `30s` | Live continuous | Funding, mark/index basis, OI |
| `liquidations` | Live WS | Live continuous | `!forceOrder@arr` cascades |
| `market_events` | Seeded + Manual | `96+` verified events | 2021 genesis → Dec 2026 |
| `burn_history` | Daily | `10+` rows | V508 gross vs. burned vs. net TAO |
| `news_articles` | `5m` RSS | Live continuous | Google News TAO, Cointelegraph, Decrypt, Bittensor Blog |
| `predictions` & `paper_trades` | Live | Persistent SQLite | Full win/loss audit trail & CSV export |

*(Early live snapshot milestone: **28/100** predictions logged with **23/27 skips accurately saving fees**, and the first confirmed auto paper trade `AUTO_BUY_67%_CONF (0.6733 TAO)` closed **`+0.16%` net**.)*

---

## 5. Quick Start

Requires **Node.js ≥ 22.13** (built and verified on **Node `v24.18.0`** — zero `npm install` needed!).

```powershell
# Start dashboard + live collectors + mock trader
npm start

# Open in browser
# http://127.0.0.1:3030

# (Optional) Re-import CSV archives and refresh multi-window regime buckets
npm run import:history
```

### Environment Variables (`.ENV` or `.env` — gitignored!)
```env
BINANCE_API_KEY=<64-char Binance Spot API key>
BINANCE_API_SECRET=<64-char Binance Spot API secret>
PORT=3030
PAPER_START_USDT=1000
PAPER_FEE_RT=0.0015
PAPER_TP_PCT=0
PAPER_SL_PCT=0.8
PAPER_HOLD_MINUTES=15
FLUSH_THRESHOLD_PCT=-1.2
BTC_FLUSH_THRESHOLD_PCT=-0.5
```

> **Security Note:** Your `.ENV` is ignored by `.gitignore`. Keep **Withdrawals OFF** and **Internal Transfers OFF**, enable **IP restriction**, and only turn on **Spot Trading** after completing paper-mode validation. Live real-money order execution is **not** enabled in the current codebase — this app runs **read-only account sync + live paper/mock trading**.

---

## 6. Project Structure

```text
tradingbot/
├── package.json              # Scripts (start, dev, import:history)
├── public/index.html         # Single-file live dark dashboard (Canvas chart + SSE)
├── src/
│   ├── server.ts             # Native node:http API, SSE stream & CSV exports
│   ├── collector.ts          # Live WS streams, falling-knife gate & mock trader
│   ├── predictor.ts          # 23-factor Spot BUY%/SELL% & adaptive regime engine
│   ├── binance.ts            # Public REST + signed Spot account/permissions reader
│   ├── news.ts               # Free RSS news fetcher & headline sentiment scorer
│   ├── db.ts                 # node:sqlite schema, seeding, queries & busy_timeout
│   ├── env.ts                # Live .ENV loader
│   └── import_history.mjs    # Bulk CSV importer & 7d/30d/90d/All bucket builder
├── data/
│   ├── tao.db                # SQLite database (gitignored)
│   └── regime_buckets.json   # Precomputed multi-window empirical probabilities
└── research/
    ├── tao-reconciled-summary.md   # Master synthesis (Internal + ChatGPT + Gemini)
    ├── tao-all-factors.md          # Complete 89-factor taxonomy
    ├── tao-research.md             # Tokenomics, 12m backtest & microstructure audit
    ├── entry-exit-research.md      # 561K-bar entry × exit & trailing-stop study
    ├── deep-research-prompts.md    # Prompts used for external deep research
    └── external/                   # Full ChatGPT audit, Gemini report & TAO_rebound_lab
```

---

## 7. API Endpoints

- `GET /api/state` · `GET /api/stream` (SSE live push)
- `GET /api/candles?tf=1m|5m|15m|1h|1d&limit=140`
- `GET /api/events` · `POST /api/events`
- `GET /api/news` · `POST /api/news/refresh`
- `GET /api/predictions` · `POST /api/predict` · `POST /api/predict/config` · `POST /api/predict/clear`
- `POST /api/paper/buy` · `POST /api/paper/close` · `POST /api/paper/config` · `POST /api/paper/reset`
- `POST /api/account/recheck`
- `GET /api/export?table=candles|book|derivatives|liquidations|events|burns|news|predictions|paper_trades`

---

## Disclaimer
For research, analytics, and paper-trading simulation only. Crypto spot trading carries substantial risk of loss; past empirical statistics (even across 1.4M+ candles) do not guarantee future results.
