import { describe, expect, it } from "vitest";

import { MONSTERS, type Kind, monsterById } from "@/lib/drops/drops";

import { cardDrops } from "./drops";

const kind = (drops: Kind["drops"], any: Kind["any"] = {}): Kind => ({ n: 1, at: null, src: null, tables: {}, any, drops });
const row = (item: Kind["drops"][number]["item"], n: number, d: number, via: Kind["drops"][number]["via"] = null) => ({ item, lo: 1, hi: 1, n, d, via, again: 0 });

describe("cardDrops", () => {
  it("lists the monster's own drops first, rarest first, then the shared tables'", () => {
    const drops = cardDrops(kind([row(526, 1, 1), row(995, 1, 4), row(1333, 1, 128), row(1249, 1, 5000, "rare"), row(1247, 1, 2000, "rare")]), 6);
    expect(drops.map((d) => d.item)).toEqual([1333, 995, 1249, 1247]);
  });

  it("adds up an object's rows, or takes its any", () => {
    const [summed] = cardDrops(kind([row(995, 1, 8), row(995, 1, 8)]), 6);
    expect([summed.n, summed.d]).toEqual([1, 4]);
    const [any] = cardDrops(kind([row(995, 1, 8), row(995, 1, 8)], { "995": [3, 16] }), 6);
    expect([any.n, any.d]).toEqual([3, 16]);
  });

  it("shows the always drops only when there is nothing else", () => {
    expect(cardDrops(kind([row(526, 1, 1)]), 6).map((d) => d.item)).toEqual([526]);
    expect(cardDrops(kind([]), 6)).toEqual([]);
  });

  it("pictures a clue scroll by its tier's first scroll", () => {
    const [scroll] = cardDrops(kind([row("clue:hard", 1, 64, "tertiary")]), 6);
    expect(scroll.name).toBe("Clue scroll (hard)");
    expect(typeof scroll.icon).toBe("number");
  });

  it("keeps to the limit, and every monster has a card's worth", () => {
    for (const monster of MONSTERS) {
      const drops = cardDrops(monster.kinds[0], 6);
      expect(drops.length).toBeLessThanOrEqual(6);
      if (monster.kinds[0].drops.length > 0) expect(drops.length).toBeGreaterThan(0);
    }
    expect(cardDrops(monsterById("goblin-2")!.kinds[0], 6)).toHaveLength(6);
  });
});
