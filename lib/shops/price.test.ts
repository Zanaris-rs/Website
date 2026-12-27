import { describe, expect, it } from "vitest";

import { buyPrice, buyTotal, flatAbove, keyStocks, multiplierAt, priceCurve, sellPrice } from "./price";

// Aubury's Rune Shop: shop_buy 550, shop_sell 1000, delta 10.
const AUBURY = { buy: 550, sell: 1000, delta: 10 };
// A general store: 400 / 1300 / 30.
const GENERAL = { buy: 400, sell: 1300, delta: 30 };

describe("multiplierAt (calc_shop_value's two clamps)", () => {
  it("moves by delta per unit off default", () => {
    expect(multiplierAt(1000, 10, 0)).toBe(1000);
    expect(multiplierAt(1000, 10, 5)).toBe(950);
    expect(multiplierAt(1000, 10, -5)).toBe(1050);
  });

  it("caps the shift at +1000 and -5000, then floors at 100", () => {
    expect(multiplierAt(1000, 10, 2000)).toBe(100); // shift capped at 1000 -> 0 -> floor
    expect(multiplierAt(1300, 30, 2000)).toBe(300); // 1300 - 1000
    expect(multiplierAt(1000, 10, -2000)).toBe(6000); // shift capped at -5000
  });

  it("pays 10% even on a multiplier of 0", () => {
    expect(multiplierAt(0, 20, 0)).toBe(100);
  });
});

describe("buy and sell prices", () => {
  it("prices a death rune (cost 30, default 1000) at Aubury's", () => {
    expect(buyPrice(30, AUBURY, 1000, 1000)).toBe(30);
    expect(sellPrice(30, AUBURY, 1000, 1000)).toBe(16); // trunc(550 * 30 / 1000)
    expect(buyPrice(30, AUBURY, 1, 1000)).toBe(180); // the last one: 6000 thousandths
    expect(buyPrice(30, AUBURY, 2000, 1000)).toBe(3); // flat at the floor
  });

  it("never charges under 1 gp, but can pay nothing", () => {
    expect(buyPrice(1, GENERAL, 3, 3)).toBe(1);
    expect(sellPrice(1, GENERAL, 3, 3)).toBe(0);
  });

  it("prices an unstocked item in a general store from its raw stock", () => {
    // First one sold: stock 0, full multiplier. Then 3% of cost lower per unit held.
    expect(sellPrice(1000, GENERAL, 0, null)).toBe(400);
    expect(sellPrice(1000, GENERAL, 1, null)).toBe(370);
    expect(buyPrice(1000, GENERAL, 1, null)).toBe(1270);
  });
});

describe("buyTotal (each unit at the stock left before it)", () => {
  it("adds the units up one at a time and stops when the shop is empty", () => {
    expect(buyTotal(30, AUBURY, 1000, 1000, 2)).toBe(30 + 30); // 1000 -> 30, 999 -> 30.3 -> 30
    expect(buyTotal(100, GENERAL, 2, 2, 5)).toBe(130 + 133); // only two to buy
  });
});

describe("curve helpers", () => {
  it("finds where the price goes flat", () => {
    expect(flatAbove(AUBURY, 1000)).toBe(1100);
    expect(flatAbove(GENERAL, 5)).toBe(5 + 34);
  });

  it("spaces curve points evenly from 0", () => {
    const curve = priceCurve(30, AUBURY, 1000);
    const steps = new Set(curve.slice(1).map((point, i) => point.stock - curve[i].stock));
    expect(curve[0].stock).toBe(0);
    expect(steps.size).toBe(1);
    expect(curve.length).toBeLessThanOrEqual(240);
    expect(curve.at(-1)!.stock).toBeGreaterThanOrEqual(2000);
  });

  it("lists key stocks once each, in order", () => {
    expect(keyStocks(AUBURY, 1000)).toEqual([0, 1, 500, 1000, 1001, 1005, 1010, 1100]);
    expect(keyStocks(GENERAL, 2)).toEqual([0, 1, 2, 3, 7, 12, 36]);
  });
});
