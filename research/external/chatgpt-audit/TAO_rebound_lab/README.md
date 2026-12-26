# TAOUSDT spot rebound research kit

An offline TypeScript study of the 25 completed UTC days from December 1 to December 25, 2026, immediately after the stated research window. This is a diagnostic, with no claim of an optimal trading rule. It includes no live orders, account access, trained predictor or network dependencies.

## Reproduce

Use Node.js 24 in the extracted directory. Tested with v24.24.0, using built-in TypeScript stripping. No npm install is needed.

```sh
node --test test.ts
node study.ts
```

The second command recomputes events.csv and summary.csv in memory, compares both with the supplied outputs, then prints the aggregate results. Use node study.ts --write to regenerate them when deliberately modifying the study. All input timestamps are UTC epoch milliseconds. Decimal strings in candle exports have been normalized to numeric text. Returns are simple basis points, except the two columns explicitly named pct. One bp equals 0.01%.

## What the comparison shows

The spot scan includes 36,000 candidate minutes, one prior close and 15 trailing minutes. With equal weight per observation, the mean 1m (high-low)/open is 13.52 bp and mean quote volume is 9,809.77 USDT. These are specific to this window. The matching 1s extracts include 6,240 observations around triggers, including empty seconds. The code checks continuity on the minute grid, then checks trade counts, ending prices and quote volume on full minutes covered by the seconds.

| Trigger | Sampling | Count | 5m | 10m | 15m |
|---|---|---:|---:|---:|---:|
| Prior close | Every signal | 13 | -54.34 | -58.80 | -0.96 |
| Prior close | First per episode | 4 | -26.34 | -157.57 | -137.74 |
| Same bar open | Every signal | 13 | -49.35 | -27.30 | +23.42 |
| Same bar open | First per episode | 3 | -56.54 | -200.70 | -178.65 |

These are mean net bp under the close-price proxy. The two trigger definitions overlap. Never add their counts. Ten of the 13 prior-close signals occurred on December 4. The first-entry test shows sensitivity to the re-entry rule. It is not evidence that taking every signal is safe. The all-signal mean counts overlapping exposures, so it cannot be used as a funded equity curve. Four episodes are insufficient to establish expected profitability.

- cc uses close / preceding close - 1. oc uses close / same minute open - 1. The threshold is <= -0.012. Price comparisons use integer ticks in this extract.
- first_in_episode is 1 after more than 15 minutes without another qualifying signal of that definition. Every signal resets this quiet clock, including skipped ones. It can be computed online. The time choice matches the longest hold under examination. Check other definitions prospectively.
- The bar stamped 22:40 opens at 22:40 and ends at the 22:41 boundary. A bot acting on the final 1m message must also wait for its arrival. The close columns subtract a flat 15 bp from the simple close-to-close forward return. They assume no spread, slippage, observation delay or impact. The delay columns use the first trade in the first nonempty 1s bar at least two seconds after each boundary, for both entry and exit, searching less than 30 seconds. This is a sensitivity check using prints. Quotes and queue position cannot be recovered from these prices. Unpriced cases are counted separately.
- The historical BTC and perpetual returns use close-aligned bars. Spot and perp signed quote percentage is 100 times (2 * taker buy quote / total quote - 1). The futures premium here is a last-trade ratio. In live inference use synchronized two-sided quotes. The last strictly earlier historical OI end time and settled funding timestamp are displayed. Publication and receipt times are unknown historically. All contextual fields are descriptive and none select trades.
- Do not reuse December as a sealed test set after reviewing these results. The original 525,600 observations, reported fees, fills and yearly performance were supplied as summary statistics and are outside this kit.

## Provenance

Public Binance market data retrieved on December 26, 2026 through the Binance connector. The data folder contains normalized extracts, plus a separate rules and depth snapshot to illustrate tick arithmetic. That snapshot is not a historical order book for the signals. exchange.serverTime timestamps the exchange information response only. Depth was requested separately and identifies its own lastUpdateId.

| Files | Endpoint and request |
|---|---|
| TAO_1m.csv | [Binance Spot klines](https://api.binance.com/api/v3/klines?symbol=TAOUSDT&interval=1m&startTime=1796083140000&limit=1000), TAOUSDT, 1m, 36,016 rows paged by open time through Dec 26 00:14 inclusive |
| TAO_1s.csv | [Spot klines](https://api.binance.com/api/v3/klines?symbol=TAOUSDT&interval=1s&startTime=1796424000000&limit=1000), 1s, first signal bar open to 930 seconds after final signal boundary, end exclusive, for each of the four event days |
| BTC_1m.csv | [Spot klines](https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1m&startTime=1796420400000&limit=120), BTCUSDT, 1m |
| TAOperp_1m.csv | [USD-M klines](https://fapi.binance.com/fapi/v1/klines?symbol=TAOUSDT&interval=1m&startTime=1796420400000&limit=120), TAOUSDT, 1m |
| OI.csv | [USD-M open interest history](https://fapi.binance.com/futures/data/openInterestHist?symbol=TAOUSDT&period=5m&startTime=1796420400000&limit=24), TAOUSDT, 5m |
| funding.csv | [USD-M funding history](https://fapi.binance.com/fapi/v1/fundingRate?symbol=TAOUSDT&startTime=1795996800000&endTime=1798243199999&limit=200), Nov 30 to Dec 25 inclusive |
| snapshot.json | [Exchange information](https://api.binance.com/api/v3/exchangeInfo?symbol=TAOUSDT), [order book](https://api.binance.com/api/v3/depth?symbol=TAOUSDT&limit=10), [execution rules](https://api.binance.com/api/v3/executionRules?symbol=TAOUSDT) |

Context windows for BTC, the perpetual and OI are two hours centered on the first signal bar open of each day. Those UTC opens were Dec 4 22:40, Dec 9 19:05, Dec 14 10:21 and Dec 20 14:00. Binance historical service availability can change. Retain the offline extracts.

## Using signals.ts

The functions are building blocks for a recorder and paper simulator. They assume deduplicated, time-aligned input. Feed prices are USDT, size is TAO, and quote volume is USDT. Convert API string prices and quantities to decimal fixed-point for order sizing, filter checks, balances and actual trade accounting. Use a lossless parser for large identifiers before converting to bigint.

1. Record exchange event time, trade time, synchronized local arrival time, monotonic arrival order and a connection identifier. Join only messages received by the decision. Backfill missing history for research in a separate stream. Do not turn backfilled updates into simulated real-time observations.
2. Implement [Spot book synchronization](https://github.com/binance/binance-spot-api-docs/blob/master/web-socket-streams.md) before using depthAction. A gap invalidates the book and its rolling indicators. Updates replace size at a level. Zero removes it. The USD-M book has its own sequencing rules.
3. quotes and normOfi operate on consecutive post-update quotes. Pass the state immediately before the analysis window as the first quote. Use bidDepth at fixed intervals so a high update rate during a crash does not dominate the baseline. Compare top-three-tick dollar depth with its median over the five minutes before the trigger candle. Also track the absolute best bid. Replenishment farther down the book can produce a false recovery.
4. flow takes buyer-maker flags. volumeToxicity uses true aggressor direction and equal TAO volume buckets. Supply contiguous prints from a fixed bucket origin for comparable values. fitLine on signed flow in 10,000 USDT units and bp mid changes estimates a Kyle-style slope. Calculate residuals on later windows. Fit BTC beta separately with BTC returns as x and TAO returns as y.
5. Use the [USD-M market stream specification](https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/ws-streams/market) for the liquidation snapshot and mark/index/funding fields. Keep event counts and the largest observed SELL filled value per window, without treating observations as an exhaustive liquidation ledger. Label stale or unavailable feeds separately. Use [current OI and OI history](https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/rest-api/market-data) on their actual clocks.
6. buyLimitTicks expresses the cap relative to a frozen decision midpoint. If the cap is below the best ask, the order cannot immediately cross the current snapshot. sweep simulates a static book walk, with null VWAP on incomplete depth. Model execution after latency. Account for each partial fill and residual quantity. Incoming [execution reports](https://github.com/binance/binance-spot-api-docs/blob/master/user-data-stream.md) take precedence over forecasts. See [commission details](https://github.com/binance/binance-spot-api-docs/blob/master/faqs/commission_faq.md) and [filters](https://github.com/binance/binance-spot-api-docs/blob/master/filters.md).
7. firstExit takes full-position sellable net marks. Insert a timer mark at the deadline and handle book failure separately. For a fixed horizon pass an empty policy. For a symmetric 1-volatility-unit example pass {tp: s, stop: s} with s in bp. For an armed trail pass {arm: s, giveback: s/2, stop: s}. The code selects the first decision only. Execute against the later book, include partials and fees, and use final realized P&L to label the trade. No entry fill is a distinct execution outcome. Use netEdge with a binary fill model only when the filled payoff already reflects partial sizes on intended capital.
8. Reconcile fills, fee assets and available inventory on disconnects or ambiguous [REST](https://github.com/binance/binance-spot-api-docs/blob/master/rest-api.md) responses. A price-limited exit can leave residual inventory. The research code does not manage live risk or reconnect streams.

## Prospective comparison

Freeze one trigger and one episode rule. Record every eligible signal including those blocked by risk controls. Replay immediate capped IOC, a delayed confirmation-only IOC, and a split IOC with a conditional second tranche at equal maximum risk. Fix the absolute exit deadline and intended notional across entry variants. Add only one challenger at a time. Use the same timestamps and market path for each variant. An order cannot always trade against its own counterfactual book. Stress the displayed liquidity and model uncertainty.

Score net P&L in USDT divided by intended notional for every eligible episode. Report fill rate, implementation shortfall, 1s/5s/30s markouts, worst loss, expected shortfall, time underwater, opportunity cost, and leave-one-crash-day-out results. Reject apparent improvements reliant on one day or on ignoring partial exits. A stopped trade can lose more than the trigger distance. Keep a funded portfolio replay separate from independent event labels.

Use expanding time splits, training-only transformations and a gap covering unresolved labels. Group same-shock episodes and keep them within a split. Compare a no-model policy with one locked rule and then a regularized regression. Keep all threshold searches in the trial ledger. A fresh future period is required after choosing the strategy. This sample cannot validate a probability calibrator.

## Reading and scope

- [Cont, Kukanov and Stoikov](https://doi.org/10.1093/jjfinec/nbt003) and [Lo and Hall](https://doi.org/10.1016/j.jedc.2015.09.012) motivate order imbalance and replenishment. Their empirical results do not give TAO thresholds.
- [Headlands](https://blog.headlandstech.com/) gives a public trading-firm example of book pressure and trade impulse. [Live Binance and Bybit execution experiment](https://ora.ox.ac.uk/objects/uuid%3Acdab1de2-7576-42e2-abae-ab12371eba76) motivates latency and fill stress.
- [Kyle](https://people.hec.edu/lovo/wp-content/uploads/sites/28/2019/03/Continuous-auctions-and-insider-trading.pdf), [Avellaneda and Stoikov](https://math.nyu.edu/inmemoriam/avellaneda/HighFrequencyTrading.pdf), [VPIN](https://www.stern.nyu.edu/sites/default/files/assets/documents/con_035928.pdf) and [its critique](https://www.sciencedirect.com/science/article/pii/S1386418113000189) provide conceptual models and limitations.
- [Roll](https://doi.org/10.1111/j.1540-6261.1984.tb03897.x), [triple-barrier and meta-labeling examples](https://mlfinpy.readthedocs.io/en/latest/Labelling.html), [model-selection bias](https://jmlr.org/papers/v11/cawley10a.html), [calibration](https://scikit-learn.org/stable/modules/calibration.html), [White's Reality Check](https://doi.org/10.1111/1468-0262.00152) and [stationary bootstrap](https://users.ssc.wisc.edu/~bhansen/718/Politis%20Romano.pdf) inform validation.
