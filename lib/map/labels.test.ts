import { describe, expect, it } from "vitest";

import { parseMap } from "./areas";
import { findPlaces, labelHref, MAP_LABELS } from "./labels";

describe("the map's place names", () => {
  it("are the client's names, on the map, without its notes", () => {
    expect(MAP_LABELS.length).toBeGreaterThan(100);
    expect(MAP_LABELS.some((l) => l.name.startsWith("("))).toBe(false);
    expect(MAP_LABELS.find((l) => l.name === "Varrock")).toMatchObject({ size: 1 });
  });

  it("open the map on themselves, closer for a smaller place", () => {
    for (const l of MAP_LABELS) {
      const { at } = parseMap(new URL(labelHref(l), "http://x").searchParams);
      expect(at, l.name).toMatchObject({ x: l.x, z: l.z });
    }
    const zoom = (name: string) => parseMap(new URL(labelHref(MAP_LABELS.find((l) => l.name === name)!), "http://x").searchParams).at?.zoom;
    expect([zoom("Morytania"), zoom("Varrock"), zoom("Zoo")]).toEqual([2, 4, 6]);
  });

  it("are found from the start of a word, the bigger place first", () => {
    expect(findPlaces("v")).toEqual([]);
    expect(findPlaces("var").map((l) => l.name)).toEqual(["Varrock"]);
    expect(findPlaces("ard").map((l) => l.name)).toEqual(["East Ardougne", "West Ardougne"]);
    expect(findPlaces("guild", 3).map((l) => l.name)).toEqual(["Champions' Guild", "Cooks' Guild", "Crafting Guild"]);
    expect(findPlaces("gnome  str").map((l) => l.name)).toEqual(["Tree Gnome Stronghold"]);
    expect(findPlaces("knights").map((l) => l.name)).toEqual(["Black Knights' Fortress", "White Knights' Castle"]);
  });
});
