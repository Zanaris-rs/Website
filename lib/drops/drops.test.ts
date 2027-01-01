import { describe, expect, it } from "vitest";

import { NPCS } from "@/lib/calc/combat";

import { MONSTERS, dropName, dropsHref, monsterById, parseDropFilter, placeNear, rateText, rateTitle, searchMonsters, searchSources, sections, type Drop } from "./drops";

const sum = (drops: readonly Drop[]) => drops.reduce((total, d) => total + d.n / d.d, 0);

describe("the drop table", () => {
  it("has a monster for every entry, by the combat calculator's ids", () => {
    expect(MONSTERS.length).toBeGreaterThan(300);
    const ids = new Set(NPCS.map((n) => n.id));
    for (const m of MONSTERS) expect(ids.has(m.id)).toBe(true);
  });

  it("keeps every chance a proper fraction in lowest terms", () => {
    const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
    for (const m of MONSTERS)
      for (const k of m.kinds)
        for (const d of k.drops) {
          expect(d.n).toBeGreaterThan(0);
          expect(d.n).toBeLessThanOrEqual(d.d);
          expect(gcd(d.n, d.d)).toBe(1);
          expect(d.lo).toBeLessThanOrEqual(d.hi);
        }
  });

  it("never gives more from a shared table than the roll onto it", () => {
    for (const m of MONSTERS)
      for (const k of m.kinds)
        for (const part of sections(k)) {
          if (!part.chance) continue;
          expect(sum(part.drops)).toBeLessThanOrEqual(part.chance[0] / part.chance[1] + 1e-12);
        }
  });

  it("lists a monster that drops first, where faces drop apart", () => {
    for (const m of MONSTERS) if (m.kinds.length > 1) expect(m.kinds[0].drops.length).toBeGreaterThan(0);
  });
});

describe("chances in words", () => {
  it("reads as the scripts have them, finer ones as one in so many", () => {
    expect(rateText(1, 1)).toBe("Always");
    expect(rateText(1, 128)).toBe("1/128");
    expect(rateText(3, 128)).toBe("3/128");
    expect(rateText(23, 512)).toBe("1/22");
    expect(rateText(3, 16384)).toBe("1/5,461");
    expect(rateText(9, 64)).toBe("9/64");
    expect(rateText(7, 20)).toBe("7/20");
    expect(rateText(300, 1024)).toBe("1/3.4");
  });

  it("gives the exact fraction in the title", () => {
    expect(rateTitle(1, 128)).toBe("1 in 128 kills (0.78%)");
    expect(rateTitle(3, 16384)).toBe("3 in 16,384 kills (0.018%)");
  });

  it("names a clue scroll by its tier", () => {
    expect(dropName("clue:hard")).toBe("Clue scroll (hard)");
  });
});

describe("the lists", () => {
  it("finds a monster by name, and by level", () => {
    const found = searchMonsters(parseDropFilter({ q: "goblin" }));
    expect(found.length).toBeGreaterThan(1);
    expect(found.every((m) => m.name.toLowerCase().includes("goblin"))).toBe(true);
  });

  it("finds who drops an item, most likely first, one row per monster", () => {
    const rows = searchSources(parseDropFilter({ q: "big bones" }, ["rate", "item", "monster", "level"]));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].n / rows[0].d).toBe(1);
    const keys = rows.map((r) => `${r.monster.id}|${r.item}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1].n / rows[i - 1].d).toBeGreaterThanOrEqual(rows[i].n / rows[i].d);
  });

  it("adds a monster's rows of one item together", () => {
    const goblin = MONSTERS.find((m) => m.kinds[0].drops.filter((d) => d.item === 995).length > 1 && !m.kinds[0].any["995"])!;
    const coins = searchSources(parseDropFilter({ q: "coins" }, ["rate"])).find((r) => r.monster.id === goblin.id)!;
    expect(coins.n / coins.d).toBeCloseTo(sum(goblin.kinds[0].drops.filter((d) => d.item === 995)), 12);
  });

  it("never says an item drops more often than always, however many piles", () => {
    for (const row of searchSources(parseDropFilter({ q: "bones" }, ["rate"]))) expect(row.n).toBeLessThanOrEqual(row.d);
    for (const m of MONSTERS)
      for (const k of m.kinds) {
        const items = new Set(k.drops.map((d) => String(d.item)));
        for (const item of items) {
          const [n, d] = k.any[item] ?? [k.drops.filter((x) => String(x.item) === item).reduce((t, x) => t + x.n / x.d, 0), 1];
          expect(n / d).toBeLessThanOrEqual(1 + 1e-12);
        }
      }
  });

  it("lists nothing for a single letter", () => {
    expect(searchSources(parseDropFilter({ q: "a" }, ["rate"]))).toEqual([]);
  });

  it("writes an address with only what is not at its default", () => {
    expect(dropsHref(parseDropFilter({}))).toBe("/drops");
    expect(dropsHref(parseDropFilter({ q: "man", sort: "worth" }))).toBe("/drops?q=man&sort=worth");
    expect(dropsHref(parseDropFilter({ sort: "worth", dir: "asc" }))).toBe("/drops?sort=worth&dir=asc");
    expect(dropsHref(parseDropFilter({}, ["rate", "item"]), "/drops/items")).toBe("/drops/items");
    expect(dropsHref({ ...parseDropFilter({ q: "rune" }, ["rate", "item"]), page: 2 }, "/drops/items")).toBe("/drops/items?q=rune&page=2");
  });

  it("reads a monster by its id", () => {
    expect(monsterById(MONSTERS[0].id)).toBe(MONSTERS[0]);
    expect(monsterById("nobody-1")).toBeNull();
  });
});

describe("where a monster stands", () => {
  it("names the nearest place on the map, or the one above a dungeon", () => {
    expect(placeNear([3222, 3218])).toBe("near Lumbridge");
    expect(placeNear([3222, 9618])).toBe("under Lumbridge");
    expect(placeNear([2400, 4450])).toBeNull();
  });
});
