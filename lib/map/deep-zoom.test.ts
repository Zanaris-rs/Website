import { describe, expect, it } from "vitest";

import { APP_CSP } from "@/lib/play/entry";

import { AREAS } from "./areas";
import { atlasHref, MAP_SHEETS, parseAtlas, sheetBounds, tileBase, tileTemplate, toLatLng, toTile } from "./deep-zoom";
import { TILE_HOST, TILE_ORIGIN } from "./tile-host";

describe("deep-zoom map", () => {
  it("names a sheet for every area", () => {
    expect(MAP_SHEETS).toHaveLength(AREAS.length);
  });

  it("puts each sheet's north-west corner at [0, 0]", () => {
    AREAS.forEach((a, i) => {
      expect(toLatLng(i, a.x, a.z + a.h)).toEqual([0, 0]);
      expect(sheetBounds(i)).toEqual([
        [-a.h, 0],
        [0, a.w],
      ]);
    });
  });

  it("turns a tile into a point and back", () => {
    const [lat, lng] = toLatLng(0, 3222, 3218);
    expect(toTile(0, lat + 0.5, lng + 0.5)).toEqual({ x: 3222, z: 3218 });
    const [ulat, ulng] = toLatLng(1, 3096, 9868);
    expect(toTile(1, ulat + 0.2, ulng + 0.9)).toEqual({ x: 3096, z: 9868 });
  });

  it("reads and writes its address", () => {
    expect(parseAtlas("3222.3218.3")).toEqual({ sheet: 0, x: 3222, z: 3218, zoom: 3 });
    expect(parseAtlas("3096.9868.-2")).toEqual({ sheet: 1, x: 3096, z: 9868, zoom: -2 });
    expect(parseAtlas(atlasHref({ x: 2400, z: 4450, zoom: 4 }).split("at=")[1])).toMatchObject({ sheet: 2 });
    // Off the map, a zoom out of range, or junk: home.
    for (const bad of [null, "", "1.1.1", "3222.3218.9", "3222.3218", "a.b.c"]) {
      expect(parseAtlas(bad)).toEqual({ sheet: 0, x: 3222, z: 3218, zoom: 1 });
    }
  });

  it("finds the tiles from the published version or an override", () => {
    expect(tileBase("", null)).toBeNull();
    expect(tileBase("", "abc123")).toBe("https://zanaris-rs.github.io/atlas-tiles/map/abc123");
    expect(tileBase("http://localhost:3000/map-tiles/x/", "abc123")).toBe("http://localhost:3000/map-tiles/x");
    expect(tileTemplate("B", 1)).toBe("B/underground/{z}/{x}/{y}.png");
  });
});

describe("the app's content policy", () => {
  // /atlas opens in a pane's frame, whose page sends no policy; should it be
  // drawn in the app itself, the app's policy must let its tiles through.
  it("lets the app draw pictures from the tile host", () => {
    expect(APP_CSP).toMatch(new RegExp(`img-src [^;]*${TILE_ORIGIN.replace(/[.]/g, "\\.")}(;| )`));
    expect(TILE_HOST.startsWith(TILE_ORIGIN)).toBe(true);
  });
});
