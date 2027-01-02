import { describe, expect, it } from "vitest";

import { APP_CSP } from "@/lib/play/entry";

import { tileBase, TILE_HOST, TILE_ORIGIN } from "./tile-host";

describe("the map's tile host", () => {
  it("finds the tiles from the published version or an override", () => {
    expect(tileBase("", null)).toBeNull();
    expect(tileBase("", "abc123")).toBe(`${TILE_HOST}/map/abc123`);
    expect(tileBase("/map-tiles/abc123/", "zzz")).toBe("/map-tiles/abc123");
  });

  // The Map pane is drawn in the app itself, so the app's policy is the one
  // its tiles must get through.
  it("is allowed by the app's content policy", () => {
    expect(APP_CSP).toMatch(new RegExp(`img-src [^;]*${TILE_ORIGIN.replace(/[.]/g, "\\.")}(;| )`));
    expect(TILE_HOST.startsWith(TILE_ORIGIN)).toBe(true);
  });
});
