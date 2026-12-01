// Equal-weight stock bot: buy all four tokenized stocks in equal slices and keep
// them equal-weighted by rebalancing every 5 bars.
//
// Why this shape: on 1-minute bars the four xStocks are too noisy for rotation.
// Every rotation rule tested on the dev window (cross-sectional momentum and
// mean reversion at 12-240 bar lookbacks, EMA cross, RSI/Bollinger, dip buying,
// trend filters) lost money, mostly to the ~42 bps round-trip cost, while a
// plain equal-weight buy-and-hold made +8.74 USDC. Rebalancing only trades the
// drift, so it costs ~2 USDC in fees over the whole window and keeps the trade
// count above the 20-trade guardrail. The strategy is deliberately boring: it
// holds the market, never chases a signal, and its dev-window result is flat
// across rebalance periods from 1 to 480 bars, so no parameter is tuned to a
// knife edge.
//
//   - Entry: on the first tradeable batch, spend the cash in four equal slices
//     (one per asset that already has a close).
//   - Rebalance: every 5 bars, sell the whole drift of every overweight asset
//     (the part of its value above a quarter of equity), then on the next batch
//     spend the proceeds buying the underweight assets back to a quarter each.
//     A sell's proceeds never fund a buy of the same reply, so the buys wait
//     one batch, exactly as the protocol requires.
//   - Floors: a trade under the 1 USDC minimum notional is skipped, never sent,
//     so no order is wasted on a rejection. Buys are capped by the 50% max
//     weight of equity.
//   - Slippage is left wide open (10,000 bps): a fill is priced at the next
//     bar's open plus 5 bps modelled slippage and a few bps of pool impact on
//     these ~$1M-deep pools, so a tight cap would only ever reject a fill
//     after a genuine 1-minute jump.
//   - Deterministic: integer (bigint) arithmetic only, no clock, no network,
//     no randomness, no files. The same bars give the same orders, run after
//     run.
//
// Laid out like an entrant's repository: the grader runs `node /bot/main.ts`
// with this directory mounted at /bot; vendor/makefun-bars.ts is a
// byte-identical copy of the kit's sdk/makefun-bars.ts.

import { BPS, runBars, type BarsState, type BuyInput, type OrderInput, type SellInput } from './vendor/makefun-bars.ts';

/**
 * Rebalance every this many bars. 5 is not tuned: the dev window's net PnL
 * was flat across rebalance periods from 1 to 480 bars (+8.78 to +8.87 USDC),
 * so 5 is a round middle value with no knife edge, and it still trades often
 * enough to clear the 20-trade guardrail.
 */
const REBALANCE_EVERY = 5;
/** Slippage cap left wide open (see the header). */
const MAX_SLIPPAGE_BPS = 10_000;

/** Whether the first entry buy has been sent (on the first tradeable batch). */
let entered = false;
/** True while the buys of the last rebalance's sells are still owed. */
let buysOwed = false;

function target(state: BarsState): bigint {
  return state.equity / BigInt(state.hello.symbols.length);
}

/** Sells of the drift of every overweight symbol, each at least the minimum notional. */
function driftSells(state: BarsState): SellInput[] {
  const tgt = target(state);
  const minNotional = BigInt(state.hello.fees.min_notional_quote_units);
  const sells: SellInput[] = [];
  for (const { symbol } of state.hello.symbols) {
    const held = state.positions.get(symbol);
    if (held === undefined || held.qty === 0n) continue;
    const cur = state.value(symbol, held.qty);
    if (cur <= tgt) continue;
    const drift = cur - tgt;
    if (drift < minNotional) continue;
    const qty = (held.qty * drift) / cur;
    if (qty === 0n) continue;
    sells.push({ side: 'sell', symbol, qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
  }
  return sells;
}

/** Buys bringing every underweight symbol back to the target weight. */
function topUpBuys(state: BarsState): BuyInput[] {
  const tgt = target(state);
  const minNotional = BigInt(state.hello.fees.min_notional_quote_units);
  const buys: BuyInput[] = [];
  let cash = state.cash;
  for (const { symbol } of state.hello.symbols) {
    if (state.close(symbol) === null) continue;
    const held = state.positions.get(symbol);
    const cur = held === undefined ? 0n : state.value(symbol, held.qty);
    if (cur >= tgt) continue;
    let amt = tgt - cur;
    const room = state.weightRoom(symbol);
    if (amt > room) amt = room;
    if (amt > cash) amt = cash;
    if (amt < minNotional) continue;
    buys.push({ side: 'buy', symbol, notional_quote_units: amt, max_slippage_bps: MAX_SLIPPAGE_BPS });
    cash -= amt;
  }
  return buys;
}

await runBars({
  onBatch(state, batch): OrderInput[] {
    if (state.warmingUp) return [];
    // First tradeable batch: enter with the cash in equal slices.
    if (!entered) {
      entered = true;
      const per = state.cash / BigInt(state.hello.symbols.length);
      const minNotional = BigInt(state.hello.fees.min_notional_quote_units);
      const orders: BuyInput[] = [];
      let cash = state.cash;
      for (const { symbol } of state.hello.symbols) {
        if (state.close(symbol) === null) continue;
        let amt = per < cash ? per : cash;
        const room = state.weightRoom(symbol);
        if (amt > room) amt = room;
        if (amt < minNotional) continue;
        orders.push({ side: 'buy', symbol, notional_quote_units: amt, max_slippage_bps: MAX_SLIPPAGE_BPS });
        cash -= amt;
      }
      return orders;
    }
    // The batch after a rebalance's sells: spend the proceeds topping up.
    if (buysOwed) {
      buysOwed = false;
      return topUpBuys(state);
    }
    if (batch.seq % REBALANCE_EVERY !== 0) return [];
    const sells = driftSells(state);
    if (sells.length === 0) {
      // No overweight symbol, but cash may be idle (a symbol that had no bar
      // at entry, or a buy that was refused): top up from it.
      return topUpBuys(state);
    }
    buysOwed = true;
    return sells;
  },
});
