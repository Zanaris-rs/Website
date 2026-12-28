import { describe, expect, it } from "vitest";

import { ITEMS, SHOPS, parseShopFilter, searchItems, searchOffers, searchShops, shopArea, shopBySlug, shopsHref, ticks, type ShopFilter } from "./shops";

const ALL: ShopFilter = { query: "", type: "all", world: "all", area: "", sort: "shop", dir: 1, page: 1 };

describe("the shop table", () => {
  it("has every shop once, with a stock and an opener", () => {
    expect(SHOPS.length).toBeGreaterThan(100);
    expect(new Set(SHOPS.map((shop) => shop.slug)).size).toBe(SHOPS.length);
    for (const shop of SHOPS) {
      expect(shop.openers.length, shop.inv).toBeGreaterThan(0);
      expect(shop.stock.length, shop.inv).toBeGreaterThan(0);
    }
  });

  it("keeps paths repo-relative", () => {
    const text = JSON.stringify(SHOPS);
    expect(text).not.toMatch(/"\/(Users|home)\//);
  });

  it("finds a shop by slug", () => {
    expect(shopBySlug("generalshop1")?.title).toBe("Lumbridge General Store");
    expect(shopBySlug("nope")).toBeNull();
  });
});

describe("the reverse lookup", () => {
  it("ranks every shop that sells an item, cheapest first", () => {
    for (const item of ITEMS) {
      for (let i = 1; i < item.offers.length; i++) {
        expect(item.offers[i].buy).toBeGreaterThanOrEqual(item.offers[i - 1].buy);
      }
    }
  });

  it("covers every stock line", () => {
    const lines = SHOPS.reduce((sum, shop) => sum + shop.stock.length, 0);
    expect(ITEMS.reduce((sum, item) => sum + item.offers.length, 0)).toBe(lines);
  });

  it("searches by name or internal name", () => {
    expect(searchItems("air rune").some((item) => item.obj === "airrune")).toBe(true);
    expect(searchItems("airrune").length).toBeGreaterThan(0);
  });
});

describe("filters", () => {
  it("reads only the values it knows", () => {
    expect(parseShopFilter({ type: "general", world: "x", q: ["rune", "b"] })).toEqual({ query: "rune", type: "general", world: "all", area: "", sort: "shop", dir: 1, page: 1 });
  });

  it("round-trips through the address", () => {
    expect(shopsHref(ALL)).toBe("/shops");
    expect(shopsHref({ ...ALL, query: "rune", type: "specialist", world: "free" })).toBe("/shops?q=rune&type=specialist&world=free");
  });

  it("matches on stock as well as names", () => {
    const found = searchShops({ ...ALL, query: "death rune" });
    expect(found.some((shop) => shop.inv === "runeshop")).toBe(true);
    expect(searchShops({ ...ALL, type: "general" }).every((shop) => shop.general)).toBe(true);
  });
});

describe("the item list", () => {
  const items = { ...ALL, sort: "item" };

  it("has a row for each shop that sells it, cheapest first", () => {
    const rows = searchOffers({ ...items, query: "chocolate bar" });
    expect(rows.length).toBeGreaterThan(1);
    expect(new Set(rows.map((row) => row.item.name))).toEqual(new Set(["Chocolate bar"]));
    expect(rows.map((row) => row.buy)).toEqual(rows.map((row) => row.buy).sort((a, b) => a - b));
  });

  it("leaves members' items out of a free world", () => {
    const rows = searchOffers({ ...items, world: "free" });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.shop.members === false && !row.item.members)).toBe(true);
  });

  it("keeps to one place", () => {
    const rows = searchOffers({ ...items, area: "Varrock" });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => shopArea(row.shop) === "Varrock")).toBe(true);
  });
});

describe("ticks", () => {
  it("reads as ticks and time", () => {
    expect(ticks(10)).toBe("10 ticks (6s)");
    expect(ticks(100)).toBe("100 ticks (1m)");
    expect(ticks(150)).toBe("150 ticks (1.5m)");
    expect(ticks(0)).toBe("never");
  });
});
