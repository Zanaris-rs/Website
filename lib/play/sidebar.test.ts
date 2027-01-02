import { describe, expect, it } from "vitest";

import type { PlayAccount } from "./account";
import { litEntry, modeSwitch, sidebarSections } from "./sidebar";

const me = (clan: PlayAccount["clan"] = { name: "Wise Old Men", slug: "wise-old-men", rank: "leader" }) =>
  ({ username: "zezima", clan, unread: 2 }) as unknown as PlayAccount;

const ids = (account: PlayAccount | null) => sidebarSections(account).map((s) => [s.title, s.entries.map((e) => e.id)]);

describe("the sidebar's list", () => {
  it("puts your own things first when you're signed in", () => {
    expect(ids(me())).toEqual([
      ["You", ["your-log", "your-clan", "your-records", "messages", "account"]],
      ["Community", ["square", "logs", "clans", "hiscores", "records", "news"]],
      ["Play", ["game", "chat", "worlds", "timers"]],
      ["Guides", ["quests", "clues", "xpcalc", "combatcalc"]],
      ["Look up", ["items", "map", "atlas", "market", "shops", "drops", "grounditems"]],
    ]);
    const you = sidebarSections(me())[0].entries;
    expect(you.find((e) => e.id === "your-log")?.address).toBe("/adventurer/zezima");
    expect(you.find((e) => e.id === "your-clan")).toMatchObject({ label: "Your clan", address: "/clan/wise-old-men" });
  });

  it("offers a clan to find when you have none", () => {
    expect(sidebarSections(me(null))[0].entries.find((e) => e.id === "your-clan")).toMatchObject({ label: "Find a clan", address: "/clans" });
  });

  it("leaves logging in to the bar's own button when you're signed out", () => {
    expect(ids(null).map(([title]) => title)).toEqual(["Community", "Play", "Guides", "Look up"]);
  });

  it("opens the game and its helpers as panes beside the game, and the reference tools as places", () => {
    const [, game, guides, tools] = sidebarSections(null);
    expect([...game.entries, ...guides.entries, ...tools.entries].map((e) => e.helper ?? e.address)).toEqual([
      "game", "chat", "worlds", "timers",
      "/quests", "/clues", "/calculators/xp", "/calculators/combat",
      "/items", "/worldmap", "/atlas", "/market", "/shops/items", "/drops", "/grounditems",
    ]);
  });
});

describe("the lit entry", () => {
  const cases: [string, string | null][] = [
    ["/adventurer/zezima", "your-log"],
    ["/account/adventurer-log/character", "your-log"],
    ["/account/adventurer-log/character/outfit/2", "your-log"],
    ["/account/adventurer-log", "your-log"],
    ["/account/adventurer-log/clan", "your-clan"],
    ["/clan/wise-old-men", "your-clan"],
    ["/account/records", "your-records"],
    ["/messages/39", "messages"],
    ["/account/invites", "account"],
    ["/community", "square"],
    ["/adventurer/lynx_titan", "logs"],
    ["/adventurers", "logs"],
    ["/clan/skill-hall", "clans"],
    ["/hiscores/records?duration=300", "records"],
    ["/hiscores?skill=attack", "hiscores"],
    ["/news/12", "news"],
    ["/worldmap", "map"],
    ["/worldmap/full", "map"],
    ["/atlas?at=3222.3218.2", "atlas"],
    ["/grounditems?q=bones", "grounditems"],
    ["/drops/goblin-5", "drops"],
    ["/items/bucket-1925", "items"],
    ["/items?q=bucket", "items"],
    ["/clues/hard", "clues"],
    ["/clues/easy/simple001", "clues"],
    ["/drops/items?q=rune", "drops"],
    ["/quests", "quests"],
    ["/quests/troll_love", "quests"],
    ["/shops", "shops"],
    ["/shops/items?q=rune", "shops"],
    ["/shops/bakery?item=cake", "shops"],
    ["/shopsy", null],
    ["/market", "market"],
    ["/market/mine", "market"],
    ["/market/lobster-379", "market"],
    ["/marketplace", null],
    ["/economy", null],
  ];
  for (const [address, lit] of cases) {
    it(`lights ${lit ?? "nothing"} for ${address}`, () => expect(litEntry(address, me())).toBe(lit));
  }

  it("lights the community's entries for your own things when you're signed out", () => {
    expect(litEntry("/adventurer/zezima", null)).toBe("logs");
    expect(litEntry("/clan/wise-old-men", null)).toBe("clans");
  });
});

describe("one place, two modes", () => {
  it("switches your log between what visitors see and its editor", () => {
    const log = { a: { label: "Visitor view", address: "/adventurer/zezima" }, b: { label: "Edit", address: "/account/adventurer-log/character" } };
    expect(modeSwitch("/adventurer/zezima", me())).toEqual({ ...log, on: "a" });
    expect(modeSwitch("/account/adventurer-log/character/words", me())).toEqual({ ...log, on: "b" });
    expect(modeSwitch("/account/adventurer-log", me())).toEqual({ ...log, on: "b" });
  });

  it("switches your clan between its page and managing it", () => {
    const clan = { a: { label: "Clan page", address: "/clan/wise-old-men" }, b: { label: "Manage", address: "/account/adventurer-log/clan" } };
    expect(modeSwitch("/clan/wise-old-men", me())).toEqual({ ...clan, on: "a" });
    expect(modeSwitch("/account/adventurer-log/clan", me())).toEqual({ ...clan, on: "b" });
  });

  it("calls it Membership for a rank that can't manage the clan", () => {
    expect(modeSwitch("/clan/wise-old-men", me({ name: "W", slug: "wise-old-men", rank: "recruit" }))?.b.label).toBe("Membership");
  });

  it("has no switch on someone else's log or clan, or when signed out", () => {
    expect(modeSwitch("/adventurer/lynx_titan", me())).toBeNull();
    expect(modeSwitch("/clan/skill-hall", me())).toBeNull();
    expect(modeSwitch("/adventurer/zezima", null)).toBeNull();
    expect(modeSwitch("/account/adventurer-log/clan", me(null))).toBeNull();
    expect(modeSwitch("/account/records", me())).toBeNull();
  });
});
