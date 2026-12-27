/**
 * What a shop charges and pays, at any stock level — the game's own arithmetic,
 * line for line.
 *
 * The engine does not price anything itself. Every shop in the game runs one
 * RuneScript, `scripts/shop/scripts/shop.rs2` in the content repo, and every
 * price comes out of its `calc_shop_value`:
 *
 *     def_int $int5 = min(1000, max(-5000, calc($int3 * $shophaggle)));
 *     $int5 = max(100, calc($shopbuy - $int5));
 *     $int4 = scale($int5, 1000, $base_cost);
 *
 * `$int3` is how far the stock is from the item's default (`price_mod`: stock
 * minus default, or the raw stock for an item that is not on the shop's list),
 * `$shophaggle` is the shop's delta and `$shopbuy` is whichever multiplier the
 * caller passed. `scale(a, b, c)` is `(a * c) / b` truncated to an int32 by the
 * engine (`NumberOps.ts`, `ScriptState.pushInt`), which for prices this size is
 * a plain truncation towards zero.
 *
 * The two callers differ in one line. Buying (`adjusted_item_cost_buying`) uses
 * the shop's *sell* multiplier and never charges less than 1 gp; selling
 * (`adjusted_item_cost_selling`) uses its *buy* multiplier and can pay nothing.
 * The names are the shop's point of view, which is why this file talks about
 * "you pay" and "you get" instead.
 *
 * Pure: no React, no file reads, so the page, the generator and the tests all
 * run exactly the same function.
 */

/** A shop's three numbers, in thousandths of an item's cost. */
export type Terms = {
  /** `shop_buy_multiplier`: what the shop pays you, before the floor. */
  readonly buy: number;
  /** `shop_sell_multiplier`: what you pay the shop. */
  readonly sell: number;
  /** `shop_delta`: thousandths of cost the price moves per unit of stock. */
  readonly delta: number;
};

/** The clamps in `calc_shop_value`, in thousandths of cost. */
export const SHIFT_MAX = 1000;
export const SHIFT_MIN = -5000;
export const PERCENT_FLOOR = 100;

/** The price multiplier, in thousandths, for one multiplier at one distance from default. */
export function multiplierAt(multiplier: number, delta: number, diff: number): number {
  const shift = Math.min(SHIFT_MAX, Math.max(SHIFT_MIN, diff * delta));
  return Math.max(PERCENT_FLOOR, multiplier - shift);
}

/**
 * The game's price for one unit when the shop holds `stock` and the item's
 * default is `base` — `null` for an item the shop does not stock, whose price
 * then moves with the raw stock.
 */
function unitPrice(cost: number, multiplier: number, delta: number, stock: number, base: number | null, buying: boolean): number {
  const diff = base === null ? stock : stock - base;
  const value = Math.trunc((multiplierAt(multiplier, delta, diff) * cost) / 1000);
  return buying ? Math.max(1, value) : value;
}

/** What you pay for one unit when the shop holds `stock`. */
export function buyPrice(cost: number, terms: Terms, stock: number, base: number | null): number {
  return unitPrice(cost, terms.sell, terms.delta, stock, base, true);
}

/** What the shop pays you for one unit when it already holds `stock`. */
export function sellPrice(cost: number, terms: Terms, stock: number, base: number | null): number {
  return unitPrice(cost, terms.buy, terms.delta, stock, base, false);
}

/**
 * What buying `count` units costs from a shop holding `stock`.
 *
 * `buy_item` prices every unit on its own, each at the stock left before it is
 * taken (`stock - i`), and stops when the shop is empty — so ten at once is
 * never ten times the first price, and a request for more than the shop holds
 * buys what is there.
 */
export function buyTotal(cost: number, terms: Terms, stock: number, base: number | null, count: number): number {
  let total = 0;
  for (let i = 0; i < count && stock - i > 0; i++) total += buyPrice(cost, terms, stock - i, base);
  return total;
}

/**
 * The stock at which the price stops moving, above default.
 *
 * Past `SHIFT_MAX / delta` units over default the shift is capped, so the
 * curve is flat from there on; a chart that runs much further is a chart of a
 * straight line.
 */
export function flatAbove(terms: Terms, base: number): number {
  return base + Math.ceil(SHIFT_MAX / Math.max(1, terms.delta));
}

export type CurvePoint = {
  readonly stock: number;
  readonly buy: number;
  readonly sell: number;
};

/**
 * Prices across a useful range of stock, evenly spaced, for a chart.
 *
 * The range is 0 to whichever is further of twice the default and the point
 * where the price goes flat, capped at a thousand over default. Spacing is
 * even so a chart that places points by index places them by stock: the last
 * point is rounded up onto the step rather than tacked on at a different gap.
 */
export function priceCurve(cost: number, terms: Terms, base: number, maxPoints = 240): CurvePoint[] {
  const reach = Math.min(base + 1000, Math.max(base * 2, flatAbove(terms, base), 10));
  const step = Math.max(1, Math.ceil(reach / (maxPoints - 1)));
  const end = Math.ceil(reach / step) * step;
  const points: CurvePoint[] = [];
  for (let stock = 0; stock <= end; stock += step) {
    points.push({ stock, buy: buyPrice(cost, terms, stock, base), sell: sellPrice(cost, terms, stock, base) });
  }
  return points;
}

/** Stock levels worth reading off a curve as a table: empty, half, default, a few over, flat. */
export function keyStocks(terms: Terms, base: number): number[] {
  const marks = [0, 1, Math.floor(base / 2), base, base + 1, base + 5, base + 10, flatAbove(terms, base)];
  return [...new Set(marks.filter((stock) => stock >= 0))].sort((a, b) => a - b);
}
