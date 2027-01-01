import { describe, expect, it, vi } from "vitest";

import {
  clientUrl,
  parseWorldInfo,
  parseWorlds,
  pingLabel,
  pingWorld,
  playersLabel,
  type CountState,
} from "./worlds";

const world1 = {
  id: 1,
  name: "World 1",
  region: "US-East",
  members: true,
  url: "https://w1.play.zanaris.rs",
};

describe("parseWorlds", () => {
  it("accepts a valid world list", () => {
    expect(parseWorlds([world1])).toEqual([
      {
        id: 1,
        name: "World 1",
        region: "US-East",
        members: true,
        url: "https://w1.play.zanaris.rs",
      },
    ]);
  });

  it("accepts an empty list", () => {
    expect(parseWorlds([])).toEqual([]);
  });

  it("trims a trailing slash from the url", () => {
    const [world] = parseWorlds([
      { ...world1, url: "https://w1.play.zanaris.rs/" },
    ]);
    expect(world.url).toBe("https://w1.play.zanaris.rs");
  });

  it("throws when a field is missing", () => {
    const { region: _region, ...withoutRegion } = world1;
    void _region;
    expect(() => parseWorlds([withoutRegion])).toThrow(/region/);
  });

  it("throws when a field has the wrong type", () => {
    expect(() => parseWorlds([{ ...world1, members: "yes" }])).toThrow(
      /members/,
    );
  });

  it("throws when the payload is not an array", () => {
    expect(() => parseWorlds({ worlds: [world1] })).toThrow(/array/);
    expect(() => parseWorlds(null)).toThrow(/array/);
  });

  it("throws on garbage entries", () => {
    expect(() => parseWorlds(["nope"])).toThrow();
    expect(() => parseWorlds([null])).toThrow();
  });
});

describe("parseWorldInfo", () => {
  it("accepts a valid world.json payload", () => {
    expect(
      parseWorldInfo({ id: 1, members: true, players: 3, maxPlayers: 150 }),
    ).toEqual({ id: 1, members: true, players: 3, maxPlayers: 150 });
  });

  it("ignores unknown extra fields", () => {
    expect(
      parseWorldInfo({
        id: 2,
        members: false,
        players: 0,
        maxPlayers: 2000,
        uptime: 42,
      }),
    ).toEqual({ id: 2, members: false, players: 0, maxPlayers: 2000 });
  });

  it("throws when a field is missing", () => {
    expect(() => parseWorldInfo({ id: 1, members: true, players: 3 })).toThrow(
      /maxPlayers/,
    );
  });

  it("throws on garbage", () => {
    expect(() => parseWorldInfo("offline")).toThrow();
    expect(() => parseWorldInfo(null)).toThrow();
  });
});

describe("playersLabel", () => {
  it("shows an ellipsis while loading", () => {
    expect(playersLabel({ kind: "loading" })).toBe("...");
  });

  it("shows players over the maximum when known", () => {
    const state: CountState = { kind: "ok", players: 3, maxPlayers: 150 };
    expect(playersLabel(state)).toBe("3 / 150");
  });

  it("shows offline when the world could not be reached", () => {
    expect(playersLabel({ kind: "offline" })).toBe("offline");
  });
});

describe("clientUrl", () => {
  it("builds the high detail client url", () => {
    expect(clientUrl("https://w1.play.zanaris.rs", false)).toBe(
      "https://w1.play.zanaris.rs/rs2.cgi",
    );
  });

  it("builds the low detail client url", () => {
    expect(clientUrl("https://w1.play.zanaris.rs", true)).toBe(
      "https://w1.play.zanaris.rs/rs2.cgi?lowmem=1",
    );
  });

  it("does not double up a slash when the origin has one", () => {
    expect(clientUrl("https://w1.play.zanaris.rs/", false)).toBe(
      "https://w1.play.zanaris.rs/rs2.cgi",
    );
  });
});

describe("pingWorld", () => {
  /** A clock that reads out the given times in order. */
  function clock(times: number[]) {
    return () => times.shift() ?? 0;
  }
  const ok = () => Promise.resolve(new Response("{}", { status: 200 }));

  it("keeps the fastest of the samples", async () => {
    const fetcher = vi.fn<typeof fetch>(ok);
    const ms = await pingWorld("https://w1.play.zanaris.rs/", {
      samples: 3,
      now: clock([0, 80, 100, 142.4, 200, 260]),
      fetcher,
    });
    expect(ms).toBe(42);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls[0][0]).toBe("https://w1.play.zanaris.rs/world.json");
  });

  it("skips samples that fail and uses the rest", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("reset"))
      .mockResolvedValueOnce(new Response("", { status: 502 }))
      .mockImplementation(ok);
    const ms = await pingWorld("https://w1.play.zanaris.rs", {
      samples: 3,
      // Failed samples read the clock once, at the start.
      now: clock([0, 10, 20, 90]),
      fetcher,
    });
    expect(ms).toBe(70);
  });

  it("is null when the world never answers", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("down"));
    expect(await pingWorld("https://w1.play.zanaris.rs", { fetcher })).toBeNull();
  });

  it("never reports zero", async () => {
    const ms = await pingWorld("https://w1.play.zanaris.rs", {
      samples: 1,
      now: clock([0, 0.2]),
      fetcher: ok,
    });
    expect(ms).toBe(1);
  });
});

describe("pingLabel", () => {
  it("shows dots while measuring, a dash when unanswered, else milliseconds", () => {
    expect(pingLabel(undefined)).toBe("...");
    expect(pingLabel(null)).toBe("-");
    expect(pingLabel(42)).toBe("42\u00a0ms");
  });
});
