import { describe, expect, it } from "vitest";

import type { PlayAccount } from "./account";
import { goItems } from "./goto";
import { sidebarSections } from "./sidebar";

const me = { username: "zezima", clan: null, unread: 0 } as unknown as PlayAccount;

describe("go to anything", () => {
  it("offers every sidebar entry before anything is typed", () => {
    const all = sidebarSections(me).flatMap((s) => s.entries.map((e) => e.id));
    expect(goItems(sidebarSections(me), "").map((i) => i.key)).toEqual(all);
  });

  it("narrows to the entries that match, then a player and a clan by that name", () => {
    const items = goItems(sidebarSections(me), "Clan");
    expect(items.map((i) => i.key)).toEqual(["your-clan", "clans", "log:clan", "clan:clan"]);
  });

  it("makes a typed name into a log's and a clan's address", () => {
    const items = goItems(sidebarSections(null), "Old Man");
    expect(items.find((i) => i.key.startsWith("log:"))?.address).toBe("/adventurer/old_man");
    expect(items.find((i) => i.key.startsWith("clan:"))?.address).toBe("/clan/old-man");
  });

  it("offers no player for what can't be a name", () => {
    expect(goItems(sidebarSections(null), "a name far too long").every((i) => !i.address)).toBe(true);
  });
});
