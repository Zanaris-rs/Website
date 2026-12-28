import { describe, expect, it } from "vitest";

import { kindsOf, sortsAt } from "./kinds";

const names = ["Mining Site", "Anvil", "General Store"];
const nothing = { names, places: [] };

describe("the kinds of place", () => {
  // One of the client's mining symbols, near the rocks east of Varrock.
  const kinds = kindsOf([{ names, places: [{ symbol: 0, x: 3287, z: 3366 }, { symbol: 1, x: 3188, z: 3425 }, { symbol: 2, x: 3216, z: 3414 }] }, nothing, nothing]);
  const kind = (name: string) => kinds.find((k) => k.name === name)!;

  it("adds what the client has no symbol on, and only that", () => {
    const mines = kind("Mining Site");
    expect(mines.at.length).toBe(mines.added.length + 1);
    expect(mines.added.length).toBeGreaterThan(0);
    expect(mines.added.every((p) => Math.max(Math.abs(p.x - 3287), Math.abs(p.z - 3366)) > 12)).toBe(true);
  });

  it("says which rocks a mining site has", () => {
    expect(sortsAt(kinds, kind("Mining Site"), { x: 3287, z: 3366 }).join()).toMatch(/Copper ×\d.*Iron ×\d/);
    expect(sortsAt(kinds, kind("Anvil"), { x: 3188, z: 3425 })).toEqual([]);
  });

  it("names each once, since the address holds the name", () => {
    expect(new Set(kinds.map((k) => k.name)).size).toBe(kinds.length);
    expect(kinds.every((k) => k.at.length > 0 && !k.name.includes("_"))).toBe(true);
    expect(kind("General Store").group).toBe("Shops");
  });
});
