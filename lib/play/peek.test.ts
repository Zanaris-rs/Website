import { describe, expect, it } from "vitest";

import { combatText, type DropCandidate, marketSides, notableDrops, peekTarget } from "./peek";

describe("which links have a peek card", () => {
  it("reads a log, and the hiscores' player page, as that player", () => {
    expect(peekTarget("/adventurer/zezima")).toEqual({ kind: "player", key: "zezima", address: "/adventurer/zezima" });
    expect(peekTarget("/hiscores/player/zezima")).toMatchObject({ kind: "player", key: "zezima" });
    expect(peekTarget("/adventurer/zezima?show=quests")).toMatchObject({ kind: "player", address: "/adventurer/zezima" });
  });

  it("reads an item's place, and not its search", () => {
    expect(peekTarget("/items/lobster-379")).toEqual({ kind: "item", key: "lobster-379", address: "/items/lobster-379" });
    expect(peekTarget("/items/unfired-bowl-1791")).toMatchObject({ kind: "item", key: "unfired-bowl-1791" });
    expect(peekTarget("/items")).toBeNull();
    expect(peekTarget("/items?q=lobster")).toBeNull();
  });

  it("reads an item's market page, not the market's own pages", () => {
    expect(peekTarget("/market/lobster-379")).toEqual({ kind: "item", key: "lobster-379", address: "/market/lobster-379" });
    expect(peekTarget("/market/379")).toMatchObject({ kind: "item", key: "379" });
    expect(peekTarget("/market/mine")).toBeNull();
    expect(peekTarget("/market/about")).toBeNull();
    expect(peekTarget("/market/post?item=379")).toBeNull();
    expect(peekTarget("/market?q=lobster")).toBeNull();
  });

  it("reads a monster's drop table, not the lists", () => {
    expect(peekTarget("/drops/goblin-2")).toEqual({ kind: "monster", key: "goblin-2", address: "/drops/goblin-2" });
    expect(peekTarget("/drops/man-2.2")).toMatchObject({ kind: "monster", key: "man-2.2" });
    expect(peekTarget("/drops")).toBeNull();
    expect(peekTarget("/drops/items?q=lobster")).toBeNull();
  });

  it("has no card for anything else", () => {
    for (const address of ["/hiscores", "/adventurers", "/clan/zanaris", "/shops/items?q=lobster", "/quests/cook", "https://example.com/adventurer/x", ""]) {
      expect(peekTarget(address)).toBeNull();
    }
  });
});

describe("a peek card's facts", () => {
  it("says a combat level as one number once it is exact", () => {
    expect(combatText({ min: 42, max: 42 })).toBe("42");
    expect(combatText({ min: 3, max: 18 })).toBe("3–18");
  });

  it("takes the cheapest seller and the highest buyer", () => {
    const sides = marketSides([
      { side: "sell", price: 235 },
      { side: "sell", price: 228 },
      { side: "buy", price: 200 },
      { side: "buy", price: 215 },
      { side: "sell", price: 240 },
    ]);
    expect(sides).toEqual({ sell: { price: 228, offers: 3 }, buy: { price: 215, offers: 2 } });
    expect(marketSides([])).toEqual({ sell: null, buy: null });
  });

  it("names a monster's own drops, the valuable ones first, what always drops last", () => {
    const drop = (name: string, n: number, d: number, worth: number, own = true): DropCandidate => ({ own, n, d, worth, drop: { name, icon: null, rate: `${n}/${d}` } });
    const picked = notableDrops([
      drop("Bones", 1, 1, 1),
      drop("Coins", 20, 128, 5),
      drop("Goblin mail", 5, 128, 40),
      drop("Rune spear", 1, 1000, 50000, false),
      drop("Bronze sq shield", 3, 128, 40),
      drop("Brass necklace", 1, 128, 30),
    ]);
    expect(picked.map((d) => d.name)).toEqual(["Bronze sq shield", "Goblin mail", "Brass necklace"]);
    expect(notableDrops([drop("Bones", 1, 1, 1), drop("Coins", 20, 128, 5)]).map((d) => d.name)).toEqual(["Coins", "Bones"]);
  });
});
