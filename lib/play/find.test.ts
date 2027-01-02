import { describe, expect, it, vi } from "vitest";

// `server-only` throws outside a React Server build; the test is the server.
vi.mock("server-only", () => ({}));

import { FIND_MAX, findThings } from "./find";
import { goItems, GROUP_TITLES, stillFound } from "./goto";
import { normal, wordTier } from "./match";
import { sidebarSections } from "./sidebar";

describe("go to's matching", () => {
  it("reads names as words, apostrophes dropped", () => {
    expect(normal(" Bob's  Brilliant-Axes ")).toBe("bobs brilliant axes");
    expect(normal("Clue scroll (easy)")).toBe("clue scroll easy");
  });

  it("ranks the very name, then its start, then a word's start, and nothing mid-word", () => {
    expect(wordTier("goblin", "goblin")).toBe(0);
    expect(wordTier("goblin diplomacy", "goblin")).toBe(1);
    expect(wordTier("tree gnome stronghold", "gnome str")).toBe(2);
    expect(wordTier("bone yard", "ard")).toBeNull();
    expect(wordTier("goblin", "")).toBeNull();
  });
});

describe("go to's finds", () => {
  it("finds a monster's drop tables, its quest and its items for one word", () => {
    const found = findThings("goblin");
    expect(found.monsters.slice(0, 3).map((r) => [r.label, r.address])).toEqual([
      ["Goblin (level 2)", "/drops/goblin-2"],
      ["Goblin (level 5)", "/drops/goblin-5"],
      ["Goblin (level 13)", "/drops/goblin-13"],
    ]);
    expect(found.monsters[0].hint).toBe("drop table · near Lumbridge");
    expect(found.quests.map((r) => [r.label, r.address])).toEqual([["Goblin Diplomacy", "/quests/gobdip"]]);
    expect(found.items.map((r) => r.label)).toContain("Goblin mail");
  });

  it("opens an item on its own place, pictured, saying where it is had", () => {
    const [lobster] = findThings("lobster").items;
    expect(lobster).toMatchObject({ label: "Lobster", tier: 0, address: "/items/lobster-379" });
    expect(lobster.hint).toMatch(/^in \d+ shops · dropped by \d+ monsters$/);
    expect(lobster.sprite).toMatch(/^\/img\/game\/items\/379\.png\?v=/);
  });

  it("opens an item the market won't take on its place too, and a clue tier on who drops it", () => {
    expect(findThings("unfired bowl").items[0]).toMatchObject({ label: "Unfired bowl", address: "/items/unfired-bowl-1791" });
    const clue = findThings("clue scroll").items.find((r) => r.label === "Clue scroll (easy)");
    expect(clue?.address).toBe("/drops/items?q=Clue%20scroll%20(easy)");
  });

  it("finds an item by the start of a later word, the plain name first", () => {
    expect(findThings("rune scim").items.map((r) => r.label)).toEqual(["Rune scimitar"]);
    expect(findThings("bones").items[0].label).toBe("Bones");
  });

  it("finds a shop by its name, its keeper or its place, its name counting most", () => {
    expect(findThings("bob").shops.map((r) => [r.label, r.address])).toEqual([["Bob's Brilliant Axes", "/shops/axeshop"]]);
    const varrock = findThings("varrock").shops;
    expect(varrock[0].tier).toBeLessThan(3);
    expect(varrock.some((r) => r.label === "Aubury's Rune Shop" && r.tier === 3)).toBe(true);
  });

  it("finds a clue by the words on its scroll, with its answer as the hint", () => {
    const [fountain] = findThings("central fountain").clues;
    expect(fountain).toMatchObject({ key: "medium-riddle001", tier: 1, address: "/clues/medium/medium-riddle001" });
    expect(fountain.hint).toMatch(/^Medium locked chest · Varrock/);
    expect(findThings("peaty pert").clues[0]).toMatchObject({ key: "medium-anagram010", tier: 1, label: "Anagram: PEATY PERT" });
    // Words match whole: "05" is in 17 degrees 05 minutes, not in 58.
    const coords = findThings("05 minutes east").clues;
    expect(coords.length).toBeGreaterThan(0);
    expect(coords[0].label).toMatch(/ 05 minutes East/);
    expect(coords.every((r) => /\b05\b/.test(r.label))).toBe(true);
  });

  it("keeps a clue found by its answer while the answer is typed on", () => {
    const found = findThings("party pete");
    expect(found.clues.map((r) => r.key)).toContain("medium-anagram010");
    expect(stillFound(found, "party pete i").clues.map((r) => r.key)).toContain("medium-anagram010");
    expect(stillFound(found, "party pete zzz").clues).toEqual([]);
  });

  it("answers a few of each at most, and nothing under two letters", () => {
    const found = findThings("dragon");
    for (const rows of Object.values(found)) expect(rows.length).toBeLessThanOrEqual(FIND_MAX);
    expect(findThings("g")).toEqual({ monsters: [], items: [], quests: [], clues: [], shops: [], npcs: [] });
  });
});

describe("go to's list with finds", () => {
  it("heads each run, and puts the run that answers best first", () => {
    const items = goItems(sidebarSections(null), "goblin", undefined, findThings("goblin"));
    const runs = items.map((i) => i.group).filter((g, i, all) => g !== all[i - 1]);
    // The Goblin is the very name; Goblin Village and Goblin Diplomacy only start with it.
    // A scroll that says "goblin" is a weak answer to one word: last.
    // Where every goblin stands comes with its drop table: the same very name.
    expect(runs).toEqual(["monsters", "npcs", "map", "items", "quests", "people", "clues"]);
    expect(items.find((i) => i.group === "npcs")).toMatchObject({ label: "Goblin", icon: "map" });
    expect(items.find((i) => i.group === "npcs")!.address).toMatch(/^\/worldmap\?at=\d+\.\d+\.8&npc=Goblin$/);
    expect(items[0]).toMatchObject({ label: "Goblin (level 2)", address: "/drops/goblin-2", icon: "drops" });
    expect(runs.every((g) => g && GROUP_TITLES[g])).toBe(true);
  });

  it("keeps the map first for a place's very name", () => {
    const items = goItems(sidebarSections(null), "lumbridge", undefined, findThings("lumbridge"));
    expect(items[0].label).toBe("Lumbridge");
  });

  it("drops the rows an older answer found that no longer answer what is typed", () => {
    const older = findThings("rune");
    expect(older.items.length).toBeGreaterThan(1);
    const now = stillFound(older, "rune scim");
    expect(now.items.every((r) => r.label.toLowerCase().startsWith("rune scim"))).toBe(true);
    expect(stillFound(findThings("gob"), "gobl").monsters.map((r) => r.label)).toContain("Goblin (level 2)");
  });
});
