import { describe, expect, it } from "vitest";

import { ALL_CLUES, bringFor, clueById, clueHref, clueLabel, clueMapHref, NAVIGATION, RULES, scrollRuns, searchClues, tierByName, TIERS } from "./clues";

describe("the trails", () => {
  it("are the three tiers' lists, every clue answered", () => {
    expect(TIERS.map((t) => t.tier)).toEqual(["easy", "medium", "hard"]);
    expect(TIERS.map((t) => t.clues.length)).toEqual([66, 56, 64]);
    for (const clue of ALL_CLUES) {
      expect(clue.answer, clueHref(clue)).toMatch(/^[A-Z].*\.$/);
      expect(clue.text !== null || clue.type === "map", clueHref(clue)).toBe(true);
    }
  });

  it("place every dig and search on a square", () => {
    const unplaced = ALL_CLUES.filter((c) => c.how !== "talk" && !c.at).map(clueHref);
    expect(unplaced).toEqual([]);
  });

  it("give every dig a spade, and every coordinate the sextant, watch and chart too", () => {
    for (const clue of ALL_CLUES.filter((c) => c.how === "dig")) expect(clue.items?.[0]?.name, clueHref(clue)).toBe("Spade");
    for (const clue of ALL_CLUES.filter((c) => c.type === "coordinate")) expect(clue.items?.map((i) => i.name)).toEqual(["Spade", "Sextant", "Watch", "Chart"]);
  });

  it("read what the scripts say of known clues", () => {
    const hans = clueById("easy", "simple005")!;
    expect(hans.how).toBe("talk");
    expect(hans.npc?.name).toBe("Hans");
    expect(hans.answer).toBe("Talk to Hans near Lumbridge.");

    const chest = clueById("easy", "simple001")!;
    expect(chest.text).toEqual(["Search the chest in the", "Duke of Lumbridge's bedroom."]);
    expect(chest.at).toEqual([3209, 3218, 1]);
    expect(chest.answer).toBe("Open the closed chest on the first floor, near Lumbridge.");

    const cook = clueById("medium", "anagram002")!;
    expect(cook.challenge).toEqual({ question: ["How many cannons does", "Lumbridge Castle have?"], answer: 9 });

    const sextant = clueById("medium", "sextant001")!;
    expect(sextant.type).toBe("coordinate");
    expect(sextant.text).toEqual(["02 degrees 48 minutes North", "22 degrees 30 minutes East"]);

    const wizard = clueById("hard", "sextant001")!;
    expect(wizard.guardian).toEqual({ name: "Zamorak Wizard", level: 65 });
    expect(wizard.wild).toBeGreaterThan(0);

    expect(clueById("hard", "riddle014")?.puzzle).toBe(true);
    expect(clueById("medium", "riddle001")?.key?.from).toBe("Black Heather");
  });

  it("leave out scrolls the game never hands out", () => {
    expect(tierByName("hard")!.unused).toContain("sextant026");
    expect(clueById("hard", "sextant026")).toBeNull();
  });

  it("say no clue asks for an emote in this world", () => {
    expect(RULES.emotes).toBe(false);
    expect(RULES.digReach).toBe(1);
  });

  it("send you to Murphy, Brother Kojo and the professor for the navigation kit", () => {
    expect(NAVIGATION.givers.map((g) => `${g.npc.name}: ${g.gives.name}`)).toEqual(["Murphy: Sextant", "Brother Kojo: Watch", "Observatory professor: Chart"]);
  });
});

describe("the casket", () => {
  it("rolls as each tier's reward proc does", () => {
    expect(TIERS.map((t) => t.casket.rolls)).toEqual([
      [2, 4],
      [3, 5],
      [4, 6],
    ]);
    expect(TIERS.map((t) => t.casket.rare)).toEqual([
      [1, 84],
      [1, 66],
      [1, 45],
    ]);
    const easy = tierByName("easy")!.casket;
    expect(easy.common).toHaveLength(28);
    expect(easy.common[0].items?.[0]).toMatchObject({ name: "Coins", lo: 50, hi: 200 });
    // A banknote names its item.
    expect(easy.common[1].items?.[0]).toMatchObject({ name: "Trout", base: 333 });
  });
});

describe("the load-out", () => {
  it("is what a tier's clues ask for", () => {
    const easy = bringFor(tierByName("easy")!);
    expect(easy.items.map((i) => i.item.name)).toEqual(["Spade"]);
    const medium = bringFor(tierByName("medium")!);
    expect(medium.items.map((i) => i.item.name)).toEqual(["Spade", "Sextant", "Watch", "Chart"]);
    expect(medium.fights.join(" ")).toMatch(/key/);
    const hard = bringFor(tierByName("hard")!);
    expect(hard.fights.join(" ")).toMatch(/Zamorak Wizard/);
    expect(hard.wild.count).toBeGreaterThan(0);
    for (const t of TIERS) for (const tele of t.teleports) expect(tele.clues).toBeGreaterThanOrEqual(2);
  });
});

describe("finding a clue", () => {
  it("finds a clue from any of its words", () => {
    expect(searchClues("duke lumbridge bedroom").map(clueHref)[0]).toBe("/clues/easy/simple001");
    expect(searchClues("OK CO").map(clueHref)).toContain("/clues/medium/anagram002");
    expect(searchClues("okco").map(clueHref)).toContain("/clues/medium/anagram002");
    expect(searchClues("hans").map(clueHref)).toEqual(expect.arrayContaining(["/clues/easy/simple005", "/clues/hard/riddle012"]));
  });

  it("finds a coordinate with or without its zeros", () => {
    const want = "/clues/medium/sextant005";
    expect(searchClues("00 degrees 05 minutes south").map(clueHref)[0]).toBe(want);
    expect(searchClues("0 degrees 5 minutes south 1 degrees 13").map(clueHref)[0]).toBe(want);
    // A number is whole: 5 minutes is not 58.
    expect(searchClues("00 degrees 05 minutes").map(clueHref)).not.toContain("/clues/medium/sextant017");
  });

  it("finds nothing for nothing", () => {
    expect(searchClues("")).toEqual([]);
    expect(searchClues("a")).toEqual([]);
    expect(searchClues("zzzqqq")).toEqual([]);
  });

});

describe("words and links", () => {
  it("draws a scroll's colour tags as the client does", () => {
    expect(scrollRuns("Come to the @or2@evil ledge")).toEqual([
      { text: "Come to the ", colour: null },
      { text: "evil ledge", colour: "#ff7000" },
    ]);
    // A tag the client has no colour for is left out.
    expect(scrollRuns("@bla@Yew know you want to@end@")).toEqual([{ text: "Yew know you want to", colour: null }]);
  });

  it("names a clue by its words, a map by where it leads", () => {
    expect(clueLabel(clueById("easy", "simple005")!)).toBe("Speak to Hans to solve the clue.");
    expect(clueLabel(clueById("medium", "anagram002")!)).toBe("Anagram: OK CO");
    expect(clueLabel(clueById("easy", "map001")!)).toMatch(/^A map/);
  });

  it("marks the square on the map", () => {
    expect(clueMapHref([3209, 3218, 1])).toBe("/worldmap?at=3209.3218.8&stops=3209.3218.1");
  });
});
