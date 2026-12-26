# Bittensor (TAO) — Comprehensive Research & Dataset Blueprint

**Last Updated:** 2026-12-26 (UTC ~13:57)
**Target Pair:** Binance Spot `TAOUSDT`
**Purpose:** Foundation for continuous data collection, historical event tagging, feature engineering, and prediction modeling before enabling automated Spot trading.

---

## 1. Live Market Snapshot (Verified via Public APIs, 2026-12-26)

| Metric | Value | Source |
|---|---|---|
| **TAO/USDT Spot Price** | `$179.10` (`+5.48%` 24h, VWAP `$174.31`) | Binance Spot API |
| **BTC/USDT Spot Price** | `$49,427.63` (`-0.68%` 24h) | Binance Spot API |
| **TAO/USDT Perp Funding Rate** | `+0.00267%` (nearly neutral) | Binance Futures API |
| **TAO/USDT Open Interest (Binance)** | `207,887.32 TAO` (~`$37.2M`) | Binance Futures API |
| **Crypto Fear & Greed Index** | `15` (*Extreme Fear*) | Alternative.me API |
| **Circulating Supply (approx.)** | `~11.73M TAO` / `21M` max cap | Search / Market Trackers |
| **Market Cap (approx.)** | `~$2.0B – $2.1B` | Search / Market Trackers |
| **Staking Ratio (approx.)** | `~64%` (~`7.5M TAO` staked/delegated) | Search / Market Trackers |
| **Distance from 2024 ATH (`~$758–$768`)** | `~-76%` | Historical comparison |

> **Why this snapshot matters:** TAO is rebounding roughly `+5.5%` on a day BTC is down `-0.7%`, with nearly flat funding and Extreme Fear sentiment (`15`). Notice we also confirmed that **Binance Spot, Binance Futures (OI/Funding), and Alternative.me Fear & Greed APIs are all reachable directly from this environment with HTTP 200 and no API keys required** for read-only collection.

---

## 2. Tokenomics & Supply Mechanics

- **Hard Cap:** `21,000,000 TAO` (Bitcoin-style scarcity).
- **Fair Launch:** No ICO, no pre-mine, no venture/team allocation.
- **Supply-Triggered Halving (not block-height fixed):**
  - Halvings trigger when **total issued supply** hits the midpoint of remaining unissued supply.
  - Because subnet registration fees/costs can be **recycled** back into the emission pool, higher recycling activity slows net issuance and pushes future halving dates out.
- **Emission Schedule:**
  - Genesis → 1st Halving (`0` → `10.5M` issued): `1.0 TAO/block` (`~7,200 TAO/day`, 12s block time)
  - **1st Halving (Dec 15, 2025):** `0.5 TAO/block` (`~3,600 TAO/day`, annual inflation roughly halved from ~25% to ~13%)
  - **V508 Upgrade Burn (mid-Dec 2026):** Liquidity pool tax/burn mechanism removes roughly `~1,000 TAO/day` from non-root subnet pools, lowering net daily issuance further to **`~2,600 TAO/day`** (~28% reduction from post-halving baseline)
  - 2nd Halving (est. `~2029` at `15.75M` issued): `0.25 TAO/block` (`~1,800 TAO/day`)
  - 3rd Halving (est. `~2033` at `18.375M` issued): `0.125 TAO/block` (`~900 TAO/day`)
- **Staking Lockup:** With ~64% of supply staked across validators/subnets, the liquid float on exchanges is comparatively thin — amplifying both rallies and sell-offs when demand or subnet exits shift quickly.
- **dTAO Alpha Tokens:** Each subnet has its own AMM pool and native *alpha* token (also 21M capped with independent localized halving curves).

---

## 3. Major Historical Events Timeline (2021–2026)

Every event below should be stored in a `market_events` table in our dataset so models and backtests can tag anomaly periods and study event impact (price return + volume spike + volatility expansion).

| Date | Event | Direction / Impact | Why It Mattered |
|---|---|---|---|
| **2021** | Mainnet Genesis (fair launch) | Structural baseline | No pre-mine/ICO; established Yuma Consensus & decentralized AI network |
| **May 14, 2023** | Mainnet Cycle Low (`~$30.83`) | Bear bottom | Early Finney-era liquidity bottom before AI narrative boom |
| **Mar 7 – Apr 11, 2024** | All-Time High (`~$757.60 – $767.68`) | Massive rally | Global AI boom + anticipation/arrival of tier-1 exchange listings |
| **Apr 11, 2024** | **Binance Spot Listing** (`TAO/USDT`, `BTC`, `FDUSD`, `TRY` w/ Seed Tag) | High volatility / liquidity expansion | Unlocked global retail/institutional Spot liquidity |
| **Jul 3, 2024** | **PyPI Supply-Chain Exploit (~32,000 TAO / ~$8M) & Mainnet Halt ("Safe Mode")** | Sharp negative shock | Compromised `bittensor` Python package 6.12.2 stole keys; network paused transfers until patched |
| **Mid-2024** | EVM compatibility & Grayscale Bittensor Trust (GTAO) + Coinbase Custody | Institutional/DeFi catalyst | Bridged traditional accredited investor access and DeFi tooling |
| **Feb 13, 2025** | **Dynamic TAO (dTAO) Upgrade** | Structural paradigm shift | Replaced centralized emission weights with market-driven subnet alpha AMM pools; drove rapid subnet growth (>100 subnets) |
| **2025 (Full Year)** | Broad Correction (`~$440` → lows `~$183`, close `~$221`) | Bearish macro/sector | Post-2024 hype digestion and broader altcoin weakness |
| **Dec 15, 2025** | **First TAO Halving** | Supply squeeze (long-term bullish, muted short-term) | Cut block emissions from `7,200` to `3,600 TAO/day` |
| **Apr 2026** | **Major Subnet Departure Crash (`>20%` drop)** | Sharp negative shock | Major subnets (e.g., Covenant AI / Templar) exited over governance/emission disputes |
| **Mid-Dec 2026** | **Runtime V508 Upgrade** | Supply bullish | Introduced ~1,000 TAO/day non-root pool burn (~2,600 net TAO/day) and stricter forced settlement for expired shorts |
| **Dec 17, 2026** | **Post-Quantum Cryptography Upgrade** | Narrative/security bullish | Validators & governance shifted to NIST ML-DSA-44/65; optional Falcon/ML-DSA wallets + emergency legacy-key freeze switch; highlighted by Grayscale |
| **2025–2026** | **Grayscale GTAO Spot ETF/ETP S-1 Filings & Amendments** | Institutional catalyst / overhang | Ongoing SEC conversion filings (NYSE Arca / BitGo / Coinbase custody) |

---

## 4. Complete Factor Taxonomy (What Drives TAO's Value)

For our dataset and future prediction model, we organize TAO's drivers into **6 measurable tiers**:

### Tier A — Price, Trend & Volatility (Direct from Binance Spot)
- OHLCV candles (`1m`, `5m`, `15m`, `1h`, `4h`, `1d`)
- Returns over multiple horizons (15m, 1h, 4h, 24h, 7d)
- Trend: EMA 9/21/50/200, MACD, ADX (trend strength), distance from ATH/rolling highs
- Momentum / Mean reversion: RSI (14), Stoch RSI, Bollinger Band width & %B, ROC
- Volatility & Stops: ATR (14), realized rolling volatility, high-low range ratio

### Tier B — Liquidity, Order Flow & Microstructure (Direct from Binance Spot)
- Volume & surge ratio (current volume vs. 20-period avg), quote volume (USDT)
- **Taker Buy Base Volume / Total Volume Ratio** (directly included in Binance klines! Crucial aggressor signal)
- Trade count & average trade size (`quote_volume / num_trades` — whale vs. retail proxy)
- Order book snapshot: bid-ask spread (bps), top-5 / top-20 **bid-vs-ask imbalance**, depth within ±0.5% / ±1.0% / ±2.0%

### Tier C — Derivatives & Positioning (Direct from Binance Futures — no key needed)
- **Perpetual Funding Rate** (`lastFundingRate` + historical funding): overheated longs (+) risk long flush; negative (−) signals crowded shorts / squeeze fuel
- **Mark vs. Index / Spot Basis**: futures premium or discount vs. spot price
- **Open Interest (OI)** & OI % change: rising price + rising OI = strong new longs; falling price + rising OI = aggressive shorts; OI drop = liquidation flush
- Long/Short Account Ratio & Taker Buy/Sell Ratio (Binance Futures data endpoints)

### Tier D — Crypto Market & AI Sector Context (Direct from Binance Spot + Free APIs)
- **BTC Correlation & Relative Strength:** `BTCUSDT` return, `TAO/BTC` ratio (`TAOBTC` or computed) — altcoins follow BTC strongly during risk-off drops
- **ETH / Market Beta:** `ETHUSDT` return as broader altcoin liquidity proxy
- **AI Crypto Sector Basket:** `FETUSDT`, `RENDERUSDT`, `NEARUSDT` returns & volume vs. TAO (is TAO leading the AI sector, lagging it, or moving on coin-specific news?)
- **Crypto Fear & Greed Index:** daily macro crypto sentiment (`0–100`)

### Tier E — Bittensor On-Chain / Protocol Fundamentals (Taostats API — optional free key)
- Staking ratio (% of issued supply staked) — liquid float tightening vs. unstaking waves
- Active subnets count & top subnet emission/inflow concentration (dTAO alpha pools)
- Net daily issuance / burn rate (post-V508 tracking)
- Validator/exchange inflows & outflows (large unstakes heading to exchanges often precede selling)

### Tier F — External Catalysts & Macro Events (Structured Event Log)
- **Traditional AI Equity Proxy:** `NVDA` (Nvidia) price/earnings — historical rolling 60-day correlation with AI tokens is roughly `0.2–0.3`, with sharp sentiment spikes on major AI news/earnings
- **Protocol Upgrades & Governance:** V508, dTAO changes, post-quantum transitions, subnet departures
- **Institutional / Regulatory News:** Grayscale `GTAO` S-1 filings/SEC decisions, exchange listings/tags
- **Macro Events:** FOMC rate decisions, CPI releases, major crypto security exploits

---

## 5. Dataset Schema & Collection Plan (SQLite First, CSV/Parquet Exportable)

Using **Node.js 24** + **TypeScript** + **SQLite** gives us a rock-solid, zero-config local dataset that grows continuously and can be exported to CSV/JSON anytime for backtesting or ML training.

### Proposed Tables
1. **`candles`** — `(symbol, timeframe, open_time, open, high, low, close, volume, quote_volume, trades_count, taker_buy_base_vol, taker_buy_quote_vol)`
   - Symbols: `TAOUSDT`, `TAOBTC`, `BTCUSDT`, `ETHUSDT`, `FETUSDT`, `RENDERUSDT`, `NEARUSDT`
   - Backfill history from Binance listing (`Apr 11, 2024` → today) for `1d`, `4h`, `1h` (and recent months for `15m`/`5m`)
2. **`ticker_snapshots`** — every 1 min: live price, bid/ask, spread bps, 24h change, 24h volume, order-book imbalance (top 5/20 levels), depth ±0.5%/±1%
3. **`derivatives_snapshots`** — every 5 min: Binance `TAOUSDT` funding rate, mark price, index price, basis %, open interest (TAO & USDT), long/short ratios
4. **`sentiment_snapshots`** — hourly/daily: Crypto Fear & Greed value + classification
5. **`onchain_snapshots`** *(Phase 2 / optional `TAOSTATS_API_KEY`)* — staking ratio, circulating/issued supply, active subnets, net emission/burn
6. **`market_events`** — seeded with the historical events timeline above + UI form to add new events/news manually as they happen
7. **`feature_rows`** — computed ML-ready snapshots aligning price, volume, order flow, funding/OI, BTC/AI-sector relative strength, sentiment, and **forward returns** (`ret_1h`, `ret_4h`, `ret_24h` for training/evaluation — strictly prevented from leaking into live signals!)
8. **`paper_trades` / `orders`** — *(Phase 2)* simulated/live Binance Spot orders, fees, slippage, PnL, and signal rationale

---

## 6. Key Risks & Trading Realities Specific to TAO

1. **High Volatility & Fat Tails:** 10%–20% single-day swings happen on subnet news, hacks, or AI narrative shifts. Position sizing and stop-losses (ATR-based) are mandatory.
2. **Thin Staked Float:** ~64% staked means lower exchange float — sudden inflows or major subnet exits move price fast.
3. **Seed/Volatility Tag & Fee Hurdle:** On Binance Spot, standard base fees are ~`0.1%` maker/taker (`0.2%` round trip, or `~0.15%` with BNB discount). Any prediction model must target moves meaningfully larger than fees + slippage.
4. **Regime Changes:** TAO in April 2024 (pre-dTAO, pre-halving, 7,200/day emission) behaves differently than TAO in late 2026 (post-dTAO, post-halving, V508 burn, ~2,600 net/day). Models should be validated with **walk-forward** time splits, not random shuffling.
5. **Security / API Hygiene:** Start strictly with **public data collection + paper trading** before adding Binance Spot trading API keys (always with withdrawal permissions **disabled** and IP whitelist enabled).

---

## 7. Build Phases (Simple Web Interface, No Chrome Extension)

1. **Phase 1 — Research & Continuous Dataset Collector (Next Step):**
   - Backfill historical Binance data (`TAOUSDT`, `TAOBTC`, `BTCUSDT`, `ETHUSDT`, `FETUSDT`, `RENDERUSDT`, `NEARUSDT`) from April 2024 → now.
   - Start live continuous polling/WebSocket collector (price, order book, funding, OI, Fear & Greed) saving every snapshot to SQLite.
   - Seed `market_events` with the historical timeline above.
2. **Phase 2 — Very Simple Web Interface:**
   - Clean, lightweight local dashboard showing: live TAO price & 24h delta, interactive price chart with historical event markers, live market factors (funding, OI, spread, order-book imbalance, Fear & Greed, BTC & AI sector comparison), dataset growth counter, and CSV/JSON export.
3. **Phase 3 — Multi-Factor Analysis & Prediction Baseline:**
   - Compute correlations/feature importance on our saved TAO dataset, build a transparent scoring/prediction engine, and backtest with realistic Binance fees & slippage.
4. **Phase 4 — Paper Trading → Real-Time Binance Spot Execution:**
   - Simulate buys/sells on live TAO prices first, then connect authenticated Binance Spot keys (`TAOUSDT` respecting live `PRICE_FILTER`, `LOT_SIZE`, and `NOTIONAL` filters from `/api/v3/exchangeInfo`).

---

## 8. 1–2 Minute Scalping Microstructure Research (Empirical Binance Findings)

Measured directly from live Binance Spot public APIs on `2026-12-26` (sample: last `1,000` × `1m` candles ≈ 16.7 hours + last `672` × `15m` candles = 7 days).

### A. Exchange Execution Constraints & Pair Comparison

| Pair | Tick Size | Bid / Ask | Spread (%) | 24h Quote Vol | 24h Trades | Viable for Scalping? |
|---|---|---|---|---|---|---|
| **`TAOUSDT`** | `$0.10` | `179.2 / 179.3` | **`0.0558%`** | **`$11.59M`** | **`73,293`** | **Yes (only deep USD pair)** |
| `TAOUSDC` | `$0.10` | `179.1 / 179.2` | `0.0558%` | `$1.57M` | `7,266` | Marginal |
| `TAOFDUSD` | `$0.10` | `179.4 / 179.7` | `0.1672%` | `$15,143` | `165` | No (illiquid; not in zero-fee promo) |
| `TAOTRY` | `1.00` | `9247 / 9255` | `0.0865%` | `24.8M TRY` | `1,289` | No (low trade count) |
| `TAOJPY` / `TAOIDR` / `TAOU` / `TAOUSD1` | coarse | wide | `0.12%–0.57%` | low | `2–190` | No |

- **Binance `TAOUSDT` Filters (live):**
  - `PRICE_FILTER`: `tickSize = $0.10` (1 tick ≈ `0.0558%` at `$179.30`)
  - `LOT_SIZE`: `minQty = 0.0001 TAO`, `stepSize = 0.0001 TAO`
  - `NOTIONAL`: `minNotional = $5.00 USDT`
- **Real Fee Hurdle (Regular VIP 0 User):**
  - Standard Spot fee: `0.10%` buy + `0.10%` sell = **`0.20%` round trip**
  - With BNB fee deduction (`25%` off): `0.075%` + `0.075%` = **`0.15%` round trip**
  - Market orders also pay ~1 tick spread (**`+0.056%`**) → total break-even hurdle = **`0.206%` (BNB)** to **`0.256%` (standard)** — or **`0.15%`** if both entry and exit execute as passive limit (maker) orders.

### B. Empirical Move Feasibility vs. Fee Hurdle (`1m` to `60m`)

| Horizon | Avg |Close-Open| | Avg Max Up (High-Open) | % Touching `≥ +0.20%` | % Touching `≥ +0.26%` | % Touching `≥ +0.40%` | % Touching `≥ +0.60%` | % Dropping `≥ -0.26%` |
|---|---|---|---|---|---|---|---|
| **1 min** | `0.094%` | `0.081%` | `10.7%` | **`6.0%`** | `2.2%` | `0.6%` | `4.7%` |
| **2 min** | `0.141%` | `0.131%` | `22.1%` | **`15.5%`** | `5.6%` | `2.1%` | `11.9%` |
| **3 min** | `0.175%` | `0.171%` | `31.5%` | `23.0%` | `10.2%` | `3.8%` | `18.3%` |
| **5 min** | `0.228%` | `0.238%` | `45.3%` | `36.0%` | `19.9%` | `7.8%` | `27.2%` |
| **10 min** | `0.332%` | `0.363%` | `61.1%` | `53.1%` | `36.7%` | `18.1%` | `40.5%` |
| **15 min** | `0.409%` | `0.460%` | `68.7%` | `61.5%` | `45.6%` | `28.7%` | `48.5%` |
| **30 min** | `0.599%` | `0.693%` | `79.8%` | `74.1%` | `63.4%` | `47.5%` | `60.1%` |
| **60 min** | `0.853%` | `1.068%` | `86.9%` | `83.1%` | `75.6%` | `65.0%` | `68.0%` |

- Average `1m` quote volume: **`$10,726 USDT`** across **`66 trades`** (`1m` avg full range = `0.150%`, median = `0.116%`).
- **Critical insight:** Blindly trading every 1m or 2m window on Binance Spot is mathematically unprofitable because **94.0% of 1m bars** and **84.5% of 2m bars** never even reach `+0.26%` upside. To profit on ultra-short holds, a bot MUST **either**:
  1. Trade **selectively** (only during volatility spikes, US-session hours, or order-flow bursts where expected move > fee hurdle), **and/or**
  2. Use **limit (maker) orders** + BNB fee discount (avoiding crossing the `0.056%` spread), **and/or**
  3. Allow **adaptive short holds (e.g., 2m–15m max)** instead of forced 1m exits when volatility is low.

### C. Measured Short-Term Signal Correlations (`1,000` × `1m` bars)

| Signal Relationship | Pearson `r` | Interpretation |
|---|---|---|
| `sameMinute` TAO return vs. BTC return | **`+0.3845`** | Strong real-time coupling with BTC |
| `next 1m` TAO return vs. `curr 1m` TAO return | **`-0.0568`** | Slight 1m **mean reversion** (fading tiny spikes) |
| `next 2m` TAO return vs. `curr 1m` TAO return | `-0.0246` | Weak mean reversion |
| `next 5m` TAO return vs. `curr 1m` TAO return | `-0.0117` | Near zero linearly |
| `next 2m` TAO return vs. `curr 1m` BTC return | **`+0.0428`** | Weak **BTC lead-lag** signal worth testing in nonlinear/ML models |
| `next 1m` TAO return vs. `curr 1m` taker buy ratio | `-0.0300` | Mild absorption/reversion on aggressive small-bar buys |
| `next 1m` TAO return vs. volume spike | `+0.0053` | Volume spike alone has no direction (needs price/imbalance pairing) |

*(Caveat: 16.7 hours is a small initial sample — we will recompute these across months of historical `data.binance.vision` `1m` data before drawing final conclusions!)*

### D. Best vs. Quietest Trading Hours (7-Day `15m` Data, UTC)

- **Highest volatility / volume (active scalping windows):**
  - `22:00 UTC` — `0.773%` avg 15m range (`$118.7K` vol)
  - `15:00 UTC` — `0.745%` avg 15m range (`$110.9K` vol)
  - `14:00 UTC` — `0.739%` avg 15m range (`$128.0K` vol — US market open)
  - `20:00 UTC` — `0.704%` avg 15m range (`$100.8K` vol — US close)
  - `13:00 UTC` — `0.698%` avg 15m range (`$143.5K` vol — highest volume, US pre-market)
- **Lowest volatility / volume (avoid scalping):**
  - `06:00 UTC` (`0.455%`, `$53.2K`), `19:00 UTC` (`0.455%`, `$58.4K`), `12:00 UTC` (`0.478%`), `18:00 UTC` (`0.494%`), `04:00 UTC` (`0.509%`).
- Overall 7-day average `15m` range: **`0.598%`**.

### E. High-Scale Training Data Available (Free)

- **`data.binance.vision`** hosts free monthly/daily archives of:
  - Spot `1m` klines: `https://data.binance.vision/data/spot/monthly/klines/TAOUSDT/1m/TAOUSDT-1m-YYYY-MM.zip`
  - Spot `aggTrades`: `https://data.binance.vision/data/spot/monthly/aggTrades/TAOUSDT/TAOUSDT-aggTrades-YYYY-MM.zip`
- Since Binance listed `TAOUSDT` on **April 11, 2024**, roughly **32+ months (~1.4 million `1m` candles)** of real historical training data can be downloaded directly without waiting months to collect it!

### F. Recommended Training Design for Short-Term Scalping

Instead of predicting raw next-minute price, train classifiers using **fee-adjusted Triple-Barrier / Horizon labels** on `1m`–`15m` data:
- **Label = `BUY` (1)** only if price hits `+takeProfit%` (covering `fees + spread + profit target`) *before* hitting `-stopLoss%` or `maxHoldMinutes` timeout.
- **Top features to engineer at 1m resolution:**
  - Multi-window returns & z-scores (`1m, 2m, 3m, 5m, 15m, 1h`)
  - **Taker buy/sell imbalance & volume delta** (rolling 1m/3m/5m)
  - **BTC 1m/2m/5m lead-lag return & taker delta** (`TAO` relative strength vs `BTC`)
  - **Live Order Book Imbalance (OFI)** (top 3, 5, 10, 20 bid vs. ask levels + spread bps) — *requires continuous live recording, not in klines!*
  - **Absorption flag** (high taker buy ratio + flat/falling price = hidden sell wall)
  - **Volatility regime & session encoding** (ATR 1m/5m, volume ratio vs. 20m avg, hour-of-day UTC sine/cosine)
  - **Context features** (5m funding rate, OI delta, Fear & Greed, AI peer moves `FET`/`RENDER`)
- **Validation rule:** Strictly **walk-forward** (train on past months, test on unseen future months) with **realistic fees (`0.15%–0.20%`) and spread (`0.056%`)** baked into every simulated trade — plus live **paper trading** using real-time Binance WebSocket order book updates.

---

## 9. Deep Historical Backtest — 12 Full Months (`525,600` × `1m` Bars)

Downloaded directly from `data.binance.vision` (`TAOUSDT` + `BTCUSDT`, **`2025-12-01` → `2026-11-30`**). Scripts saved in [analyze_1m.mjs](file:///t:/Bussiness/devinsol/tradingbot/research/analyze_1m.mjs) and [validate_12m.mjs](file:///t:/Bussiness/devinsol/tradingbot/research/validate_12m.mjs); raw results in `research/analysis_90d.json` and `research/analysis_12m.json`.

### A. Market Backdrop Across the Year
- `TAOUSDT` buy-and-hold dropped from **`$289.0` → `$183.3` (`-36.6%`)** across bull spikes (`Mar 2026: +67.3%`, `Sep 2026: +30.7%`), sharp crashes (`Dec 2025: -24.2%`, `Nov 2026: -22.6%`, `Oct 2026: -21.2%`, `Jun 2026: -20.9%`), and quiet chop (`Jul 2026: 0.085%` avg 1m range).
- **Peak vs. quiet hours (90d `131,040` bars, UTC):**
  - Most active: **`15:00` (`0.202%` / `$29.4K/m`), `14:00` (`0.199%` / `$27.8K/m`), `16:00`, `13:00` UTC** (US session overlap).
  - Quietest: **`10:00`, `05:00`, `23:00`, `04:00`, `06:00`, `07:00` UTC** (`~0.111%–0.117%`).
  - Quietest days: **Saturday (`0.116%`) & Sunday (`0.114%`)** vs. **Mon–Fri (`0.139%–0.153%`)**.

### B. Statistically Significant 12-Month Correlations (`n ≈ 525,600`)
| Relationship | Pearson `r` | `t`-stat | Meaning |
|---|---|---|---|
| `sameMinute` TAO vs. BTC | **`+0.5976`** | **`+540.37`** | Very strong real-time coupling |
| `next 1m` TAO vs. `curr 1m` TAO | **`-0.0272`** | **`-19.71`** | Real, persistent 1m **mean reversion** |
| `next 2m` TAO vs. `curr 1m` TAO | **`-0.0232`** | **`-16.85`** | Real 2m mean reversion |
| `next 5m` TAO vs. `curr 1m` TAO | **`-0.0215`** | **`-15.61`** | Real 5m mean reversion |
| `next 1m` TAO vs. `curr 1m` BTC | **`+0.0081`** | **`+5.86`** | Tiny but statistically real BTC lead-lag |
| `next 2m` TAO vs. `curr 1m` BTC | **`+0.0050`** | **`+3.65`** | Decays fast after 1–2m |

### C. What Failed Badly (90-Day Train vs. OOS — Zero Look-Ahead)
Every frequent classic indicator lost heavily after Binance Spot fees (`0.15%` BNB round-trip):
- **Momentum Chase (`Vol≥4x & TakerBuy≥0.70`, 2m):** `1,293` trades → `~0.00%` gross → **`-67.8%` (Sep–Oct), `-55.9%` (Nov)**
- **EMA 9/21 Cross + Vol≥2x (15m):** `458` trades → `-0.02% / 0.00%` gross → **`-39.7%` (Sep–Oct), `-21.8%` (Nov)**
- **RSI(14) < 20 Bounce (5m):** `225` trades → `~0.00%` gross → **`-21.5%` (Sep–Oct), `-10.5%` (Nov)**
- **RSI(14) < 25 US Session (10m):** `232` trades → `-0.01% / -0.10%` gross → **`-24.0%` (Sep–Oct), `-15.9%` (Nov)**

### D. What Actually Survived 12 Months After Fees (Extreme Panic-Flush Rebound)
Zero look-ahead (signal at close of bar `t`, enter at `open[t+1]`, non-overlapping trades). **Notice: 1–2m exits STILL lose to fees; 5–15m rebounds after rare extreme panic drops are what cleared fees in BOTH halves of the year!**

| Strategy | Trades/Yr | Gross Win% | Avg Gross | `t`-stat (Gross) | Net `0.15%` (BNB Limit) | 12m Net Total (`0.15%`) | Net `0.206%` (BNB Mkt) | H1 Gross | H2 Gross | Profitable Months (`0.15%`) | Max DD (`0.15%`) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `TAO 1m ≤ -0.8% (1m)` | 357 | 64.4% | `+0.061%` | 1.40 | `-0.089%` | `-28.0%` | `-0.145%` | `+0.089%` | `+0.023%` | 3/12 | — |
| `TAO 1m ≤ -0.8% (2m)` | 337 | 60.2% | `+0.074%` | 1.33 | `-0.076%` | `-24.0%` | `-0.132%` | `+0.116%` | `+0.012%` | 4/12 | — |
| `TAO 1m ≤ -1.0% (2m)` | 145 | 59.3% | `+0.050%` | 0.44 | `-0.100%` | `-14.7%` | `-0.156%` | `+0.104%` | `-0.014%` | 4/12 | — |
| **`TAO 1m ≤ -1.0% (5m)`** | 133 | 63.2% | `+0.213%` | 1.77 | **`+0.063%`** | **`+7.41%`** | `+0.007%` | `+0.277%` | `+0.136%` | 7/12 | — |
| **`TAO 1m ≤ -1.2% (5m)`** | 78 | 65.4% | **`+0.370%`** | **`2.34`** | **`+0.220%`** | **`+17.80%`** | **`+0.164%`** | `+0.497%` | `+0.197%` | **8/12** | `6.91%` |
| **`TAO 1m ≤ -1.2% (15m)`** | 72 | **68.1%** | **`+0.503%`** | **`2.58`** | **`+0.353%`** | **`+27.60%`** | **`+0.297%`** | `+0.629%` | `+0.345%` | **10/12** | `7.86%` |
| **`TAO 1m ≤ -1.5% (5m)`** | 35 | 65.7% | **`+0.724%`** | **`2.59`** | **`+0.574%`** | **`+21.62%`** | **`+0.518%`** | `+0.986%` | `+0.280%` | **7/10** | `3.86%` |
| **`TAO 1m ≤ -1.5% (15m)`** | 32 | **71.9%** | **`+0.790%`** | **`2.36`** | **`+0.640%`** | **`+21.97%`** | **`+0.584%`** | `+0.971%` | `+0.489%` | **8/10** | — |
| **`BTC 1m ≤ -0.5% (15m)`** | 117 | 59.0% | `+0.262%` | 1.87 | **`+0.112%`** | **`+12.52%`** | **`+0.056%`** | `+0.178%` | `+0.375%` | **9/12** | `9.16%` |
| `TAO z ≤ -7σ (5m)` | 158 | 62.7% | `+0.201%` | **2.90** | `+0.051%` | `+7.76%` | `-0.005%` | `+0.243%` | `+0.165%` | 7/12 | — |

### E. Important Execution & Statistical Caveats
1. **Why 1–2m exits fail while 5–15m exits succeed:** Even when `TAO` drops `-1.0%` in 1 minute, the bounce takes **several minutes** to absorb forced selling and clear the `0.15%–0.256%` fee+spread hurdle. Exiting strictly at 1–2m cuts the rebound too early and guarantees fee bleed.
2. **Adverse Selection on Passive Limit Buys:** Placing a limit buy `-0.15%` below close after a flush only filled **`54%`** of signals — and those fills were disproportionately drops that kept falling, which **hurt** average gross return (`+0.053%` vs. `+0.072%` market) even after saving the `0.056%` spread!
3. **Panic-Candle Slippage:** During a real `-1.2%` or `-1.5%` 1-minute liquidation candle, actual order-book spread widens temporarily — so **live paper trading** with real WebSocket bid/ask recording is mandatory to verify true fill prices vs. backtest `open[t+1]`.
4. **Multiple-Testing & Sample Size:** Testing ~28 variants inflates the apparent best `t`-stat; also `32–78` trades/year is a **low-frequency sniper strategy** (~3–6 trades/month), NOT a rapid-fire 1m bot. Before risking real funds, we should also validate on the remaining earlier history (`2024-04` → `2025-11`) and live order-book data.


