import { describe, expect, it } from "vitest";

import { itemName } from "@/lib/items/names";

import { CASKET, LOGGED_DROPS, bestChance, rarestTrophy } from "./trophy";

const drop = (item: string, npc = "Greater demon") => ({ category: 4, body: `Defeated a ${npc} and received a ${item}!` });
const clue = (body: string) => ({ category: 5, body });

describe("the objects a trophy pictures", () => {
  it("are the mega-rare table's three, by the names its log line uses", () => {
    expect(LOGGED_DROPS.map(itemName)).toEqual(["Rune spear", "Shield left half", "Dragon spear"]);
    expect(itemName(CASKET)).toBe("Casket");
  });

  it("are all in the drop table, rarer than one in a thousand at best", () => {
    for (const item of LOGGED_DROPS) {
      const chance = bestChance(item);
      expect(chance).not.toBeNull();
      expect(chance!).toBeLessThan(1 / 1000);
    }
  });
});

describe("rarestTrophy", () => {
  it("is none for a log with no drops or clues", () => {
    expect(rarestTrophy([])).toBeNull();
    expect(rarestTrophy([{ category: 1, body: "Levelled up Attack from 1 to 2" }, { category: 3, body: "Quest complete: Dragon Slayer" }])).toBeNull();
  });

  it("ranks the rare drops as the mega-rare table does: dragon spear, shield half, rune spear", () => {
    expect(rarestTrophy([drop("Rune spear"), drop("Dragon spear"), drop("Shield left half")])).toEqual({ label: "Dragon spear", item: 1249 });
    expect(rarestTrophy([drop("Rune spear"), drop("Shield left half")])).toEqual({ label: "Shield left half", item: 2366 });
  });

  it("puts any rare drop above any clue", () => {
    expect(rarestTrophy([clue("Completed a Hard Clue Scroll and received 3 Rare Reward(s)!"), drop("Rune spear", "Moss giant")])?.label).toBe("Rune spear");
  });

  it("ranks clues by tier, then by rare rewards", () => {
    expect(
      rarestTrophy([
        clue("Completed an Easy Clue Scroll and received 2 Rare Reward(s)!"),
        clue("Completed a Hard Clue Scroll."),
        clue("Completed a Medium Clue Scroll and received 1 Rare Reward(s)!"),
      ]),
    ).toEqual({ label: "Hard clue scroll", item: CASKET });
    expect(
      rarestTrophy([clue("Completed a Hard Clue Scroll and received 1 Rare Reward(s)!"), clue("Completed a Hard Clue Scroll and received 2 Rare Reward(s)!")])?.label,
    ).toBe("Hard clue, 2 rare rewards");
    expect(rarestTrophy([clue("Completed an Easy Clue Scroll and received 1 Rare Reward(s)!")])?.label).toBe("Easy clue, 1 rare reward");
  });

  it("skips a line it cannot read rather than guessing", () => {
    expect(rarestTrophy([drop("Something nobody has heard of"), { category: 4, body: "Defeated a goblin" }])).toBeNull();
    expect(rarestTrophy([{ category: 5, body: "Completed a Legendary Clue Scroll." }])).toBeNull();
  });

  it("goes by the category, not the wording", () => {
    expect(rarestTrophy([{ category: 0, body: "Defeated a Hellhound and received a Dragon spear!" }])).toBeNull();
  });
});
