# Bittensor (TAO) — Reconciled Master Synthesis (Internal + ChatGPT + Gemini)

**Last Updated:** 2026-12-26
**Sources Merged:**
- Internal Binance 1m historical research (`525,600` bars, Dec 2025 – Nov 2026): [tao-research.md](file:///t:/Bussiness/devinsol/tradingbot/research/tao-research.md)
- ChatGPT Deep Research Audit + CSV Data Package (96 events, 988 daily Binance bars, 198 runtime enactments, stress 5m bars): [TAO_audit.md](file:///t:/Bussiness/devinsol/tradingbot/research/external/chatgpt-audit/TAO_audit.md)
- Gemini Deep Research Ecosystem Report (dTAO math, top 15 subnets, Subtensor RPC, PQ & V508/V509, competitors): [gemini-ecosystem.md](file:///t:/Bussiness/devinsol/tradingbot/research/external/gemini-ecosystem.md)

---

## 1. Critical Corrections & Gotchas Caught by Cross-Checking

1. **Binance `TAO/BTC` spot pair was DELISTED on Oct 30, 2026 (`03:00 UTC`).**
   - *Collector action:* Do **NOT** poll `TAOBTC`. Compute synthetic `TAO/BTC = TAOUSDT / BTCUSDT` instead.
2. **Binance removed TAO's Seed Tag on Jul 9, 2025.** *(Updates earlier note.)*
3. **Taostats retired legacy `/api/*` endpoints on Nov 9, 2026.**
   - *Collector action:* Use `https://api.taostats.io/v1/...` with `Authorization: <KEY>` (**no `Bearer ` prefix**).
4. **Exact Runtime Timeline (late Dec 2026 goes beyond V508!):**
   - `2026-12-16` — **V508** (block `9,737,441` / tax `9,737,501`): Pool Liquidity Tax (`18%`/yr setting → **`1,041.62 TAO/day`** 7d avg burn, `1,055.87` on Dec 25 → **`2,544.13` net TAO/day** vs `3,600` gross) + immediate forced short-default settlement & residual burn.
   - `2026-12-17` — **V500** Post-Quantum Consensus (`ML-DSA-44` live signing; emergency legacy-key freeze switch; ZK recovery bottleneck capped at **4 migrations/block = 28,800/day**).
   - `2026-12-18` — **V509 / V600**: Credited-flow accounting & size-adjusted ranks (note: flow-ranking gate was **OFF** at Dec 21 check!).
   - `2026-12-21` — **V601**: Locked-alpha collateral + native tx fees routed to block authors.
   - `2026-12-22` — **V602** (block `9,781,145`): Direct redemption of realized root basket beta into free TAO.
5. **Supply Definition Reconciliation (Why Different Sites Disagree):**
   - Explorer (`bittensor.ai`, block `9,807,279`): `11,872,570` total issuance = `4,209,788` unstaked + `5,800,060` root stake (`10,009,848` "account circulating") + `1,840,140` subnet pool reserves + `22,581` protocol accounts.
   - CoinGecko: `~11.73M` circulating (different methodology).
   - **Critical modeling rule:** Permanent **burns** reduce outstanding supply *without* slowing the `TotalIssuance` halving counter; **recycling** slows the halving counter. Also flag historical **recounts** (`Runtime 146: -943K TAO`, `Runtime 290: +387K TAO`, `Sep 15, 2026: +172K TAO root shortfall fix`) so models never mistake accounting repairs for whale dumps/burns!
6. **Institutional / GTAO Warning:**
   - As of Dec 24, 2026, Grayscale `GTAO` is **still an OTC trust** (no binding SEC conversion deadline), trading at `$4.99` vs `$3.15` NAV (**`+58.41%` premium** — premium collapse alone could drop GTAO `-36.9%` with TAO flat!).
   - Corporate treasuries on aggregators can be stale (e.g., CoinGecko still showed sold Safello corporate TAO). Always trust primary filings (`TAO Synergies ~84,855 TAO`, `xTAO ~63,242 TAO`, `TaoWeave ~12,519 TAO`).
7. **Peer Liquidity Reality Check:**
   - On Dec 26, CoinGecko showed `KuCoin USDT ($14.8M)`, `Binance USDT ($11.9M)`, `Coinbase USD ($5.8M, deeper 2% bid book: $697K vs Binance $405K!)`, `Kraken USD ($4.8M)`, `OKX USDT ($4.4M)`.
   - On **perpetuals**, **Binance dominates** (`$62–$76M`/day; `5.7×` spot turnover over the last 30 days on Binance!).

---

## 2. Verified Cross-Asset Correlations (988 Binance Days + 525,600 1m Bars)

| Peer | Daily `r` (Apr 2024–Dec 2026, `n=988`) | Daily `r` (Last 90d) | 1m `r` (12m `n=525,600`) |
|---|---:|---:|---:|
| **`RENDER`** | **`0.716`** (`n=882`) | **`0.780`** | — *(to collect)* |
| **`ETH`** | **`0.659`** | **`0.784`** | — *(to collect)* |
| **`BTC`** | **`0.644`** | **`0.697`** | **`0.598`** (`t = 540`) |
| **`FET`** | **`0.631`** | **`0.764`** | — *(to collect)* |
| **`NEAR`** | **`0.608`** | **`0.659`** | — *(to collect)* |
| `NVDA` / `QQQ` / `DXY` | Small 19d macro check: `0.52 / 0.51 / -0.08` (ex-Dec 4: `0.36 / 0.37 / -0.40`) — *too tiny for stable hedge ratio* | — | — |

---

## 3. Historical Flash-Crash Stress Anatomy (Why Stops & Slippage Models Matter)

From ChatGPT's reconciled 5m Binance Spot vs. Perpetual stress dataset (`stress_summary.csv`):

| Date (UTC) | Low Bar | Spot Intraday Low (vs Open) | Perp Intraday Low (vs Open) | Spot Daily Close | Cause |
|---|---|---:|---:|---:|---|
| `2024-07-02` | `20:15` | `$236.00` (`-14.55%`) | `$236.15` (`-14.52%`) | `-12.45%` | PyPI exploit & safe-mode halt |
| `2024-08-05` | `06:40` | `$163.70` (`-24.80%`) | `$163.38` (`-24.90%`) | **`+5.14%`** | Global risk-off flush & rebound |
| `2024-12-09` | `21:05` | **`$385.00` (`-46.00%`)** | `$496.67` (`-30.37%`) | `-16.16%` | `$1.5B+` market liq (**huge spot wick!**) |
| `2025-02-03` | `02:05` | `$236.10` (`-32.70%`) | `$234.59` (`-33.08%`) | **`+13.83%`** | `$2.2B+` tariff shock & V-bounce |
| `2025-10-10` | `21:20` | **`$140.00` (`-59.67%`)** | **`$130.54` (`-62.37%`)** | `-16.25%` | `$19B+` crypto leverage unwind |
| `2026-04-10` | `05:05` | `$248.90` (`-18.45%`) | `$248.68` (`-18.43%`) | `-15.54%` | Covenant AI exit (`$9–$11M` TAO liq) |
| `2026-12-04` | `23:05` | `$131.40` (`-25.30%`) | `$130.73` (`-25.60%`) | `-18.43%` | BTC ETF/liq capitulation (`BTC -13.9%`) |

**Key takeaway for our bot:** Almost every major **non-fundamental** liquidation cascade (`2024-08-05`, `2025-02-03`, `2025-10-10`) printed a violent intraday flush followed by a massive rebound — while **fundamental/governance** shocks (`2024-07-02` hack, `2026-04-10` Covenant exit) stayed depressed! That aligns *directly* with our 12-month `1m` research and proves why the bot **MUST** check:
1. Is BTC dumping too (market-wide liquidation), OR is it a TAO-only governance/exploit/pool-drain shock?
2. Are Binance Futures liquidations (`!forceOrder@arr`) firing + Open Interest dropping?
3. Are top Bittensor subnet reserves (`SN51 Lium`, `SN64 Chutes`, `SN53 engy`, `SN4 Targon`, `SN8 Vanta`, `SN120 Affine`) draining or is a `sudo` / `triumvirate` / `pqKeys` event firing on-chain?

---

## 4. Exact Free Live Data Stack We Can Build Now (Zero Paid APIs!)

| Stream | Endpoint | Key Required? | What It Gives Us |
|---|---|---|---|
| **Binance Spot WS** | `wss://stream.binance.com:9443` (`taousdt@kline_1m`, `@bookTicker`, `@depth20@100ms`, `@aggTrade`) | **No** | Real-time 1m candles, live spread, L2 order-book imbalance, CVD, whale prints |
| **Binance Spot REST** | `https://api.binance.com/api/v3/klines` | **No** | `TAOUSDT`, `BTCUSDT`, `ETHUSDT`, `RENDERUSDT`, `FETUSDT`, `NEARUSDT` (no `TAOBTC`!) |
| **Binance Futures WS** | `wss://fstream.binance.com/ws/!forceOrder@arr` | **No** | **Live `TAOUSDT` & `BTCUSDT` forced liquidation alerts!** |
| **Binance Futures REST** | `https://fapi.binance.com/fapi/v1/` (`premiumIndex`, `openInterest`, `fundingRate`, `/futures/data/*`) | **No** | Funding rate, mark/index basis, OI, long/short ratios |
| **Subtensor Public WS** | `wss://entrypoint-finney.opentensor.ai:443` (`@polkadot/api`) | **No** | Free on-chain alerts: `sudo`, `triumvirate`, `pqKeys`, `lending.ShortDefaulted`, `AddStakeBurn`, `AlphaBurned`, top-6 `subnetTAO` reserves! |
| **Alternative.me FNG** | `https://api.alternative.me/fng/` | **No** | Crypto Fear & Greed Index |
| **Seeded Events DB** | [TAO_events.csv](file:///t:/Bussiness/devinsol/tradingbot/research/external/chatgpt-audit/TAO_events.csv) (96 verified events) + `burn_history.csv` + `runtime.csv` | **Local CSV** | Ready to import straight into SQLite! |
| **Optional Upgrade** | `https://api.taostats.io/v1/` (`Authorization: <KEY>`) | Optional Free Key | Tagged exchange deposit addresses, lending utilization, deep subnet analytics |

---

## 5. Research Phase Verdict: **COMPLETE**
We now have:
- `525,600` real 1m candles (`Dec 2025 – Nov 2026`) in `research/data/`
- `988` daily multi-peer Binance rows (`Apr 2024 – Dec 2026`) in `chatgpt-audit/TAO_research_data/binance_daily.csv`
- `96` verified historical events (`TAO_events.csv`), `198` runtime upgrades (`runtime.csv`), `195` ≥8% move days (`TAO_8pct_moves.csv`), `4,032` 5m stress bars (`stress_5min.csv`), and burn history (`burn_history.csv`)
- Complete 89-factor taxonomy ([tao-all-factors.md](file:///t:/Bussiness/devinsol/tradingbot/research/tao-all-factors.md))
- Full dTAO math, top-15 subnet profile, V508/V600/V602 mechanics, and free real-time RPC/WS stack

**Next Phase — Build & Launch:**
Build the **TypeScript/Node.js Collector + SQLite Dataset + Simple Web Interface + Paper Trader** (importing all 96 events, burn history, and 12 months of `1m` candles right out of the box, streaming Binance Spot + Futures liquidations + Subtensor on-chain alerts + live panic-flush paper trading with realistic fees & spread!).
