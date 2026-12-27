import { describe, expect, it } from "vitest";

import {
  AREAS,
  ITEMS,
  RULES,
  SPAWNS,
  busyRespawn,
  filterSpawns,
  formatRespawn,
  itemOf,
  onFreeWorlds,
  parseQuery,
  queryHref,
  rollup,
  sortItems,
  sortSpawns,
} from "./spawns";

describe("spawns.json", () => {
  it("has an item for every spawn, and a place for every spawn", () => {
    expect(SPAWNS.length).toBeGreaterThan(1000);
    for (const spawn of SPAWNS) {
      expect(ITEMS.has(spawn.id)).toBe(true);
      expect(spawn.area).not.toBe("");
    }
  });

  it("states the engine's rules it was generated against", () => {
    expect(RULES.tickMs).toBe(600);
    expect(RULES.defaultRespawn).toBe(100);
    expect(RULES.high).toEqual([6, 10]);
    expect(RULES.low).toEqual([4, 10]);
  });

  it("prices coins as unalchable and bones at the floor of one coin", () => {
    expect(ITEMS.get(995)?.high).toBeNull();
    expect(ITEMS.get(526)?.high).toBe(1);
  });
});

describe("parseQuery", () => {
  it("reads nothing as the default view", () => {
    const query = parseQuery({});
    expect(query).toMatchObject({ q: "", area: "", world: "", level: null, wild: "", view: "spawns", sort: "item", dir: 1, page: 1 });
  });

  it("ignores values the form never offers", () => {
    const query = parseQuery({ area: "Atlantis", level: "7", world: "both", sort: "drop table", page: "-3" });
    expect(query).toMatchObject({ area: "", level: null, world: "", sort: "item", page: 1 });
  });

  it("starts value columns biggest first", () => {
    expect(parseQuery({ sort: "high" }).dir).toBe(-1);
    expect(parseQuery({ sort: "high", dir: "asc" }).dir).toBe(1);
  });
});

describe("queryHref", () => {
  it("leaves defaults out of the URL and round-trips the rest", () => {
    expect(queryHref(parseQuery({}))).toBe("/grounditems");
    const query = parseQuery({ q: "bones", world: "free", level: "0", view: "items", sort: "total", page: "2" });
    const href = queryHref(query);
    const params = Object.fromEntries(new URLSearchParams(href.split("?")[1]));
    expect(parseQuery(params)).toEqual(query);
  });
});

describe("filterSpawns", () => {
  it("matches by name or exact id", () => {
    const byName = filterSpawns(parseQuery({ q: "bones" }));
    expect(byName.length).toBeGreaterThan(0);
    expect(byName.every((spawn) => itemOf(spawn).name.toLowerCase().includes("bones"))).toBe(true);
    expect(filterSpawns(parseQuery({ q: "995" })).every((spawn) => spawn.id === 995)).toBe(true);
  });

  it("splits free and members worlds without overlap", () => {
    const free = filterSpawns(parseQuery({ world: "free" }));
    const members = filterSpawns(parseQuery({ world: "members" }));
    expect(free.length + members.length).toBe(SPAWNS.length);
    expect(free.every(onFreeWorlds)).toBe(true);
  });

  it("filters by area, level and the wilderness", () => {
    const area = AREAS[0];
    expect(filterSpawns(parseQuery({ area })).every((spawn) => spawn.area === area)).toBe(true);
    expect(filterSpawns(parseQuery({ level: "1" })).every((spawn) => spawn.level === 1)).toBe(true);
    expect(filterSpawns(parseQuery({ wild: "in" })).every((spawn) => spawn.wild > 0)).toBe(true);
  });
});

describe("rollup and sorting", () => {
  it("counts each item once, with its spawns and their total", () => {
    const rows = rollup(SPAWNS);
    expect(rows.reduce((sum, row) => sum + row.spawns, 0)).toBe(SPAWNS.length);
    expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
  });

  it("puts unalchable items last whichever way the price runs", () => {
    const tail = (prices: (number | null)[]) => prices.slice(prices.findIndex((price) => price === null));
    for (const dir of [1, -1] as const) {
      const items = sortItems(rollup(SPAWNS), "high", dir).map((row) => row.item.high);
      expect(items).toContain(null);
      expect(tail(items).every((price) => price === null)).toBe(true);
      const spawns = sortSpawns([...SPAWNS], "low", dir).map((spawn) => itemOf(spawn).low);
      expect(tail(spawns).every((price) => price === null)).toBe(true);
    }
  });
});

describe("respawn words", () => {
  it("reads ticks as the time a player waits", () => {
    expect(formatRespawn(100)).toBe("1 min");
    expect(formatRespawn(25)).toBe("15 s");
    expect(formatRespawn(95)).toBe("57 s");
    expect(formatRespawn(2)).toBe("1.2 s");
  });

  it("halves at 2,000 players online, rounding down", () => {
    expect(busyRespawn(100)).toBe(50);
    expect(busyRespawn(95)).toBe(47);
  });
});
