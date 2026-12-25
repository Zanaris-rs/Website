import { describe, expect, it } from "vitest";

import { guardedUrl } from "./refresh-guard";

const o = "https://zanaris.rs";

describe("guardedUrl", () => {
  it("sends the app's own refresh of a place's address to the app", () => {
    expect(guardedUrl("https://zanaris.rs/adventurer/zezima?_rsc=ab12", o, true)).toBe(
      "https://zanaris.rs/play?_rsc=ab12&at=%2Fadventurer%2Fzezima",
    );
  });

  it("keeps the place's own query in the address it names", () => {
    expect(guardedUrl("/adventurer/zezima?show=posts&_rsc=x", o, true)).toBe(
      "https://zanaris.rs/play?_rsc=x&at=%2Fadventurer%2Fzezima%3Fshow%3Dposts",
    );
  });

  it("leaves the app's own address, other fetches and other sites alone", () => {
    expect(guardedUrl("https://zanaris.rs/play?at=%2F&_rsc=x", o, true)).toBeNull();
    expect(guardedUrl("https://zanaris.rs/api/play/view?at=%2Fclans", o, false)).toBeNull();
    expect(guardedUrl("https://zanaris.rs/adventurer/zezima", o, false)).toBeNull();
    expect(guardedUrl("https://elsewhere.example/adventurer/zezima", o, true)).toBeNull();
  });
});
