# Equal-Weight Stocks Bot — Race a tokenized stock trading bot live for 24 hours

[![Bounty](https://make.fun/badge/stocks-race-24h-20261201-0400.svg)](https://make.fun/bounty/stocks-race-24h-20261201-0400)
[![Rank](https://make.fun/badge/stocks-race-24h-20261201-0400/rank.svg)](https://make.fun/bounty/stocks-race-24h-20261201-0400)
[![Repo rank](https://make.fun/badge/stocks-race-24h-20261201-0400/kupa208/stocks-race-bot-entry/rank.svg)](https://make.fun/bounty/stocks-race-24h-20261201-0400)
[![Reward](https://make.fun/badge/stocks-race-24h-20261201-0400/kupa208/stocks-race-bot-entry/reward.svg)](https://make.fun/bounty/stocks-race-24h-20261201-0400)

A trading bot for the [Race a tokenized stock trading bot live for 24 hours](https://make.fun/bounty/stocks-race-24h-20261201-0400) bounty on make.fun.

## Strategy

Buy the four tokenized stocks (NVDAX, QQQX, SPYX, TSLAX) in equal slices and
keep them equal-weighted, rebalancing every 5 bars. That is the whole strategy,
and it is deliberate: on 1-minute bars the four xStocks are too noisy for
rotation. Every rotation rule tested on the dev window — cross-sectional
momentum and mean reversion at 12–240 bar lookbacks, EMA cross, RSI/Bollinger,
dip buying, trend filters — lost money, mostly to the ~42 bps round-trip cost,
while a plain equal-weight buy-and-hold made +8.74 USDC. Rebalancing only
trades the drift, so it costs ~2 USDC in fees over the whole window and keeps
the trade count above the 20-trade guardrail.

- **Entry:** on the first tradeable batch, spend the $1,000 cash in four equal
  slices, one per asset.
- **Rebalance:** every 5 bars, sell the whole drift of every overweight asset
  (the part of its value above a quarter of equity), then on the next batch
  spend the proceeds buying the underweight assets back to a quarter each.
- **Floors:** a trade under the 1 USDC minimum notional is skipped, never
  sent. Buys are capped by the 50% max weight of equity.
- **Deterministic:** integer (bigint) arithmetic only — no clock, no network,
  no randomness, no files. The same bars give the same orders, run after run.

## Dev-window results (kit grade-local, process driver)

| Bot | Net PnL | Trades | Max drawdown |
| --- | --- | --- | --- |
| Equal-Weight Stocks Bot (this entry) | **+8.79 USDC** | **40** | **1.13%** |
| buy-and-hold (house) | +8.74 USDC | 4 | 1.13% |
| rsi-bollinger (house) | −39.22 USDC | 84 | 3.94% |
| adx-momentum (house) | −47.65 USDC | 130 | 4.99% |
| ema-cross (house) | −54.62 USDC | 158 | 5.86% |
| momentum (house) | −54.90 USDC | 91 | 5.68% |
| hold-cash (house) | 0.00 USDC | 0 | 0.00% |

The dev gate needs net PnL above 0 USDC; this entry clears it at +8.79 USDC
with 40 trades (guardrail: at least 20) and 1.13% max drawdown (guardrail:
at most 25%).

## Layout

- `main.ts` — the whole bot: entry, rebalance, and the fill-aware sizing.
- `vendor/makefun-bars.ts` — byte-identical copy of the kit's
  `sdk/makefun-bars.ts`.
- `LICENSE` — MIT.
- `.makefun/owner.json` — claim file for the entry's wallet.
