# TAO research data | December 26, 2026

Read TAO_audit.md for the six-section report, definitions, sources and limitations. All numeric file returns use percentage points, so 8 means 8%. All TAO pair dates are UTC. Timestamps give the start of each interval. Blank numbers mean unavailable. Rows with the same event date share a return. Do not sum those returns.

| File | Guide |
|---|---|
| TAO_core_events.csv | 45 selected rows matching the first table in the report. |
| TAO_events.csv | 96 events and disclosures. Multiple links in source_url are separated by spaces. Dates with month or year precision are intentional. Treat reported_price_move as text. |
| daily_screen.csv | Entire primary screen including a first baseline day. prior_close is the previous close on the same feed. The April 12, 2024 return uses the April 11 Binance close, not the composite shown in the previous row. Refer to check_url and check_ge_8pct for the independent early comparison. |
| TAO_8pct_moves.csv | Rows passing either screen. Filter abs_move_ge_8pct to YES for the primary set. The BTC and ETH comparisons are simple differences in percentage points, with no beta adjustment. Same-day events are an association only. A blank event field means no matching dated row, with cause UNVERIFIED. |
| binance_daily.csv | TAOUSDT spot and USD-M perpetual OHLC in USDT. Volume is quote turnover. Peer columns are spot closes in USDT. FUT_pct is the TAOUSDT perpetual return. Each return uses the prior complete close. |
| stress_5min.csv and stress_summary.csv | Regular trade-price Binance candles, not index or mark prices. 288 five-minute rows per UTC day per market. First low bar is reported on a tie. |
| rolling_90d.csv | Trailing 90 daily-return correlations with TAO. Blank means the peer lacks 90 observations. |
| macro_inputs.csv | Equity adjusted closes, Nasdaq Composite and DXY quoted closes and matched TAOUSDT spot closes. TAO is sampled on common calendar dates, not synchronized to the equity closing minute. |
| correlations.csv | Pearson correlation computed from simple returns. For the exclusion test first compute the returns, then drop the Dec 4 observation. The 2024 and 2026 subsamples are partial. |
| burn_history.csv | Swarm display precision from the first counted block through December 25. The initial day is partial. Net is gross less permanently burned. |
| runtime.csv | Enactment date and time to the minute, spec version, and code-setting block from the runtime explorer. Genesis excluded. |
| verify.py | Python standard library checks, run from any directory after extracting this package. It makes no network calls. |

## Data sources

Binance data was collected through the Binance public market data connector. The REST equivalents and file layout are documented in the [official market-data repository](https://github.com/binance/binance-public-data/blob/master/README.md). Use the spot endpoint /api/v3/klines and USD-M endpoint /fapi/v1/klines with symbol TAOUSDT, interval 1d or 5m, UTC boundaries, and quote asset volume at zero-based index 7. Peer symbols are BTCUSDT, ETHUSDT, FETUSDT, RENDERUSDT and NEARUSDT. For archived spot files, account for Binance's change in timestamp units in 2025. Source URLs for early daily data, equity and currency observations, runtime history, and burn measurements are in the corresponding tables. The dated report records the retrieved values of rolling pages, which may have updated since the audit.
