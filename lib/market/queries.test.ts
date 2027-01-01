import { describe, expect, it } from "vitest";

import {
  bumpStatement,
  deleteStatement,
  editStatement,
  marketStatusFor,
  mineStatement,
  offersStatement,
  parseMine,
  parseOffers,
  parsePost,
  parseWrite,
  postStatement,
  staffRemoveStatement,
} from "./queries";

describe("statements", () => {
  it("post", () => {
    expect(postStatement("zezima", { side: "buy", item: 379, quantity: 10, price: 200, note: "hi" })).toEqual({
      text: "select * from accounts.market_post($1, $2, $3, $4, $5, $6)",
      values: ["zezima", 1, 379, 10, 200, "hi"],
    });
  });

  it("bump, edit, delete", () => {
    expect(bumpStatement("zezima", 7)).toEqual({ text: "select accounts.market_bump($1, $2) as result", values: ["zezima", 7] });
    expect(editStatement("zezima", 7, { quantity: 1, price: 2, note: "" })).toEqual({
      text: "select accounts.market_edit($1, $2, $3, $4, $5) as result",
      values: ["zezima", 7, 1, 2, ""],
    });
    expect(deleteStatement("zezima", 7)).toEqual({ text: "select accounts.market_delete($1, $2) as result", values: ["zezima", 7] });
  });

  it("mine", () => {
    expect(mineStatement("zezima")).toEqual({ text: "select * from accounts.market_mine($1)", values: ["zezima"] });
  });

  it("offers, with nulls for what is not narrowed", () => {
    expect(offersStatement({})).toEqual({
      text: "select * from accounts.market_offers($1, $2, $3::int[], $4)",
      values: [null, null, null, 50],
    });
    expect(offersStatement({ item: 379, side: "sell", items: [379, 377], limit: 200 })).toEqual({
      text: "select * from accounts.market_offers($1, $2, $3::int[], $4)",
      values: [379, 0, [379, 377], 200],
    });
  });

  it("staff removal", () => {
    expect(staffRemoveStatement("staffy", 7, "Scam")).toEqual({
      text: "select accounts.staff_market_remove($1, $2, $3) as result",
      values: ["staffy", 7, "Scam"],
    });
  });
});

const when = new Date("2027-01-01T12:00:00.000Z");
const offerRow = {
  id: 7,
  side: 0,
  item: 379,
  quantity: 100,
  price: 250,
  note: "hi",
  posted_at: when,
  bumped_at: when,
  username: "zezima",
  logged_in: 2,
  logout_time: null,
};

describe("parseOffers", () => {
  it("reads a row, with the world someone is on", () => {
    expect(parseOffers([offerRow])).toEqual([
      {
        id: 7,
        side: "sell",
        item: 379,
        quantity: 100,
        price: 250,
        note: "hi",
        postedAt: "2027-01-01T12:00:00.000Z",
        bumpedAt: "2027-01-01T12:00:00.000Z",
        username: "zezima",
        presence: { kind: "online", world: 2 },
      },
    ]);
  });

  it("reads someone out of the game, with when they left", () => {
    const [offer] = parseOffers([{ ...offerRow, side: 1, logged_in: 0, logout_time: "2026-12-31T10:00:00Z" }]);
    expect(offer.side).toBe("buy");
    expect(offer.presence).toEqual({ kind: "offline", since: "2026-12-31T10:00:00.000Z" });
  });

  it("throws on a row it does not understand", () => {
    expect(() => parseOffers([{ ...offerRow, side: 3 }])).toThrow();
    expect(() => parseOffers([{ ...offerRow, price: "250" }])).toThrow();
    expect(() => parseOffers([null])).toThrow();
  });
});

describe("parseMine", () => {
  const mineRow = {
    id: 7,
    side: 1,
    item: 379,
    quantity: 10,
    price: 200,
    note: "",
    posted_at: when,
    bumped_at: when,
    state: "removed",
    staff_removed_at: when,
    staff_reason: "Scam note",
  };

  it("reads state, reason and when it expires", () => {
    expect(parseMine([mineRow])).toEqual([
      {
        id: 7,
        side: "buy",
        item: 379,
        quantity: 10,
        price: 200,
        note: "",
        postedAt: "2027-01-01T12:00:00.000Z",
        bumpedAt: "2027-01-01T12:00:00.000Z",
        state: "removed",
        staffReason: "Scam note",
        staffRemovedAt: "2027-01-01T12:00:00.000Z",
        expiresAt: "2027-01-08T12:00:00.000Z",
      },
    ]);
  });

  it("throws on a state nobody documented", () => {
    expect(() => parseMine([{ ...mineRow, state: "sold" }])).toThrow();
  });
});

describe("results", () => {
  it("post answers a result and, when ok, an id", () => {
    expect(parsePost([{ result: "ok", id: 9 }])).toEqual({ result: "ok", id: 9 });
    expect(parsePost([{ result: "limit", id: null }])).toEqual({ result: "limit", id: null });
    expect(() => parsePost([{ result: "ok", id: null }])).toThrow();
    expect(() => parsePost([])).toThrow();
  });

  it("a write's result is one the functions document", () => {
    expect(parseWrite("removed", "market_bump")).toBe("removed");
    expect(() => parseWrite("sold", "market_bump")).toThrow();
  });

  it("each result has its status", () => {
    expect(marketStatusFor("ok")).toBe(200);
    expect(marketStatusFor("bad_note")).toBe(400);
    expect(marketStatusFor("muted")).toBe(403);
    expect(marketStatusFor("banned")).toBe(403);
    expect(marketStatusFor("forbidden")).toBe(403);
    expect(marketStatusFor("not_found")).toBe(404);
    expect(marketStatusFor("limit")).toBe(409);
    expect(marketStatusFor("removed")).toBe(409);
    expect(marketStatusFor("what")).toBe(500);
  });
});
