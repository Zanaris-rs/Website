import { describe, expect, it } from "vitest";

import { SPAWNS } from "@/lib/ground-items/spawns";
import { normaliseAddress, viewOf } from "@/lib/play/views";

import { AREAS, areaOf, atlasToMap, keepOn, mapHref, npcHref, parseMap, pinHref, questMapHref, spawnHref, toScreen, toWorld, zoomAbout, type MapQuery } from "./areas";

const read = (address: string) => parseMap(new URL(address, "http://x").searchParams);

describe("the map's address", () => {
  it("carries everything there and back, through the app's own spelling of it", () => {
    const q: MapQuery = {
      at: { x: 3222, z: 3218, zoom: 4 },
      items: "raw chicken",
      mark: ["Mining Site", "Pub/Bar", "Shrimps, sardine, herring"],
      stops: [{ x: 3222, z: 3218, level: 0 }, { x: 2965, z: 3378, level: 1 }, { x: 3222, z: 3218, level: 0 }],
      who: "lynx titan",
      off: ["run", "spells"],
      avoid: ["Prince Ali Rescue", "agility 5", "Grips' keyring"],
      npc: ["Cook", "Man"],
      quest: "troll_love",
      step: 3,
      quests: false,
      pin: { x: 3208, z: 3214, level: 0 },
    };
    const address = normaliseAddress(mapHref(q));
    expect(address).not.toBeNull();
    expect(viewOf(address!)?.kind).toBe("map");
    expect(read(address!)).toEqual(q);
  });

  it("reads nonsense as not set", () => {
    expect(read("/worldmap?at=1.1.4&from=1.2&to=1.2.9&off=legs")).toEqual({ at: null, items: "", mark: [], stops: [], who: "", off: [], avoid: [], npc: [], quest: "", step: null, quests: true, pin: null });
    expect(read("/worldmap?quest=Bad-Id&step=x&pin=1.2&quests=no")).toMatchObject({ quest: "", step: null, pin: null, quests: true });
    expect(read("/worldmap?at=3222.3218.5").at).toBeNull();
    expect(mapHref({})).toBe("/worldmap");
  });

  it("still reads the two ends a route used to have", () => {
    expect(read("/worldmap?from=3222.3218.0&to=2965.3378.1").stops).toEqual([{ x: 3222, z: 3218, level: 0 }, { x: 2965, z: 3378, level: 1 }]);
  });

  it("links to a spot, to someone and to a quest's steps", () => {
    expect(read(pinHref(3208, 3214, 1))).toMatchObject({ at: { x: 3208, z: 3214, zoom: 8 }, pin: { x: 3208, z: 3214, level: 1 } });
    expect(read(npcHref("Cook", [3208, 3214, 0]))).toMatchObject({ at: { x: 3208, z: 3214, zoom: 8 }, npc: ["Cook"] });
    expect(read(questMapHref("cook", 0, [3208, 3214, 0]))).toMatchObject({ quest: "cook", step: 0 });
    // A step means nothing without its quest.
    expect(mapHref({ step: 2 })).toBe("/worldmap");
  });

  it("shows ground items unless told not to", () => {
    expect(read("/worldmap").items).toBe("");
    expect(read(mapHref({ items: null })).items).toBeNull();
  });

  it("has a place on a sheet for every ground item", () => {
    for (const spawn of SPAWNS) expect(read(spawnHref(spawn, "Bones")).at, `${spawn.x},${spawn.z}`).not.toBeNull();
  });

  it("pins one spot, and a ground spawn on its floor", () => {
    expect(read(pinHref(3208, 3220, 2))).toMatchObject({ at: { x: 3208, z: 3220, zoom: 8 }, pin: { x: 3208, z: 3220, level: 2 } });
    expect(read(spawnHref({ x: 3208, z: 3220, level: 1 }, "Bones")).pin).toEqual({ x: 3208, z: 3220, level: 1 });
    expect(read("/worldmap?pin=3208.3220.4").pin).toBeNull();
  });
});

describe("the camera", () => {
  const c = { x: 3200.5, z: 3200.25, zoom: 4 };

  it("puts north at the top", () => {
    expect(toScreen(c, 800, 600, 3210, 3210)[1]).toBeLessThan(300);
    const [x, z] = toWorld(c, 800, 600, ...toScreen(c, 800, 600, 3190, 3240));
    expect(x).toBeCloseTo(3190, 0);
    expect(z).toBeCloseTo(3240, 0);
  });

  it("zooms about the pointer", () => {
    const before = toWorld(c, 800, 600, 100, 500);
    const after = toWorld(zoomAbout(c, 800, 600, 12, 100, 500), 800, 600, 100, 500);
    expect(after[0]).toBeCloseTo(before[0], 6);
    expect(after[1]).toBeCloseTo(before[1], 6);
  });

  it("stays on its sheet", () => {
    AREAS.forEach((a, i) => {
      const k = keepOn(i, { x: -5, z: 99999, zoom: 1 });
      expect([k.x, k.z]).toEqual([a.x, a.z + a.h]);
      expect(areaOf(...a.home)).toBe(i);
    });
  });
});

describe("the retired Atlas's links", () => {
  it("land on the same spot of the Map, at the nearest zoom it has", () => {
    expect(atlasToMap("3222.3218.2")).toBe("/worldmap?at=3222.3218.4");
    expect(atlasToMap("3222.3218.-3")).toBe("/worldmap?at=3222.3218.1");
    expect(atlasToMap("3222.3218.6")).toBe("/worldmap?at=3222.3218.16");
    expect(atlasToMap("3096.9868.3")).toBe("/worldmap?at=3096.9868.8");
  });
  it("land on the Map's home for anything else", () => {
    expect(atlasToMap(null)).toBe("/worldmap");
    expect(atlasToMap("1.1.1")).toBe("/worldmap");
    expect(atlasToMap("junk")).toBe("/worldmap");
  });
});
