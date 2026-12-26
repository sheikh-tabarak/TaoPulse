# Entry & Exit Decision-Making Study (`TAOUSDT`, `561,616` Real `1m` Bars)

**Date:** 2026-12-26
**Datasets Tested (Zero Look-Ahead, `SL` checked before `TP` inside same bar):**
- **In-Sample (12 months):** `2025-12-01` → `2026-11-30` (`525,600` Binance Spot `1m` bars)
- **Out-of-Sample (unseen December):** `2026-12-01` → `2026-12-25` (`36,016` Binance Spot `1m` bars, including the brutal Dec 4 waterfall!)
- **Script:** [research_entry_exit.mjs](file:///t:/Bussiness/devinsol/tradingbot/research/research_entry_exit.mjs) · Raw matrix: `research/entry_exit_matrix.json`

---

## 1. Key Finding #1 — Tiny Fixed Take-Profits Lose Even With a `71%` Win Rate

On `TAO 1m ≤ -1.2%` (`72` trades/yr, `0.15%` BNB fee RT):

| Exit Rule | Win Rate | Avg Net / Trade | 12m Total | Profit Factor | Dec OOS | Why |
|---|---:|---:|---:|---:|---:|---|
| **TP `+0.25%` / SL `-0.60%`** | **`70.8%`** | **`-0.148%`** | **`-10.2%`** | `0.32` | `-0.4%` | Win = `+0.10%` net vs. Loss = `-0.75%` net (**1 loss wipes out 7.5 wins!**) |
| **TP `+0.35%` / SL `-0.60%`** | **`63.9%`** | **`-0.134%`** | **`-9.3%`** | `0.49` | `0.0%` | Win = `+0.20%` net vs. Loss = `-0.75%` net (**1 loss wipes out 3.75 wins!**) |
| **TP `+0.50%` / SL `-0.50%`** | `55.6%` | `-0.087%` | `-6.1%` | `0.69` | `+0.7%` | Still negative after fees |
| **TP `+0.80%` / SL `-0.50%`** | `51.4%` | **`+0.029%`** | **`+2.0%`** | `1.10` | `+0.4%` | First fixed TP to turn positive (wins finally bigger than losses!) |

> **Golden Rule:** Never cap winners smaller than your stop-loss after fees.

---

## 2. Key Finding #2 — Strict Zero-Optimism Trailing Stop Audit

Because intra-bar `high` trailing stops can look artificially rosy, we re-tested trailing stops using **CLOSED candle prices only** (checking `SL` pessimistically on the bar `low`, checking trailing strictly on bar `close`, exiting at bar `close`):

| Rule (`0.15%` BNB Fee RT) | N (12m) | Win% | Avg Net | 12m Total | PF | Max DD | Avg Net (`0.206%` Mkt) | Dec OOS (`n=5`) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `≤ -1.0%` · Trail `+0.25%/0.10%` · SL `-0.60%` | 120 | 47.5% | `+0.024%` | `+2.4%` | 1.08 | 6.9% | `-0.032%` | `-0.7%` |
| `≤ -1.0%` · Trail `+0.50%/0.20%` · SL `-0.60%` | 120 | 50.8% | `+0.044%` | `+4.9%` | 1.14 | 6.1% | `-0.012%` | `-0.6%` |
| `≤ -1.2%` · Trail `+0.25%/0.10%` · SL `-0.60%` | 72 | 48.6% | `+0.085%` | `+5.9%` | 1.26 | 4.7% | `+0.029%` | `-1.3%` |
| **`≤ -1.2%` · Trail `+0.50%/0.20%` · SL `-0.80%`** | **72** | **54.2%** | **`+0.097%`** | **`+6.7%`** | **1.27** | **5.6%** | **`+0.041%`** | **`-0.4%`** |
| `≤ -1.2%` · Trail `+0.60%/0.25%` · SL `-0.80%` | 72 | 54.2% | `+0.095%` | `+6.5%` | 1.24 | 7.6% | `+0.039%` | **`-0.1%`** |
| **`≤ -1.2%` · Hold `15m` · Catastrophe SL `-1.50%`** | **72** | **62.5%** | **`+0.242%`** | **`+18.0%`** | **1.50** | **7.3%** | **`+0.186%`** | `-1.1%` |
| `≤ -1.2%` · Hold `15m` · **NO SL** | 72 | 66.7% | `+0.353%` | `+27.6%` | 1.78 | 7.9% | `+0.297%` | **`-6.0%`** *(disaster risk!)* |

**What this proves:**
- **NO stop loss** blows up `-6.0%` in one single Dec 4 crash.
- **Too-tight TP (`+0.25%` / `+0.35%`)** bleeds `-9%` to `-10%` because losses outweigh clipped wins.
- **Best risk-adjusted balance:** **Armed Trailing Stop (`+0.50%` arm / `0.20%` giveback)** with **`-0.80%` SL** (`+6.7%`, `PF 1.27`, `DD 5.6%`, Dec crash only `-0.4%`) **OR** **Catastrophe SL `-1.50%` + `15m` hold** (`+18.0%`, `PF 1.50`, Dec `-1.1%`) — *let winners run past fees!*

---

## 3. Key Finding #3 — Entry Timing: Seconds vs. Full 1m Candle Wait

- **Waiting a full 1m green candle (`E3`/`E4`) gave away almost the entire rebound:**
  - `≤ -1.2%` `Hold 15m` dropped from **`+18.0%`** (enter right away) down to **`+1.0%`** (wait for full green `1m` bar).
  - **Takeaway:** Confirmation needs to be **seconds-level** (live OFI turning positive + `+6 bp` bounce off low), **NOT** waiting 60–180s for a whole green `1m` candle.
- **Frequent micro-dips lose under EVERY exit rule:**
  - `US Hours Micro-Dip ≤ -0.4%` (`835` trades/yr) lost **`-32.2%` to `-70.3%`** across all 8 exit rules (`X1`–`X8`) — proving selectivity is mandatory on Binance Spot.
