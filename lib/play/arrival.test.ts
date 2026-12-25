import { describe, expect, it } from "vitest";

import { arrivalAfter, arrivalStep } from "./arrival";

describe("arrival", () => {
  it("starts a browser that has never been here at the disclaimer", () => {
    expect(arrivalStep(null)).toBe("disclaimer");
  });

  it("goes on to the welcome once the disclaimer is read", () => {
    expect(arrivalStep(arrivalAfter("disclaimer"))).toBe("welcome");
  });

  it("goes straight to the app once both are read", () => {
    expect(arrivalStep(arrivalAfter("welcome"))).toBe(null);
  });

  it("starts again at the disclaimer for anything it does not recognise", () => {
    expect(arrivalStep("yes")).toBe("disclaimer");
    expect(arrivalStep("")).toBe("disclaimer");
  });
});
