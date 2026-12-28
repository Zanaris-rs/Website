import { describe, expect, it } from "vitest";

import { PHONE_QUERY, placeGame } from "./game-frame";
import { GAME_CLIENT } from "./tree";

const box = (width: number, height: number) => ({ left: 0, top: 113, width, height });

describe("placeGame", () => {
  it("leaves the frame the size of its pane when it isn't asked to shrink", () => {
    expect(placeGame(box(388, 550), false)).toEqual({ width: 388, height: 550, scale: 1, left: 0, top: 0 });
  });

  it("leaves a pane with room for the whole client alone", () => {
    expect(placeGame(box(900, 700), true)).toEqual({ width: 900, height: 700, scale: 1, left: 0, top: 0 });
  });

  // The panes measured on an upright phone, a phone on its side, and a tablet.
  it.each([
    [388, 550],
    [748, 229],
    [637, 900],
  ])("draws the whole client inside a %i×%i pane", (width, height) => {
    const at = placeGame(box(width, height), true);
    expect(at.width).toBe(GAME_CLIENT.x);
    expect(at.height).toBe(GAME_CLIENT.y);
    expect(at.scale).toBeLessThan(1);
    expect(at.left).toBeGreaterThanOrEqual(0);
    expect(at.top).toBe(0);
    expect(at.left + at.width * at.scale).toBeLessThanOrEqual(width + 0.001);
    expect(at.height * at.scale).toBeLessThanOrEqual(height + 0.001);
  });

  it("centres the game when the height is what limits it", () => {
    const at = placeGame(box(748, 229), true);
    expect(at.left).toBeCloseTo((748 - at.width * at.scale) / 2, 5);
  });

  it("has no negative or broken size for a pane not laid out yet", () => {
    expect(placeGame(box(0, 0), true)).toEqual({ width: 0, height: 0, scale: 1, left: 0, top: 0 });
  });
});

describe("PHONE_QUERY", () => {
  it("counts a phone on its side, which is wider than the width rule", () => {
    expect(PHONE_QUERY).toContain("(pointer: coarse) and (max-height:");
  });
});
