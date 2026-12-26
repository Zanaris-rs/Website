import { describe, expect, it } from "vitest";

import { FRAME_H, FRAME_W, fitScale, pageName, placeFrame } from "./stage";

describe("fitScale and placeFrame", () => {
  it("is 1 where the frame fits, never larger", () => {
    expect(fitScale({ width: 2000, height: 1200 })).toBe(1);
  });

  it("shrinks to the tighter side", () => {
    expect(fitScale({ width: FRAME_W / 2, height: 2000 })).toBeCloseTo(0.5);
    expect(fitScale({ width: 2000, height: FRAME_H / 4 })).toBeCloseTo(0.25);
  });

  it("is 0 for an empty box", () => {
    expect(fitScale({ width: 0, height: 500 })).toBe(0);
  });

  it("centres the frame", () => {
    const p = placeFrame({ width: FRAME_W + 100, height: FRAME_H + 40 });
    expect(p).toEqual({ scale: 1, x: 50, y: 20 });
  });
});

describe("pageName", () => {
  it("names a framed page by its first path part when the registry can't", () => {
    expect(pageName("/economy/items?x=1", "Page")).toBe("Economy");
    expect(pageName("/world-list", "Page")).toBe("World list");
  });

  it("keeps a name the registry knows", () => {
    expect(pageName("/news/a-post", "News")).toBe("News");
  });

  it("keeps Page for anything odd", () => {
    expect(pageName("/", "Page")).toBe("Page");
    expect(pageName("/%41bc", "Page")).toBe("Page");
  });
});
