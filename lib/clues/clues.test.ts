import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { CLUES, TELEPORTS, TIERS, chanceText, clueById, clueHref, cluesHref, cluesOf, doText, kindsOf, parseClueFilter, runSeconds, searchClues, wildText, worksAt } from "./clues";

const PUBLIC = path.join(__dirname, "../../public");

describe("the clue list", () => {
  it("is every clue the three trail enums hand out", () => {
    expect(CLUES).toHaveLength(186);
    expect(cluesOf("easy")).toHaveLength(66);
    expect(cluesOf("medium")).toHaveLength(56);
    expect(cluesOf("hard")).toHaveLength(64);
    expect(new Set(CLUES.map((c) => c.id)).size).toBe(CLUES.length);
    // The pane's address pattern for one clue (`lib/play/views.ts`).
    for (const c of CLUES) expect(c.id, c.id).toMatch(/^(?:easy|medium|hard)-[a-z]{3,8}\d{3}$/);
  });

  it("says where every clue ends, or who to talk to", () => {
    for (const c of CLUES) expect(c.at, c.id).toBeDefined();
    for (const c of CLUES.filter((c) => c.how === "talk")) expect(c.who, c.id).toBeTruthy();
  });

  it("answers every clue that does not say where it is in plain words", () => {
    for (const c of CLUES.filter((c) => ["map", "anagram", "riddle", "locked"].includes(c.kind))) expect(c.answer, c.id).toBeTruthy();
  });

  it("has a picture for every map", () => {
    const maps = CLUES.filter((c) => c.kind === "map");
    expect(maps).toHaveLength(16);
    for (const c of maps) expect(existsSync(path.join(PUBLIC, `img/clues/maps/${c.map}.png`)), c.id).toBe(true);
  });

  it("knows the coordinates need the sextant kit, and which hard digs raise a wizard", () => {
    const coords = CLUES.filter((c) => c.kind === "coords");
    expect(coords.every((c) => c.sextant && c.how === "dig")).toBe(true);
    expect(cluesOf("easy").some((c) => c.kind === "coords")).toBe(false);
    expect(cluesOf("easy").some((c) => c.guardian)).toBe(false);
    expect(clueById("hard-sextant001")?.guardian).toMatchObject({ name: "Zamorak Wizard", level: 65 });
    expect(clueById("hard-sextant001")?.wilderness).toBe(46);
  });

  it("names the monster that drops each medium key", () => {
    const locked = CLUES.filter((c) => c.kind === "locked");
    expect(locked).toHaveLength(7);
    expect(clueById("medium-riddle001")?.key?.who).toBe("Black Heather");
    for (const c of locked) expect(c.key?.who, c.id).toBeTruthy();
  });

  it("gives every anagram's challenge answer", () => {
    expect(clueById("medium-anagram001")?.challenge).toEqual({ question: "What is 19 to the power of 3?", answer: 6859 });
  });

  it("points each clue at teleports that exist", () => {
    for (const c of CLUES) for (const t of c.teleports ?? []) expect(TELEPORTS.has(t.id), `${c.id} ${t.id}`).toBe(true);
  });
});

describe("the tiers", () => {
  it("are easy, medium and hard, each with a load-out that has a spade in it", () => {
    expect(TIERS.map((t) => t.tier)).toEqual(["easy", "medium", "hard"]);
    for (const t of TIERS) expect(t.groups.flatMap((g) => g.items).some((i) => i.name === "Spade"), t.tier).toBe(true);
  });

  it("read the trail length and casket rolls from the scripts", () => {
    const [easy, medium, hard] = TIERS;
    expect(easy.rolls).toEqual([2, 4]);
    // A trail ends at maxsteps solved, or on a coin flip from two short of it.
    expect(TIERS.map((t) => t.length)).toEqual([[2, 4], [3, 5], [4, 6]]);
    expect(medium.rolls).toEqual([3, 5]);
    expect(hard.rolls).toEqual([4, 6]);
    expect(hard.rare).toBe(45);
    expect(hard.rareItems.some((i) => i.name === "Rune platebody (g)")).toBe(true);
  });

  it("list the monsters that drop each tier's clue", () => {
    for (const t of TIERS) expect(t.droppers.length, t.tier).toBeGreaterThan(5);
  });

  it("bring the sextant kit from medium up", () => {
    const has = (i: number, name: string) => TIERS[i].groups.flatMap((g) => g.items).some((x) => x.name === name);
    expect(has(0, "Sextant")).toBe(false);
    expect(has(1, "Sextant")).toBe(true);
    expect(has(2, "Watch")).toBe(true);
  });
});

describe("finding a clue", () => {
  it("matches the scroll's words, the answer and the place", () => {
    expect(searchClues(null, { query: "central fountain", kind: "" }).map((c) => c.id)).toContain("medium-riddle001");
    expect(searchClues(null, { query: "Hazelmere", kind: "" }).map((c) => c.id)).toContain("medium-anagram001");
    expect(searchClues("hard", { query: "", kind: "map" })).toHaveLength(5);
    expect(searchClues("easy", { query: "Hazelmere", kind: "" })).toHaveLength(0);
  });

  it("keeps the filter in the address", () => {
    expect(cluesHref(null)).toBe("/clues");
    expect(cluesHref("hard", { kind: "map" })).toBe("/clues/hard?kind=map");
    expect(cluesHref(null, { query: "fountain" })).toBe("/clues?q=fountain");
    expect(parseClueFilter({ q: " fountain ", kind: "nonsense" })).toEqual({ query: "fountain", kind: "" });
    expect(clueHref({ id: "easy-map001", tier: "easy" })).toBe("/clues/easy/easy-map001");
  });
});

describe("the small helpers", () => {
  it("run for 89 seconds empty, and weight below nothing is no help", () => {
    expect(runSeconds(0)).toBeCloseTo(89.4, 1);
    expect(runSeconds(-4.5)).toBe(runSeconds(0));
    expect(runSeconds(64)).toBeLessThan(runSeconds(30));
    expect(runSeconds(100)).toBe(runSeconds(64));
  });

  it("stop teleports past the Wilderness levels the scripts check", () => {
    const glory = TELEPORTS.get("glory-1")!;
    const spell = TELEPORTS.get("spell-varrock")!;
    expect(worksAt(spell, undefined)).toBe(true);
    expect(worksAt(spell, 21)).toBe(false);
    expect(worksAt(glory, 30)).toBe(true);
    expect(worksAt(glory, 31)).toBe(false);
    expect(wildText(12)).toContain("still work");
    expect(wildText(25)).toContain("Only an amulet of glory");
    expect(wildText(46)).toContain("No teleport works");
  });

  it("write chances and what to do", () => {
    expect(chanceText(1, 128)).toBe("1/128");
    expect(chanceText(3, 128)).toBe("3/128");
    expect(doText(clueById("medium-riddle001")!)).toBe("Search the chest");
  });

  it("count a tier's kinds", () => {
    expect(kindsOf("easy").reduce((n, k) => n + k.n, 0)).toBe(66);
  });
});
