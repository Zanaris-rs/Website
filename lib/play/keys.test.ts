import { describe, expect, it } from "vitest";

import { isApplePlatform } from "./keys";

describe("isApplePlatform", () => {
  it("knows a Mac, an iPhone and an iPad", () => {
    for (const p of ["MacIntel", "macOS", "iPhone", "iPad"]) expect(isApplePlatform(p)).toBe(true);
  });

  it("leaves everything else on Ctrl", () => {
    for (const p of ["Win32", "Windows", "Linux x86_64", "Android", "Chrome OS", ""]) expect(isApplePlatform(p)).toBe(false);
  });
});
