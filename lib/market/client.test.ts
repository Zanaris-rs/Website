import { describe, expect, it } from "vitest";

import { marketPane, ownOffer, parseMineBody, parseOffersBody, withFreshness } from "./client";

const offer = {
  id: 7,
  side: "sell",
  item: 379,
  quantity: 400,
  price: 210,
  note: "Draynor",
  postedAt: "2027-01-01T10:00:00.000Z",
  bumpedAt: "2027-01-01T10:00:00.000Z",
  username: "zezima",
  presence: { kind: "online", world: 1 },
};

describe("parseOffersBody", () => {
  it("reads the board's answer", () => {
    expect(parseOffersBody({ offers: [offer] })).toEqual([offer]);
  });

  it("drops rows it cannot read instead of drawing them wrong", () => {
    expect(parseOffersBody({ offers: [offer, { ...offer, side: "swap" }, { ...offer, price: "210" }, null] })).toEqual([offer]);
  });

  it("throws on an answer that is not a board", () => {
    expect(() => parseOffersBody({ error: "unavailable" })).toThrow();
    expect(() => parseOffersBody(null)).toThrow();
  });
});

describe("parseMineBody", () => {
  const mine = { ...offer, state: "removed", staffReason: "Price manipulation", staffRemovedAt: "2027-01-01T11:00:00.000Z", expiresAt: "2027-01-08T10:00:00.000Z" };
  delete (mine as Partial<typeof offer>).username;
  delete (mine as Partial<typeof offer>).presence;

  it("reads your offers", () => {
    expect(parseMineBody({ mine: [mine] })).toEqual([mine]);
  });

  it("drops a row with a state it does not know", () => {
    expect(parseMineBody({ mine: [{ ...mine, state: "sold" }] })).toEqual([]);
  });

  it("throws without a list", () => {
    expect(() => parseMineBody({ error: "no_cookie" })).toThrow();
  });
});

describe("marketPane", () => {
  it("is the board at /market, with its search and side", () => {
    expect(marketPane("/market?q=lob&side=buy")).toEqual({ section: "board", board: { q: "lob", side: "buy", item: null }, item: null, side: "sell" });
  });

  it("is one item's market at its slug, with the canonical slug", () => {
    expect(marketPane("/market/lobster-379")).toMatchObject({ section: "item", item: 379, canonical: "/market/lobster-379" });
    expect(marketPane("/market/lobsters-379")).toMatchObject({ section: "item", item: 379, canonical: "/market/lobster-379" });
  });

  it("is nothing at a slug for no listable item", () => {
    expect(marketPane("/market/coins-995")).toMatchObject({ section: "missing" });
  });

  it("is the form at /market/post, filled from its address", () => {
    expect(marketPane("/market/post?item=380&side=buy")).toMatchObject({ section: "post", item: 379, side: "buy" });
    expect(marketPane("/market/post")).toMatchObject({ section: "post", item: null, side: "sell" });
  });

  it("is your offers and the notes at their own addresses", () => {
    expect(marketPane("/market/mine").section).toBe("mine");
    expect(marketPane("/market/about").section).toBe("about");
  });
});

describe("withFreshness", () => {
  it("leaves the address alone when nothing was written lately", () => {
    expect(withFreshness("/api/market/offers?item=379", null, 1_000_000)).toBe("/api/market/offers?item=379");
    expect(withFreshness("/api/market/offers?item=379", 1_000, 1_000 + 60_001)).toBe("/api/market/offers?item=379");
  });

  it("asks past the shared cache for a minute after a write", () => {
    expect(withFreshness("/api/market/offers?item=379", 5_000, 6_000)).toBe("/api/market/offers?item=379&fresh=5000");
    expect(withFreshness("/api/market/offers", 5_000, 6_000)).toBe("/api/market/offers?fresh=5000");
  });
});

describe("ownOffer", () => {
  it("finds your offer on one side of an item's market", () => {
    const mine = parseOffersBody({ offers: [offer] })[0];
    const buy = { ...mine, id: 8, side: "buy" as const };
    const theirs = { ...mine, id: 9, username: "lynx_titan" };
    expect(ownOffer([theirs, mine, buy], "Zezima", "sell")?.id).toBe(7);
    expect(ownOffer([theirs, mine, buy], "zezima", "buy")?.id).toBe(8);
    expect(ownOffer([theirs], "zezima", "sell")).toBeUndefined();
  });
});
