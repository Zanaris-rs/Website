import { describe, expect, it } from "vitest";

import type { PlayAccount } from "./account";
import { goItems } from "./goto";
import { matchClans, nameFragment, playersStatement, toPlayers } from "./names";
import { sidebarSections } from "./sidebar";

const me = { username: "zezima", clan: null, unread: 0 } as unknown as PlayAccount;

describe("go to anything", () => {
  it("offers every sidebar entry before anything is typed", () => {
    const all = sidebarSections(me).flatMap((s) => s.entries.map((e) => e.id));
    expect(goItems(sidebarSections(me), "").map((i) => i.key)).toEqual(all);
  });

  it("narrows to the entries that match, then a search of the logs, and never guesses a clan", () => {
    const items = goItems(sidebarSections(me), "Clan");
    expect(items.map((i) => i.key)).toEqual(["your-clan", "clans", "find:clan"]);
  });

  it("offers the players and clans found, by their shown names, before the search", () => {
    const names = {
      players: toPlayers([{ username: "fish_eye", level: 625 }]),
      clans: [{ slug: "fishers", name: "Fishers", members: 1 }],
    };
    const items = goItems(sidebarSections(null), "fish", names).filter((i) => i.address && !i.key.startsWith("place:"));
    expect(items.map((i) => [i.label, i.hint, i.address])).toEqual([
      ["Fish Eye", "a player · total 625", "/adventurer/fish_eye"],
      ["Fishers", "a clan · 1 member", "/clan/fishers"],
      ["Find “fish” in the logs", "a player", "/adventurers?name=fish"],
    ]);
  });

  it("drops the search when a player found is the very name typed", () => {
    const names = { players: toPlayers([{ username: "old_man", level: 3 }]), clans: [] };
    const items = goItems(sidebarSections(null), "Old Man", names);
    expect(items.some((i) => i.key.startsWith("find:"))).toBe(false);
    expect(items.find((i) => i.key === "log:old_man")?.label).toBe("Old Man");
  });

  it("offers no player for what can't be a name", () => {
    expect(goItems(sidebarSections(null), "a name far too long").every((i) => !i.address)).toBe(true);
  });

  it("offers the places on the map called that, opening the map on them", () => {
    const items = goItems(sidebarSections(null), "lumbridge");
    expect(items.map((i) => [i.label, i.hint, i.address])).toEqual([
      ["Lumbridge", "on the map", "/worldmap?at=3239.3233.4"],
      ["Lumbridge Swamp", "on the map · near Lumbridge", "/worldmap?at=3195.3183.6"],
      ["Find “lumbridge” in the logs", "a player", "/adventurers?name=lumbridge"],
    ]);
  });

  it("finds a place by any word of its name, even one too long for a player", () => {
    const items = goItems(sidebarSections(null), "Swamp");
    expect(items.filter((i) => i.key.startsWith("place:")).map((i) => i.label)).toEqual(["Mort Myre Swamp", "Lumbridge Swamp", "Swamp"]);
    expect(goItems(sidebarSections(null), "Tree Gnome Strong").map((i) => i.label)).toEqual(["Tree Gnome Stronghold"]);
  });

  it("tells two places of one name apart", () => {
    const hints = goItems(sidebarSections(null), "Chaos Temple")
      .filter((i) => i.label === "Chaos Temple")
      .map((i) => i.hint);
    expect(hints).toEqual(["on the map · near Burthorpe", "on the map · in the Wilderness, level 12"]);
  });
});

describe("go to anything's names", () => {
  it("turns what was typed into a username fragment", () => {
    expect(nameFragment(" Fish E ")).toBe("fish_e");
    expect(nameFragment("x".repeat(13))).toBeNull();
    expect(nameFragment("<b>")).toBeNull();
  });

  it("searches the hiscores with every value a placeholder, word starts first", () => {
    const { text, values } = playersStatement("fish_e");
    expect(text).toContain("from hiscores.hiscore_large_public");
    expect(text).not.toContain("fish");
    // The underscore is a space, not LIKE's "any one character".
    expect(values).toEqual(["main", "%fish\\_e%", "fish\\_e%", "%\\_fish\\_e%"]);
  });

  it("matches clans by name, those it starts first, then the largest", () => {
    const clan = (name: string, members: number) => ({ name, slug: name.toLowerCase(), motto: "", crest: 0, members, createdAt: "" });
    const found = matchClans([clan("Big Fish", 9), clan("Fishers", 1), clan("Woodcutters", 5), clan("Fish Club", 3)], "fish");
    expect(found.map((c) => c.name)).toEqual(["Fish Club", "Fishers", "Big Fish"]);
  });
});
