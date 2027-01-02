import { describe, expect, it } from "vitest";

import { QUESTS } from "@/lib/quests/quests";

import { bestWayText } from "./best";
import { isNamed, itemHref, itemOfSlug, itemsHref } from "./href";
import { bestWay, hasWays, waysOf, type ItemWays } from "./ways";

describe("an item's address", () => {
  it("is the market's slug under /items, for any item the game names", () => {
    expect(itemHref(1925)).toBe("/items/bucket-1925");
    expect(itemHref(1791)).toBe("/items/unfired-bowl-1791");
    expect(itemOfSlug("unfired-bowl-1791")).toEqual({ id: 1791, slug: "unfired-bowl-1791" });
  });

  it("reads a note as its item, and other words as the item they end in", () => {
    expect(itemOfSlug("380")).toEqual({ id: 379, slug: "lobster-379" });
    expect(itemHref(380)).toBe("/items/lobster-379");
    expect(itemOfSlug("anything-379")?.slug).toBe("lobster-379");
  });

  it("names nothing for an id the game does not name, or no id", () => {
    expect(itemOfSlug("lobster")).toBeNull();
    expect(itemOfSlug("99999")).toBeNull();
    expect(isNamed(-1)).toBe(false);
  });

  it("searches with what was typed", () => {
    expect(itemsHref()).toBe("/items");
    expect(itemsHref(" raw chicken ")).toBe("/items?q=raw%20chicken");
  });
});

describe("every way to get an item", () => {
  it("lists shops cheapest first, drops likeliest first, and where it lies", () => {
    const bucket = waysOf(1925);
    expect(bucket.name).toBe("Bucket");
    expect(bucket.shops.length).toBeGreaterThan(5);
    expect(bucket.shops.map((s) => s.price)).toEqual([...bucket.shops.map((s) => s.price)].sort((a, b) => a - b));
    expect(bucket.drops.map((d) => d.n / d.d)).toEqual([...bucket.drops.map((d) => d.n / d.d)].sort((a, b) => b - a));
    expect(bucket.ground.length).toBeGreaterThan(0);
    expect(bucket.ground[0].map).toMatch(/^\/worldmap\?at=\d+\.\d+\.8&items=Bucket&pin=\d+\.\d+\.\d$/);
    expect(bucket.respawn).not.toBeNull();
  });

  it("puts the ground outside the wilderness first", () => {
    const planks = waysOf(960).ground;
    const firstWild = planks.findIndex((g) => g.wild > 0);
    expect(firstWild).toBeGreaterThan(0);
    expect(planks.slice(firstWild).every((g) => g.wild > 0)).toBe(true);
  });

  it("reads a note's ways as its item's", () => {
    expect(waysOf(380)).toEqual(waysOf(379));
  });

  it("has nothing for an item that is only made", () => {
    const bowl = waysOf(1791);
    expect([bowl.shops, bowl.drops, bowl.ground]).toEqual([[], [], []]);
    expect(hasWays(1791)).toBe(false);
    expect(bestWay(bowl, false)).toBeNull();
  });
});

describe("the quickest way", () => {
  const ways = (patch: Partial<ItemWays>): ItemWays => ({ id: 1, name: "Thing", shops: [], drops: [], ground: [], respawn: null, ...patch });
  const shop = (price: number, free: boolean) => ({ href: `/shops/s${price}`, shop: `Shop ${price}`, area: "Falador", keeper: null, price, stock: 5, free });
  const spot = (area: string, wild: number, free: boolean) => ({ area, spots: 3, count: 1, wild, free, map: `/worldmap?pin=${area}` });
  const drop = (monster: string, n: number, d: number, placed = true) => ({
    href: `/drops/${monster}`,
    monster,
    level: 2,
    n,
    d,
    rate: n >= d ? "Always" : `${n}/${d}`,
    lo: 1,
    hi: 1,
    shared: false,
    near: placed ? "near Lumbridge" : null,
    map: placed ? "/worldmap" : null,
    count: 4,
  });

  it("buys first, then a sure drop, then the ground, then a chance, then the wilderness", () => {
    expect(bestWay(ways({ shops: [shop(3, true)], drops: [drop("Goblin", 1, 1)], ground: [spot("Lumbridge", 0, true)] }), false)?.how).toBe("shop");
    expect(bestWay(ways({ drops: [drop("Cow", 1, 1)], ground: [spot("Lumbridge", 0, true)] }), false)).toMatchObject({ how: "drop", monster: "Cow" });
    expect(bestWay(ways({ drops: [drop("Goblin", 1, 8)], ground: [spot("Lumbridge", 0, true)] }), false)).toMatchObject({ how: "ground", area: "Lumbridge" });
    expect(bestWay(ways({ drops: [drop("Goblin", 1, 8)], ground: [spot("Graveyard", 20, true)] }), false)).toMatchObject({ how: "drop", rate: "1/8" });
    expect(bestWay(ways({ ground: [spot("Graveyard", 20, true)] }), false)).toMatchObject({ how: "ground", area: "Graveyard, in the Wilderness" });
  });

  it("skips a monster the map doesn't place", () => {
    expect(bestWay(ways({ drops: [drop("Quest boss", 1, 1, false)] }), false)).toBeNull();
  });

  it("gives a free quest a free world's way first, and marks a members' one", () => {
    const both = ways({ shops: [shop(2, false)], ground: [spot("Lumbridge", 0, true)] });
    expect(bestWay(both, true)).toMatchObject({ how: "ground", area: "Lumbridge" });
    expect(bestWay(both, false)).toMatchObject({ how: "shop", gp: 2 });
    const only = bestWay(ways({ shops: [shop(2, false)] }), true);
    expect(only).toMatchObject({ how: "shop", members: true });
    expect(bestWayText(only!)).toBe("2 gp · Shop 2, Falador (members)");
  });

  it("is worded for a guide", () => {
    expect(bestWayText({ how: "shop", gp: 3, shop: "Rising Sun Inn", area: "Falador", href: "/shops/x" })).toBe("3 gp · Rising Sun Inn, Falador");
    expect(bestWayText({ how: "drop", monster: "Goblin", rate: "1/8", href: "/drops/goblin-2" })).toBe("Goblin drops it · 1/8");
    expect(bestWayText({ how: "ground", area: "Lumbridge", href: "/worldmap" })).toBe("On the ground · Lumbridge");
  });

  it("is what every quest guide was stamped with", () => {
    for (const quest of QUESTS) {
      for (const item of quest.items ?? []) {
        if (item.id === 995 || item.id < 0) continue;
        expect(item.slug, `${quest.id}: ${item.name}`).toBe(itemHref(item.id).slice("/items/".length));
        expect(item.get ?? null, `${quest.id}: ${item.name}`).toEqual(bestWay(waysOf(item.id), !quest.members));
      }
    }
  });
});
