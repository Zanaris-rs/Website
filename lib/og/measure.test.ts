import { describe, expect, it } from "vitest";

import { fitScale, textWidth } from "./measure";

describe("textWidth", () => {
  it("adds the client's advances", () => {
    expect(textWidth("b12", "")).toBe(0);
    expect(textWidth("b12", "ii")).toBe(2 * textWidth("b12", "i"));
    expect(textWidth("b12", "Zanaris")).toBeGreaterThan(textWidth("p12", "Zanaris"));
  });
});

describe("fitScale", () => {
  it("picks the largest scale that fits, else the smallest offered", () => {
    const width = textWidth("b12", "Zezima");
    expect(fitScale("b12", "Zezima", width * 6, [6, 5, 4])).toBe(6);
    expect(fitScale("b12", "Zezima", width * 6 - 1, [6, 5, 4])).toBe(5);
    expect(fitScale("b12", "Zezima", 1, [6, 5, 4])).toBe(4);
  });
});
