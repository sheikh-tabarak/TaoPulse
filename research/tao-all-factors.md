# Bittensor (TAO) — Exhaustive Master List of All Price & Trading Factors

**Last Updated:** 2026-12-26
**Target Pair:** Binance Spot `TAOUSDT`
**Legend — Horizon:** `Scalp` (sec–15m) · `Intraday` (15m–24h) · `Swing` (days–weeks) · `Macro` (months–years)
**Legend — Auto-Collectable:** `Free API` · `Free WS` · `Optional Key` · `Paid/Manual`

---

## 1. Execution & Microstructure Factors (`Scalp` — sec to 15m)

1. **Tick Size & Spread (`PRICE_FILTER`):** Binance `TAOUSDT` tick is `$0.10` (~`0.056%` at `$179`); widens sharply during volatility spikes/crashes. (`Free WS`)
2. **Order Book Depth (±0.1%, ±0.5%, ±1%, ±2%):** Available liquidity before moving price — thin books cause panic wicks and slippage. (`Free WS`)
3. **Order Book Imbalance (OBI / OFI):** Net bid vs. ask size changes across top 3, 5, 10, 20 levels (`Cont-Kukanov-Stoikov` short-horizon price pressure). (`Free WS`)
4. **Resting Whale Walls & Spoofing/Pulling:** Sudden large limit bids/asks appearing and cancelling before execution (distinguish real support/resistance from fake liquidity). (`Free WS`)
5. **Taker Buy vs. Taker Sell Volume Ratio:** Aggressive market buys hitting asks vs. market sells hitting bids (`aggTrades` & kline taker buy base/quote). (`Free WS / API`)
6. **Cumulative Volume Delta (CVD) & Divergence:** Running sum of `takerBuyVol - takerSellVol`; price flat + CVD rising = **limit-sell absorption** (and vice versa). (`Free WS`)
7. **Trade Size Distribution (Retail vs. Whale Prints):** Average quote size per trade (`quoteVol / trades`) and bursts of single trades `>$10K / $50K / $100K`. (`Free WS / API`)
8. **Trade Frequency / Tape Speed:** Trades per second/minute (dead tape = fee trap; burst = liquidation or breakout). (`Free WS`)
9. **Hidden / Iceberg Absorption:** Repeated market sells failing to break a price tick (strong floor signal right after a `-1.2%` flush). (`Free WS`)
10. **Exchange Fee Tier & Order Type Economics:** Regular `0.10%` vs. BNB `0.075%`, maker vs. taker, spread cost, and adverse selection on passive limits. (`Config`)
11. **Cross-Exchange Spot Lead-Lag & Price Basis:** Price/volume gap between Binance Spot `TAOUSDT`, Coinbase, OKX, Bybit, Kraken, Gate, KuCoin (`Binance` leads liquidity vs US flow on `Coinbase`). (`Free WS`)
12. **Binance API Latency & Slippage During Flushes:** Real order fill vs. signal price during rapid `-1%` candles. (`Measured Live`)

---

## 2. Technical Price, Trend & Volatility Factors (`Scalp` → `Swing`)

13. **Multi-Horizon Returns & Z-Scores:** `1m, 2m, 3m, 5m, 15m, 1h, 4h, 24h, 7d, 30d` returns normalized by rolling volatility. (`Free API`)
14. **Realized Volatility & Volatility Regimes:** Rolling std dev, ATR(14), Parkinson/Garman-Klass range volatility, Bollinger Band squeeze vs. expansion. (`Free API`)
15. **Autocorrelation / Mean Reversion State:** Empirical 12m fact — TAO exhibits significant negative 1m–5m autocorrelation (`t = -19.7`), especially during extreme panic flushes. (`Free API`)
16. **Trend Structure:** EMA/SMA stacks (`9/21/50/200`), ADX/DMI trend strength, higher-high/lower-low structure, VWAP & anchored VWAP. (`Free API`)
17. **Momentum & Exhaustion:** RSI(14), Stoch RSI, MACD histogram, ROC, candle wick-to-body ratio (long lower rejection wicks signal bounce). (`Free API`)
18. **Key Structural Price Levels:** Round psychological numbers (`$150, $175, $200, $250, $300`), prior day/week/month highs & lows, 2024 ATH (`~$758–$768`), post-halving lows, volume-profile POC/HVNs/LVNs. (`Free API`)
19. **Gap / Stop-Hunt Levels:** Clusters just below obvious swing lows where retail stops trigger forced flushes. (`Derived`)
20. **Volume Spikes & Relative Volume (RVOL):** Current volume divided by 20-bar or same-hour-of-day average. (`Free API`)

---

## 3. Derivatives & Leverage Positioning (`Scalp` → `Swing`)

21. **Perpetual Funding Rate (Binance, Bybit, OKX):** Positive = longs paying shorts (overheated long flush risk); negative = crowded shorts (short-squeeze fuel). (`Free API`)
22. **Funding Rate Trend & Cumulative Extreme:** Persistent extremes over 24–72h matter far more than a single 8h print. (`Free API`)
23. **Open Interest (OI) in TAO & USD:** Total open perp contracts; *price down + OI up* = fresh shorts; *price down + OI down* = long liquidation cascade (**prime flush-bounce condition**). (`Free API`)
24. **OI / Market Cap Ratio:** High ratio indicates fragile, over-leveraged market prone to violent wicks. (`Free API + Supply`)
25. **Spot vs. Perpetual Basis (Mark/Index − Spot):** Large perp premium = leveraged euphoria; large discount = panic forced selling. (`Free API`)
26. **Liquidation Cascades & Liquidation Heatmaps:** Long/short forced liquidations per minute/hour (especially Binance/Bybit/OKX). Often directly cause the `-1.2%` / `-1.5%` 1m flushes! (`Free WS` for Binance forceOrder / `Paid/Optional` for heatmaps)
27. **Long/Short Account Ratio & Top-Trader Ratio:** Retail vs. top-trader positioning skew. (`Free API` — Binance Futures data endpoints)
28. **Futures Taker Buy/Sell Ratio:** Aggressive perp flow often leads or amplifies spot moves. (`Free API`)
29. **Options / Skew (if listed on Deribit/Bybit/etc.):** Implied volatility and put/call skew when available. (`Manual/Optional`)

---

## 4. Tokenomics, Supply & Emission Mechanics (`Intraday` → `Macro`)

30. **Maximum Supply Cap (`21,000,000 TAO`) & Fair-Launch Status:** No ICO, no pre-mine, no VC cliff unlock schedule. (`Static/Verified`)
31. **Issued vs. Circulating vs. Burned vs. Recycled Supply:** Distinct accounting — recycled registration fees re-enter the emission pool and shift halving dates; burned tokens permanently reduce net supply. (`Optional Key — Taostats`)
32. **Halving Schedule (Supply-Triggered, NOT Block-Fixed):** First halving completed Dec 15, 2025 (`7,200` → `3,600 TAO/day`); next halving at `15.75M` issued (~2029 estimate). (`Optional Key`)
33. **Runtime V508 Daily Burn Mechanism:** Non-root subnet pool burn (~`1,000 TAO/day`), reducing net daily issuance to ~`2,600 TAO/day` (~28% cut). (`Optional Key / Manual`)
34. **Miner/Validator Emission Sell Pressure:** Dollar value of daily new TAO emitted (`dailyNetTAO × price`) that miners/validators may sell to cover GPU/server hosting costs! (`Derived`)
35. **Registration Cost & Recycling Rate:** High demand to register subnets/miners burns/recycles more TAO, temporarily tightening supply. (`Optional Key — Taostats`)
36. **Annualized Inflation Rate:** Effective supply growth rate after halving, burns, and recycling. (`Derived`)
37. **Subnet Alpha Token Economics (dTAO):** Each subnet has its own 21M-capped alpha token & AMM pool; heavy speculation or collapse in large alpha pools transmits directly into `TAO` liquidity. (`Optional Key — Taostats`)

---

## 5. On-Chain, Staking & Bittensor Protocol Health (`Intraday` → `Macro`)

38. **Staking Ratio (% of Supply Staked/Delegated):** Currently `~64%` (~`7.5M TAO`). Higher staking shrinks exchange float (amplifies rallies); sudden drops add sell pressure. (`Optional Key — Taostats`)
39. **Staking / Unstaking Velocity & Queue Flows:** Large rapid unstakes precede exchange deposits and selling by hours/days. (`Optional Key — Taostats`)
40. **Active Subnets Count & Subnet Quality:** Growth of real revenue-generating subnets vs. "zombie"/farming subnets. (`Optional Key — Taostats`)
41. **Emission Concentration & Top Subnet Health:** Risk of single large subnets dominating emissions or departing abruptly (e.g., **Apr 2026 subnet departure crash >20%**). (`Optional Key / Manual`)
42. **Root Network & Validator Weights / Decentralization:** Governance disputes over emission allocation, Yuma Consensus updates, and OpenTensor Foundation influence. (`Manual / News`)
43. **Exchange Inflows, Outflows & Exchange Reserves:** Large transfers from cold/validator wallets to Binance/Coinbase/Kraken wallets = imminent sell pressure; withdrawals = accumulation. (`Optional Key / Paid`)
44. **Whale Wallet Concentration & Top Holders:** Distribution of non-exchange liquid wallets (top 10 / top 100 holders) and movement of early Genesis/dormant wallets. (`Optional Key — Taostats`)
45. **Real On-Chain Revenue / External Demand for Subnet AI:** Paying enterprise/developer API usage vs. purely speculative token emissions (long-term valuation floor). (`Manual Research`)
46. **Active Addresses, Transaction Count & New Wallets:** Network adoption momentum. (`Optional Key — Taostats`)
47. **EVM Bridge / DeFi TVL & Wrapped TAO Liquidity:** Cross-chain liquidity and DeFi borrowing/lending leverage (`shorting` subnet alpha tokens!). (`Optional Key / DeFiLlama`)
48. **Lending / Short-Position Forced Settlements (V508):** Under V508, expired alpha short positions force-settle and burn TAO/alpha residuals. (`On-Chain / Manual`)
49. **Developer & GitHub Activity:** Commit frequency, PR velocity, `opentensor/bittensor` releases, subnet team shipping cadence. (`Free API — GitHub`)
50. **Protocol Upgrades & Technical Milestones:** dTAO (Feb 2025), V508 (Dec 2026), Post-Quantum ML-DSA/Falcon transition (Dec 17, 2026), emergency legacy-key freeze switch, scaling/latency upgrades. (`Manual / News`)

---

## 6. Institutional, Exchange & Regulatory Catalysts (`Intraday` → `Macro`)

51. **Grayscale Bittensor Trust (`GTAO`) & Spot ETF/ETP Filings:** S-1 filings/amendments, SEC comment/approval/delay dates, trust premium/discount to NAV, inflows/outflows, custody (Coinbase Custody / BitGo). (`Manual / SEC EDGAR`)
52. **Other ETPs / Corporate Treasuries / VC Allocations:** European ETPs, publicly traded companies holding TAO on balance sheet, large fund allocations. (`Manual / News`)
53. **Exchange Listings, Delistings & Tags:** Binance Seed Tag / Monitoring Tag changes, new tier-1 listings (Upbit KRW, Coinbase, Robinhood, etc.), margin/futures collateral changes. (`Manual / News`)
54. **Binance Spot / Margin Pair Mechanics:** Liquidity depth shifts across `TAOUSDT`, `TAOUSDC`, `TAOFDUSD`, `TAOTRY`, and borrowing rates on Binance Margin. (`Free API`)
55. **Global Crypto & AI Regulation:** SEC/CFTC commodity vs. security framing, US/EU AI Act, compute export controls, privacy/decentralized AI compliance. (`Manual / News`)
56. **Tax-Loss Harvesting & Quarter/Year-End Rebalancing:** Especially relevant right now in **late December**! (`Calendar`)

---

## 7. Security, Trust & Tail-Risk Factors (`Sudden Shocks`)

57. **Protocol / Supply-Chain Exploits:** E.g., July 3, 2024 PyPI `bittensor` 6.12.2 hack (~32,000 TAO / ~$8M) & mainnet "safe mode" halt. (`News / Alert`)
58. **Subnet / Alpha-Pool Hacks & Rug Pulls:** Compromised subnet validators, exploits draining AMM pools. (`News / On-Chain`)
59. **Validator / Key-Migration / Quantum-Upgrade Risks:** User confusion, phishing wallets, or legacy-key vulnerabilities. (`News`)
60. **Subnet Team Departures & Public Drama:** High-profile founders exiting Bittensor (e.g., Apr 2026 Covenant AI / Templar). (`Social / News`)
61. **Exchange Outages, API Downtime & Stablecoin Depegs:** Binance maintenance windows, USDT/USDC depeg risk. (`Exchange Status API`)
62. **Competitor Threats:** Decentralized AI rivals (`Render`, `FET/ASI`, `Akash`, `NEAR`, `Virtuals`, `Grass`, `Sentient`, `Io.net`) or open-weights AI giants (OpenAI/Meta/DeepSeek/Google) reducing Bittensor's perceived moat. (`News / Market Data`)

---

## 8. Crypto Market & AI Sector Correlations (`Scalp` → `Macro`)

63. **Bitcoin (`BTCUSDT`) Real-Time Price & Returns:** Proven `r = +0.60` (`t = +540`) same-minute coupling + statistically real 1m–2m lead-lag! (`Free WS / API`)
64. **Bitcoin Dominance (`BTC.D`) & `ETH/BTC`:** Rising BTC.D drains altcoins like TAO; falling BTC.D fuels altcoin rotations. (`Free API`)
65. **TAO Relative Strength (`TAO/BTC` & `TAO/ETH`):** Shows whether money is flowing *specifically into TAO* vs. just riding BTC beta. (`Free API`)
66. **AI Crypto Sector Basket:** `FETUSDT`, `RENDERUSDT`, `NEARUSDT`, `WLDUSDT`, `ARKMUSDT`, `VIRTUALUSDT` returns/volume vs. TAO (is TAO leading or lagging its peer group?). (`Free API`)
67. **Total Crypto Market Cap (`TOTAL`, `TOTAL2`, `TOTAL3`):** Overall altcoin risk appetite. (`Free API / Aggregator`)
68. **Stablecoin Supply & Exchange Inflows (`USDT`, `USDC` market cap):** Fresh dry powder entering crypto vs. capital leaving. (`Free API — DeFiLlama`)

---

## 9. Traditional Markets, Equities & Macro Factors (`Intraday` → `Macro`)

69. **`NVDA` (Nvidia) Stock Price, Earnings & Guidance:** Rolling ~`0.2–0.3` correlation with AI tokens; earnings beats/misses & Jensen Huang comments spark sharp TAO sentiment swings. (`Free/Delayed API`)
70. **US Tech & AI Equities (`QQQ`/`NDX`, `AMD`, `MSFT`, `META`, `GOOGL`, `SMH`, `TSM`):** Risk-on/risk-off correlation during US market hours (14:30–21:00 UTC). (`Free/Delayed API`)
71. **Major AI Industry Announcements:** Frontier model drops (OpenAI, Google, Anthropic, Meta, DeepSeek), AI capex surges/slowdowns, open-source breakthroughs. (`News`)
72. **US Federal Reserve & Interest Rates (FOMC, Dot Plot, Powell speeches):** Rate cuts / QE = bullish high-beta altcoins; hawkish surprise = dump. (`Macro Calendar`)
73. **Inflation & Labor Releases (CPI, PPI, PCE, NFP, GDP):** Exact 13:30 UTC / 12:30 UTC event spikes cause extreme 1m wicks! **Pause naive bots or widen stops during releases.** (`Macro Calendar`)
74. **US Dollar Index (`DXY`) & US 10Y Treasury Yield (`US10Y`):** Strong inverse liquidity driver for crypto. (`Free/Delayed API`)
75. **Global Liquidity (M2 Money Supply, Fed Balance Sheet, TGA, RRP):** Long-cycle crypto valuation tide. (`FRED Free API`)
76. **Geopolitical Shocks & Energy/Chip Export Controls:** Wars, tariffs, Taiwan/semiconductor export bans. (`News`)

---

## 10. Sentiment, Narrative & Social Factors (`Intraday` → `Swing`)

77. **Crypto Fear & Greed Index (`0–100`):** Currently `15` (*Extreme Fear*) — useful contrarian regime indicator. (`Free API — Alternative.me`)
78. **X (Twitter) Mention Volume, Sentiment & Velocity:** Bittensor community, key researchers, subnet founders, Crypto Twitter influencers. (`Paid/Manual`)
79. **Google Search Trends ("Bittensor", "TAO crypto"):** Retail FOMO / capitulation gauge. (`Manual / PyTrends`)
80. **Reddit / Discord / Telegram Activity & Subnet Sentiment:** Early warning for governance drama, hacks, or breakout subnets. (`Manual / Optional`)
81. **News Sentiment & Headline Shock Speed:** Automated scoring of breaking headlines mentioning `Bittensor`, `TAO`, `Opentensor`, `Grayscale GTAO`, `subnet`, `dTAO`. (`Optional API / Manual`)
82. **Narrative Cycle Position:** Is "Decentralized AI" currently the hot rotating crypto narrative (like Q1 2024) or out of favor (vs. memes/L1s/RWA/DeFi)? (`Manual / Sector RS`)

---

## 11. Calendar, Time & Structural Effects (`Scalp` → `Swing`)

83. **Hour-of-Day (UTC) Volatility Cycle:** Proven 90d data — **`13:00–16:00 UTC` (US overlap)** has ~`1.8x` the 1m volatility and `2.3x` the volume of **`04:00–10:00 UTC`**. (`Derived from Timestamp`)
84. **Day-of-Week Effect:** Proven 90d data — **Mon–Fri (`0.139%–0.153%`/1m)** vs. **Sat–Sun (`0.114%–0.116%`/1m)** — lower weekend liquidity creates thinner flash wicks. (`Derived from Timestamp`)
85. **Funding Settlement Timestamps (`00:00`, `08:00`, `16:00 UTC`):** Micro volatility & basis resets right around Binance funding payouts. (`Derived from Timestamp`)
86. **Monthly / Quarterly Options Expiry (Last Friday of Month):** BTC/ETH expiries trigger cross-market squeezes. (`Calendar`)
87. **US Stock Market Open/Close (`14:30` & `21:00 UTC` EST / `13:30` & `20:00 UTC` EDT):** Matches our empirically measured peak `TAOUSDT` volatility hours! (`Calendar`)
88. **Regional Trading Sessions (Asia / Europe / US):** Distinct flow character (US leads ETF/NVDA reaction, Asia leads altcoin momentum). (`Calendar`)
89. **Holiday Low-Liquidity Periods (e.g., Dec 24 – Jan 2):** Thin books exaggerate both pumps and `-1.5%` liquidation candles! (`Calendar`)

---

## Summary: What Our Bot Will Collect Automatically vs. Research Manually

| Priority | Category | Automated Data Feed |
|---|---|---|
| **P0 (Now — Live)** | Microstructure + Spot + BTC + AI Peers + Derivatives + Sentiment | Binance Spot WS (`TAOUSDT` trades, bookTicker, depth20, klines), Binance Spot REST (`BTCUSDT`, `ETHUSDT`, `FETUSDT`, `RENDERUSDT`, `NEARUSDT`), Binance Futures (`fundingRate`, `openInterest`, `forceOrder` liquidations, `long/short ratio`), Alternative.me Fear & Greed |
| **P1 (Optional Free Key)** | Bittensor On-Chain & dTAO Subnets | Taostats API (`staking ratio`, `subnets`, `emissions/burns`, `validator flows`), GitHub API (`opentensor/bittensor`) |
| **P2 (Free/Delayed)** | Macro & Equities | `NVDA`, `QQQ`, `DXY`, `US10Y`, `DeFiLlama` stablecoin supply, FOMC/CPI calendar |
| **P3 (Human / AI Deep Research)** | Events, Governance, Institutional, Narrative | `market_events` table fed by the ChatGPT / Gemini Deep Research prompts in [deep-research-prompts.md](file:///t:/Bussiness/devinsol/tradingbot/research/deep-research-prompts.md) |
