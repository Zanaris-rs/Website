import { describe, expect, it } from "vitest";

import {
  agoText,
  checkEdit,
  checkOffer,
  checkReason,
  expiresAt,
  formatGp,
  itemFromSlug,
  itemSlug,
  marketHref,
  MAX_INT,
  presenceText,
  sideNumber,
  sideOf,
} from "./rules";

const good = { side: "sell", item: 379, quantity: 100, price: 250, note: "at Draynor" };

describe("checkOffer", () => {
  it("accepts a whole offer and trims the note", () => {
    expect(checkOffer({ ...good, note: "  at Draynor  " })).toEqual({
      ok: true,
      offer: { side: "sell", item: 379, quantity: 100, price: 250, note: "at Draynor" },
    });
  });

  it("folds a bank note to its item", () => {
    const checked = checkOffer({ ...good, item: 380 });
    expect(checked.ok && checked.offer.item).toBe(379);
  });

  it("treats a missing note as empty", () => {
    const { note: _note, ...noNote } = good;
    const checked = checkOffer(noNote);
    expect(checked.ok && checked.offer.note).toBe("");
  });

  it.each([
    ["side", { ...good, side: "swap" }, "bad_side"],
    ["unlisted item", { ...good, item: 3 }, "bad_item"],
    ["coins", { ...good, item: 995 }, "bad_item"],
    ["string item", { ...good, item: "379" }, "bad_item"],
    ["zero quantity", { ...good, quantity: 0 }, "bad_quantity"],
    ["fractional quantity", { ...good, quantity: 1.5 }, "bad_quantity"],
    ["quantity past max", { ...good, quantity: MAX_INT + 1 }, "bad_quantity"],
    ["zero price", { ...good, price: 0 }, "bad_price"],
    ["price past max", { ...good, price: MAX_INT + 1 }, "bad_price"],
    ["81-character note", { ...good, note: "x".repeat(81) }, "bad_note"],
    ["control character", { ...good, note: "a\tb" }, "bad_note"],
    ["note not text", { ...good, note: 5 }, "bad_note"],
  ])("refuses %s", (_what, body, error) => {
    expect(checkOffer(body)).toEqual({ ok: false, error });
  });

  it("accepts the limits themselves", () => {
    expect(checkOffer({ ...good, quantity: 1, price: 1, note: "" }).ok).toBe(true);
    expect(checkOffer({ ...good, quantity: MAX_INT, price: MAX_INT, note: "x".repeat(80) }).ok).toBe(true);
  });

  it("refuses something that is not an object", () => {
    expect(checkOffer(null)).toEqual({ ok: false, error: "bad_request" });
    expect(checkOffer("offer")).toEqual({ ok: false, error: "bad_request" });
  });
});

describe("checkEdit", () => {
  it("takes quantity, price and note", () => {
    expect(checkEdit({ quantity: 5, price: 6, note: " hi " })).toEqual({ ok: true, edit: { quantity: 5, price: 6, note: "hi" } });
  });

  it("refuses what checkOffer refuses", () => {
    expect(checkEdit({ quantity: 0, price: 6, note: "" })).toEqual({ ok: false, error: "bad_quantity" });
    expect(checkEdit({ quantity: 1, price: 6, note: "x".repeat(81) })).toEqual({ ok: false, error: "bad_note" });
  });
});

describe("checkReason", () => {
  it("trims, and wants 1 to 200 characters", () => {
    expect(checkReason("  Scam  ")).toBe("Scam");
    expect(checkReason("")).toBeNull();
    expect(checkReason("x".repeat(201))).toBeNull();
    expect(checkReason(7)).toBeNull();
  });
});

describe("sides", () => {
  it("round-trips the database's numbers", () => {
    expect(sideNumber("sell")).toBe(0);
    expect(sideNumber("buy")).toBe(1);
    expect(sideOf(0)).toBe("sell");
    expect(sideOf(1)).toBe("buy");
    expect(() => sideOf(2)).toThrow();
  });
});

describe("expiresAt", () => {
  it("is seven days after the last bump", () => {
    expect(expiresAt("2027-01-01T12:00:00.000Z")).toBe("2027-01-08T12:00:00.000Z");
  });
});

describe("item slugs", () => {
  it("name the item and end in its id", () => {
    expect(itemSlug(379)).toBe("lobster-379");
    expect(itemSlug(1038)).toBe("red-partyhat-1038");
  });

  it("read back by id, whatever the words say", () => {
    expect(itemFromSlug("lobster-379")).toEqual({ id: 379, slug: "lobster-379" });
    expect(itemFromSlug("anything-379")).toEqual({ id: 379, slug: "lobster-379" });
    expect(itemFromSlug("379")).toEqual({ id: 379, slug: "lobster-379" });
  });

  it("refuse an item that cannot be listed, or no id", () => {
    expect(itemFromSlug("coins-995")).toBeNull();
    expect(itemFromSlug("lobster")).toBeNull();
    expect(itemFromSlug("lobster-0379")).toBeNull();
  });
});

describe("marketHref", () => {
  it("goes to an item's page", () => {
    expect(marketHref({ item: 379 })).toBe("/market/lobster-379");
  });

  it("carries a search and a side, and leaves out the defaults", () => {
    expect(marketHref({})).toBe("/market");
    expect(marketHref({ q: "rune sword", side: "buy" })).toBe("/market?q=rune%20sword&side=buy");
    expect(marketHref({ q: "", side: "all" })).toBe("/market");
  });
});

describe("formatGp", () => {
  it("writes whole coins with separators", () => {
    expect(formatGp(250)).toBe("250 gp");
    expect(formatGp(1250000)).toBe("1,250,000 gp");
  });
});

describe("presence", () => {
  const now = Date.parse("2027-01-01T12:00:00.000Z");

  it("says the world someone is on", () => {
    expect(presenceText({ kind: "online", world: 2 }, now)).toBe("Online · World 2");
  });

  it("says when someone was last in the game", () => {
    expect(presenceText({ kind: "offline", since: "2026-12-30T12:00:00.000Z" }, now)).toBe("Offline · 2 days ago");
    expect(presenceText({ kind: "offline", since: null }, now)).toBe("Offline");
  });

  it("writes how long ago", () => {
    expect(agoText("2027-01-01T11:59:30.000Z", now)).toBe("just now");
    expect(agoText("2027-01-01T11:45:00.000Z", now)).toBe("15 minutes ago");
    expect(agoText("2027-01-01T11:00:00.000Z", now)).toBe("1 hour ago");
    expect(agoText("2026-12-29T12:00:00.000Z", now)).toBe("3 days ago");
  });
});
