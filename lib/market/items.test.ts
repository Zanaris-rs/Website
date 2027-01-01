import { describe, expect, it } from "vitest";

import { isListable, LISTABLE_IDS, listableId, searchListable } from "./items";

describe("isListable", () => {
  it("takes tradeable items", () => {
    expect(isListable(379)).toBe(true); // Lobster
    expect(isListable(1038)).toBe(true); // Red partyhat
  });

  it("refuses an item the game will not let you trade", () => {
    expect(isListable(3)).toBe(false); // Nulodion's notes.
  });

  it("refuses coins, because a price is in coins", () => {
    expect(isListable(995)).toBe(false);
  });

  it("refuses a bank note itself, and nonsense ids", () => {
    expect(isListable(380)).toBe(false); // Lobster (noted)
    expect(isListable(-1)).toBe(false);
    expect(isListable(1.5)).toBe(false);
    expect(isListable(999999)).toBe(false);
  });
});

describe("listableId", () => {
  it("folds a note to the item it notes", () => {
    expect(listableId(380)).toBe(379);
  });

  it("is the id itself for a listable item, and null otherwise", () => {
    expect(listableId(379)).toBe(379);
    expect(listableId(3)).toBeNull();
    expect(listableId(995)).toBeNull();
  });
});

describe("searchListable", () => {
  it("puts names that start with the query first", () => {
    const found = searchListable("lobster");
    expect(found.indexOf(379)).toBeGreaterThanOrEqual(0);
    expect(found.indexOf(377)).toBeGreaterThan(found.indexOf(379)); // Raw lobster after Lobster
  });

  it("is case-insensitive and trims", () => {
    expect(searchListable("  LOBSTER ")).toEqual(searchListable("lobster"));
  });

  it("finds nothing for an empty query", () => {
    expect(searchListable("")).toEqual([]);
    expect(searchListable("   ")).toEqual([]);
  });

  it("stops at the limit", () => {
    expect(searchListable("a", 5)).toHaveLength(5);
  });
});

describe("LISTABLE_IDS", () => {
  it("is sorted and holds no notes", () => {
    const sorted = [...LISTABLE_IDS].sort((a, b) => a - b);
    expect(LISTABLE_IDS).toEqual(sorted);
    expect(LISTABLE_IDS).not.toContain(380);
  });
});
