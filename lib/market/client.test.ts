import { describe, expect, it } from "vitest";

import { marketPane, parseMineBody, parseOffersBody } from "./client";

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
