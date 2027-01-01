import { describe, expect, it } from "vitest";

import {
  agoText,
  boardQuery,
  readBoard,
  checkEdit,
  checkOffer,
  checkReason,
  expiresAt,
  formatGp,
  itemFromSlug,
  itemSlug,
  marketHref,
  MAX_INT,
  parseAmount,
  presenceText,
  sideNumber,
  sideOf,
  staffQuery,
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
    const checked = checkOffer({ side: good.side, item: good.item, quantity: good.quantity, price: good.price });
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

describe("invisible format characters", () => {
  it("are refused in a note, where they could reorder the names beside it", () => {
    expect(checkOffer({ ...good, note: "abc\u202edef" })).toEqual({ ok: false, error: "bad_note" });
    expect(checkOffer({ ...good, note: "a\u200bb" })).toEqual({ ok: false, error: "bad_note" });
    expect(checkEdit({ quantity: 1, price: 1, note: "x\u2066y" })).toEqual({ ok: false, error: "bad_note" });
  });

  it("are refused in a staff reason", () => {
    expect(checkReason("scam\u202e")).toBeNull();
  });
});

describe("a broad name search", () => {
  it("covers every item the name matches, not only the first two hundred", () => {
    // "a" matches hundreds of items; the rune platebody sorts near the end.
    expect(boardQuery({ q: "a", side: "all", item: null })?.items).toContain(1127);
  });
});

describe("staffQuery", () => {
  it("is the two hundred newest without a search", () => {
    expect(staffQuery(new URLSearchParams())).toEqual({ limit: 200 });
  });

  it("narrows to the items a name matches, two hundred at most", () => {
    const query = staffQuery(new URLSearchParams("q=lobster"));
    expect(query?.limit).toBe(200);
    expect(query?.items).toContain(379);
  });

  it("is null for a name that matches nothing", () => {
    expect(staffQuery(new URLSearchParams("q=zzzqqq"))).toBeNull();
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

  it("fold a bank note's id to its item", () => {
    expect(itemFromSlug("lobster-380")).toEqual({ id: 379, slug: "lobster-379" });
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

describe("readBoard", () => {
  const read = (qs: string) => readBoard(new URLSearchParams(qs));

  it("reads the whole board with nothing asked", () => {
    expect(read("")).toEqual({ q: "", side: "all", item: null });
  });

  it("reads a side, a search and an item", () => {
    expect(read("side=buy&q=%20lobster%20")).toEqual({ q: "lobster", side: "buy", item: null });
    expect(read("item=380")).toEqual({ q: "", side: "all", item: 379 });
  });

  it("drops what it cannot use", () => {
    expect(read("side=swap&item=995")).toEqual({ q: "", side: "all", item: null });
    expect(read(`q=${"x".repeat(80)}`).q).toHaveLength(64);
  });
});

describe("boardQuery", () => {
  it("narrows by the items a search finds", () => {
    const query = boardQuery({ q: "lobster", side: "sell", item: null });
    expect(query).not.toBeNull();
    expect(query!.side).toBe("sell");
    expect(query!.items).toContain(379);
    expect(query!.item).toBeUndefined();
  });

  it("is null for a search that finds no item", () => {
    expect(boardQuery({ q: "zzzzzz", side: "all", item: null })).toBeNull();
  });

  it("asks for one item's whole market", () => {
    expect(boardQuery({ q: "", side: "all", item: 379 })).toEqual({ item: 379, limit: 200 });
  });
});

describe("parseAmount", () => {
  it("reads plain numbers, with or without separators", () => {
    expect(parseAmount("250")).toBe(250);
    expect(parseAmount(" 1,000 ")).toBe(1000);
  });

  it("reads k, m and b the way players write them", () => {
    expect(parseAmount("250k")).toBe(250000);
    expect(parseAmount("1.5M")).toBe(1500000);
    expect(parseAmount("2b")).toBe(2000000000);
  });

  it("refuses what is not a whole amount from 1 to the max", () => {
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("0")).toBeNull();
    expect(parseAmount("1.5")).toBeNull();
    expect(parseAmount("3b")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
  });
});
