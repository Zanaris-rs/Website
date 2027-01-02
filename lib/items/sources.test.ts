import { describe, expect, it, vi } from "vitest";

// `server-only` throws outside a React Server build; the test is the server.
vi.mock("server-only", () => ({}));
// No database: the market is read as unavailable, the rest from the tables.
vi.mock("@/lib/db", () => ({ isConfigured: () => false, query: async () => [] }));

import { ITEM_HITS, loadItem, searchItems } from "./sources";

describe("the item search", () => {
  it("puts the very name first, then names it starts, then a later word", () => {
    const hits = searchItems("bucket");
    expect(hits[0]).toMatchObject({ name: "Bucket", href: "/items/bucket-1925" });
    expect(hits[0].hint).toMatch(/in \d+ shops/);
    expect(hits.length).toBeLessThanOrEqual(ITEM_HITS);
    expect(searchItems("mind bomb").map((h) => h.name)).toContain("Wizard's mind bomb");
  });

  it("finds an item by its id, a note as its item, and nothing under two letters", () => {
    expect(searchItems("380").map((h) => h.href)).toEqual(["/items/lobster-379"]);
    expect(searchItems("b")).toEqual([]);
  });

  it("says plainly when an item is had no way but making", () => {
    expect(searchItems("unfired bowl")[0].hint).toBe("on the market");
  });
});

describe("one item's answer", () => {
  it("has every way, the market's addresses and the quests that need it", async () => {
    const silk = await loadItem("silk-950");
    expect(silk).not.toBeNull();
    expect(silk!.shops[0]).toMatchObject({ shop: "Thessalia Fine Clothes", area: "Varrock" });
    expect(silk!.market).toEqual({ href: "/market/silk-950", post: "/market/post?item=950&side=buy", sides: null });
    expect(silk!.quests.map((q) => q.id)).toContain("dragon");
  });

  it("gives its own slug for other words, and nothing for no item", async () => {
    expect((await loadItem("cloth-950"))?.slug).toBe("silk-950");
    expect(await loadItem("nothing")).toBeNull();
  });
});
