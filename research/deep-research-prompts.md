# Deep Research Prompts for ChatGPT Premium & Gemini Premium

Use **Deep Research mode** on both ChatGPT and Gemini. Paste the results back into this chat (or save them in `research/external/`) so I can cross-check, deduplicate, and merge verified facts & event dates directly into our TAO dataset (`market_events` table & feature pipeline).

> **Tip:** Run Prompt 1 in **ChatGPT Deep Research** (strong at structured tables, dates, quant/macro citations) and Prompt 2 in **Gemini Deep Research** (strong at wide web/ecosystem/documentation/technical synthesis). Optionally run Prompt 3 in whichever you prefer for short-term quant strategy research!

---

## Prompt 1 — For ChatGPT Deep Research (Historical Events, Price Impact & Institutional/Macro Audit)

```text
You are a senior quantitative crypto researcher. Conduct a comprehensive, source-cited historical and market-structure audit of Bittensor (TAO) from its 2021 genesis through December 2026. Do NOT guess or fabricate dates, numbers, or events—verify every single item against primary/credible sources (official Bittensor docs, OpenTensor announcements, SEC EDGAR filings, Binance announcements, Taostats, CoinGecko/CoinMarketCap, major crypto news outlets). If something is uncertain or unverified, explicitly mark it "UNVERIFIED".

Deliver the following 6 sections in exact structured format:

### 1. Complete Historical Event Table (CSV-ready Markdown Table)
List EVERY major event that moved TAO's price by >= 8% OR structurally changed its supply, demand, security, liquidity, or governance (2021–Dec 2026). Aim for 25–45 events covering:
- Genesis, Kusanagi, Nakamoto, Finney milestones
- All major exchange listings/delistings (Binance, OKX, Coinbase, Upbit, Bybit, Kraken, etc.) and tags (Seed Tag, etc.)
- Security exploits, hacks, PyPI July 2024 exploit, mainnet halts, subnet hacks/rug pulls
- Major protocol upgrades (dTAO Feb 2025, EVM bridge, first halving Dec 2025, V508 burn Dec 2026, post-quantum upgrade Dec 2026, major runtime patches)
- High-profile subnet launches, breakthroughs, or departures/governance crises (e.g., April 2026 departures)
- Institutional milestones (Grayscale GTAO launch, Coinbase Custody/BitGo changes, SEC S-1 filings & amendments, European ETPs, major corporate treasuries/VC funds)
- Major macro/AI events that sharply moved TAO (e.g., Nvidia earnings shocks, DeepSeek shock, ChatGPT/AI boom peaks, major BTC liquidation days)

Columns required:
| date_utc | category (LISTING/UPGRADE/SECURITY/GOVERNANCE/INSTITUTIONAL/SUPPLY/SUBNET/MACRO_AI) | event_title | summary | estimated_direction (BULLISH/BEARISH/MIXED) | reported_price_move | source_url | confidence (HIGH/MEDIUM/LOW) |

### 2. Tokenomics, Recycling, Burns & Supply Shock Math (as of late 2026)
Exact verified figures for:
- Total issued, circulating, permanently burned, and recycled TAO
- Exact first halving date/block, current emission per block/day
- Exact mechanics of V508 burn (what triggers it, exact daily burn estimate, net daily emission)
- Historical staking ratio range (2023–2026) and typical unstaking lock/delay times
- How dTAO alpha pools lock/release TAO and whether alpha shorting creates liquidation cascades

### 3. Grayscale GTAO & Institutional / Regulatory Status (as of Dec 2026)
- Complete timeline of Grayscale Bittensor Trust (GTAO) from launch through latest SEC S-1 / NYSE Arca filings and any approval/delay deadlines
- All other ETPs, trusts, funds, or publicly traded companies holding significant TAO
- Regulatory risks (SEC/CFTC commodity vs security status, decentralized AI regulatory scrutiny)

### 4. Exchange Liquidity, Reserves & Historical Flash-Crash Anatomy
- Which exchanges drive the majority of TAO spot & perpetual volume (Binance, Bybit, OKX, Coinbase, Upbit, etc.)
- Any known major liquidation cascades or flash crashes in TAOUSDT (exact dates if reported)
- Known whale/insider/foundation wallet concentration or selling controversies

### 5. Quantitative Relationships & Academic/Research Evidence
- Reported historical correlations between TAO and: BTC, ETH, AI tokens (FET, RENDER, NEAR), NVDA, QQQ/Nasdaq, DXY
- Any published analyses of TAO's fee/revenue fundamentals vs speculation
- Major dates in 2027 (known upcoming upgrades, ETF deadlines, unlock/governance events, halving trajectory)

### 6. Top 10 Blind Spots / Factors Traders Commonly Miss About TAO
Be specific, concrete, and non-generic. Include direct source URLs for every factual claim.
```

---

## Prompt 2 — For Gemini Deep Research (Bittensor Ecosystem, dTAO Subnets, On-Chain Metrics & Competitor Analysis)

```text
Perform an exhaustive, evidence-backed deep research report on the Bittensor (TAO) ecosystem, its Dynamic TAO (dTAO) mechanics, on-chain health indicators, data APIs, and competitive landscape as of December 2026. Verify every fact with citations and direct links; mark anything unavailable or uncertain explicitly.

Cover these 6 sections thoroughly:

### 1. Dynamic TAO (dTAO) & Subnet-to-TAO Price Mechanics
Explain mathematically and practically how subnet activity drives TAO's spot price:
- How TAO flows into and out of subnet alpha AMM pools
- What causes sudden TAO selling pressure from subnet alpha crashes, validator take-rate changes, or subnet deregulation/departures
- Top 10–15 most economically significant subnets as of late 2026 (what they do, real external revenue/usage if verified, controversies, concentration risk)
- How subnet registration burn vs recycling affects liquid TAO supply
- Exact impact of Runtime V508 (forced settlement of expired short positions + pool burns) on volatility and price

### 2. Best Free & Low-Cost Data Sources / APIs for Tracking TAO On-Chain Fundamentals
List exact APIs, docs URLs, rate limits, free-tier quotas, and specific endpoints for:
- Taostats API (staking ratio, subnet pool prices, validator flows, emission/burn, alpha positions, exchange inflows)
- Bittensor Subtensor public RPC/archive nodes (what can be queried directly via WebSocket/JSON-RPC for free in Node.js/TypeScript!)
- Exchange inflow/outflow tracking & whale wallet alerts for Bittensor (free vs paid options)
- Free AI sector / macro / liquidation data APIs relevant to TAO

### 3. Real Fundamentals vs. Narrative: Where Does TAO Actually Get Value?
- Evidence of genuine paid enterprise/developer revenue across Bittensor subnets (with real numbers where publicly reported)
- Criticisms of Bittensor (emission farming, centralization/root validator influence, insider allegations, competition from centralized & open-weights AI like DeepSeek/Meta/OpenAI)
- Upcoming 2027 technical roadmap & potential bullish or bearish catalysts

### 4. Detailed Security, Governance & Post-Quantum Risk Review
- Post-mortem summary of all notable Bittensor incidents (July 2024 PyPI exploit, any subnet exploits, April 2026 subnet departures, any outages)
- Technical breakdown of the December 2026 Post-Quantum upgrade (ML-DSA-44/65, Falcon, legacy-key emergency freeze switch) and what risks or market impacts remain
- Governance centralization risks (OpenTensor Foundation, Triumvirate/Senate, root keys)

### 5. Competitive Landscape Comparison (as of late 2026)
Compare TAO directly against FET (ASI), RENDER, NEAR, Akash (AKT), Grass, Virtuals, and emerging decentralized AI networks on: market cap/liquidity, token emission/inflation, real adoption/revenue, and narrative momentum.

### 6. Actionable On-Chain Signals That Precede Major TAO Moves
Identify the specific observable on-chain / subnet / governance warning signs that historically preceded big rallies or crashes in TAO, and how an automated TypeScript monitoring bot could detect them early.
```

---

## Prompt 3 — Optional Bonus Prompt (For Either Model: Short-Term Crypto Scalping & ML Research)

```text
I am building a real-time TypeScript/Node.js Binance Spot trading bot for TAOUSDT (tick size $0.10 = 0.056%, regular fees 0.10% or 0.075% with BNB per side, average 1m range ~0.136%, ~$17K/min average volume). Empirical backtesting across 525,600 real 1m candles (Dec 2025–Nov 2026) showed:
- All frequent 1m/2m indicators (RSI, EMA cross, volume breakout) lose heavily after fees.
- TAO has significant 1m–5m negative autocorrelation (r = -0.0272, t = -19.71) and BTC 1m lead-lag (r = +0.0081, t = +5.86).
- Extreme 1m panic flushes (TAO 1m <= -1.2% held 5–15m) survived all 12 months net of fees (+0.35%/trade avg net at 0.15% fees, 72 trades/yr, 68.1% gross win rate, 10/12 profitable months).
- Passive limit buys (-0.15% below close after flushes) suffered adverse selection (only 54% filled, lowering gross returns).

Using peer-reviewed market microstructure papers and real quant prop-trading practice, analyze:
1. Best features to distinguish a "real liquidation flush that bounces" vs. a "fundamental crash that keeps dumping" (using live WebSocket L2 order book depth, aggTrades/CVD, Binance Futures liquidations, open interest drop, funding rate, and BTC behavior).
2. Optimal execution & exit logic for spot panic-rebound strategies (immediate taker vs. staged entries, dynamic trailing TP vs. fixed barrier vs. time stop, slippage caps, circuit breakers).
3. Which ML architectures and labeling methods (e.g., LightGBM/CatBoost with triple-barrier labels, meta-labeling, isotonic calibration) work best on LOW-frequency (~50–300 events/year) extreme-event datasets without overfitting.
4. How to combine a sniper panic-rebound strategy with higher-frequency intraday regimes (5m–1h) so capital isn't idle 99% of the time without bleeding fees.
5. Specific traps/biases in backtesting crypto 1m flush-rebound strategies (survivorship, adverse selection, queue position, panic spread widening, multiple testing, regime shifts) and exact ways to eliminate them.

Cite relevant papers/frameworks (e.g., Cont-Kukanov-Stoikov OFI, López de Prado triple-barrier & meta-labeling, Avellaneda-Stoikov, Kyle's lambda, VPIN) with concrete mathematical definitions we can implement in TypeScript.
```

---

## How to Bring Results Back
When ChatGPT or Gemini finishes:
1. Paste each output here (or save them as `research/external/chatgpt-audit.md` and `research/external/gemini-ecosystem.md`).
2. I will **verify & deduplicate** the event dates, merge the verified events into our `market_events` seed file, update our factor/feature list, and use any validated APIs (like Taostats or Subtensor RPC) in the collector.
