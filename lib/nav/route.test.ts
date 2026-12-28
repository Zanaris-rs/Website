import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { Graph, type LinksFile, type Tile } from "./graph";
import { DEFAULTS, findRoute, type Options, type Route } from "./route";

const graph = new Graph(new Uint8Array(gunzipSync(readFileSync("public/worldnav/steps.bin"))), JSON.parse(readFileSync("public/worldnav/links.json", "utf8")) as LinksFile);
const at = (x: number, z: number, level = 0): Tile => ({ x, z, level });
const LUMBRIDGE = at(3222, 3218);
const VARROCK = at(3213, 3424);
const FALADOR = at(2965, 3378);
const KARAMJA = at(2956, 3146);
const ON_FOOT: Options = { ...DEFAULTS, spells: false, jewellery: false };

const go = (from: Tile, to: Tile, options: Options = ON_FOOT): Route => {
  const route = findRoute(graph, from, to, options);
  if (!route) throw new Error("no way there");
  return route;
};

describe("the quickest way", () => {
  it("joins up, and its legs add up to it", () => {
    for (const [a, b] of [[LUMBRIDGE, VARROCK], [LUMBRIDGE, FALADOR], [VARROCK, KARAMJA]] as const) {
      const route = go(a, b);
      expect(route.from).toEqual(a);
      expect(route.to).toEqual(b);
      let here = route.from;
      let ticks = 0;
      for (const leg of route.legs) {
        expect(leg.from).toEqual(here);
        here = leg.to;
        ticks += leg.ticks;
        if (leg.kind !== "walk") continue;
        expect(leg.path).toHaveLength(leg.tiles + 1);
        leg.path.slice(1).forEach((t, i) => expect(Math.max(Math.abs(t.x - leg.path[i].x), Math.abs(t.z - leg.path[i].z))).toBe(1));
      }
      expect(here).toEqual(route.to);
      expect(route.ticks).toBe(Math.ceil(ticks));
    }
  });

  it("takes twice as long to walk where there is nothing else to do", () => {
    const run = go(LUMBRIDGE, VARROCK);
    expect(go(LUMBRIDGE, VARROCK, { ...ON_FOOT, run: false }).ticks).toBeGreaterThan(run.ticks * 1.8);
  });

  it("is never slower for being allowed more", () => {
    expect(go(LUMBRIDGE, FALADOR, DEFAULTS).ticks).toBeLessThanOrEqual(go(LUMBRIDGE, FALADOR).ticks);
    expect(go(LUMBRIDGE, FALADOR).ticks).toBeLessThanOrEqual(go(LUMBRIDGE, FALADOR, { ...ON_FOOT, members: false }).ticks);
  });
});

describe("what a way asks for", () => {
  it("casts a spell only with the level for it", () => {
    const cast = go(LUMBRIDGE, FALADOR, { ...DEFAULTS, jewellery: false });
    expect(cast.legs[0]).toMatchObject({ kind: "teleport", name: "Falador teleport" });
    expect(cast.needs.map((n) => n.label)).toContain("37 Magic");
    const novice = go(LUMBRIDGE, FALADOR, { ...DEFAULTS, jewellery: false, levels: { magic: 36 } });
    expect(novice.legs.some((l) => l.kind === "teleport" && l.name === "Falador teleport")).toBe(false);
  });

  it("does without whatever it is told to, one thing at a time", () => {
    const avoid: string[] = [];
    for (let n = 0; n < 12; n++) {
      const route = go(LUMBRIDGE, FALADOR, { ...DEFAULTS, avoid });
      if (route.needs.length === 0) return;
      for (const need of route.needs) expect(avoid).not.toContain(need.key);
      avoid.push(route.needs[0].key);
    }
    throw new Error("still asking for things after twelve were ruled out");
  });

  it("keeps a free player off members' ground", () => {
    expect(findRoute(graph, LUMBRIDGE, at(2661, 3301), { ...DEFAULTS, members: false })).toBeNull();
    expect(findRoute(graph, LUMBRIDGE, at(2661, 3301), DEFAULTS)).not.toBeNull();
  });
});
