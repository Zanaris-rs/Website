import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { CONTENT_SHA, QUESTS, TOTAL_POINTS, chainOf, needsText, parseQuestFilter, questById, questsHref, scriptLink, searchQuests, spotText, unlocks, type QuestText } from "./quests";

const GUIDES = path.join(__dirname, "../../content/quests");

describe("the quest list", () => {
  it("is the quest tab: 68 quests, free ones first, in its order", () => {
    expect(QUESTS).toHaveLength(68);
    expect(QUESTS[0].name).toBe("Black Knight's Fortress");
    const firstMembers = QUESTS.findIndex((q) => q.members);
    expect(QUESTS.slice(firstMembers).every((q) => q.members)).toBe(true);
    expect(QUESTS.filter((q) => !q.members)).toHaveLength(18); // Dragon Slayer among them
  });

  it("counts the quest points count_questpoints does", () => {
    expect(questById("cook")?.points).toBe(1);
    expect(questById("romeojuliet")?.points).toBe(5);
    expect(questById("arthur")?.points).toBe(6);
    expect(TOTAL_POINTS).toBe(QUESTS.reduce((sum, q) => sum + q.points, 0));
  });

  it("has every guide in content/quests built into it", () => {
    const written = readdirSync(GUIDES).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
    for (const id of written) expect(questById(id)?.steps?.length, id).toBeGreaterThan(0);
  });
});

describe("a guide", () => {
  it("says where every step happens: one place, several, or anywhere", () => {
    const missing = QUESTS.flatMap((q) => (q.steps ?? []).flatMap((s, i) => (s.at || s.places?.length || s.anywhere ? [] : [`${q.id}#${i + 1}`])));
    expect(missing).toEqual([]);
  });

  it("shows every placed step's place from the game, and every picture it names is there", () => {
    // Under the grill in Plague City the game draws only bare sewer floor:
    // a picture of it would say less than the words.
    const bare = new Set(["elena#8", "elena#10"]);
    const missing = QUESTS.flatMap((q) =>
      (q.steps ?? []).flatMap((s, i) => ((s.at || s.places?.length) && !s.shot && !bare.has(`${q.id}#${i + 1}`) ? [`${q.id}#${i + 1}`] : [])),
    );
    expect(missing).toEqual([]);
    const shots = QUESTS.flatMap((q) => (q.steps ?? []).flatMap((s) => (s.shot ? [s.shot] : [])));
    for (const shot of new Set(shots)) expect(existsSync(path.join(__dirname, "../../public/img/quests", shot)), shot).toBe(true);
  });

  it("is the fast route: what can be fetched ahead comes first, or it says why nothing can", () => {
    for (const q of QUESTS) {
      const steps = q.steps ?? [];
      const firstQuestStep = steps.findIndex((s) => !s.prep);
      expect(firstQuestStep, `${q.id} has quest steps`).toBeGreaterThanOrEqual(0);
      expect(steps.slice(firstQuestStep).some((s) => s.prep), `${q.id} prep steps lead`).toBe(false);
      for (const s of steps) expect(Boolean(s.prep), `${q.id} "${s.title}" says what it saves only if prep`).toBe(Boolean(s.saves));
      expect(firstQuestStep > 0 || Boolean(q.noPrep), `${q.id} has prep steps or says why not`).toBe(true);
    }
    const rj = questById("romeojuliet")!;
    expect(rj.steps![0].prep).toBe(true);
    expect(rj.steps!.filter((s) => /cadava berries/i.test(s.title))).toHaveLength(1);
  });

  it("only ever needs quests that exist, and never itself", () => {
    for (const q of QUESTS) {
      for (const need of q.quests ?? []) expect(questById(need), `${q.id} needs ${need}`).not.toBeNull();
      expect(chainOf(q.id).some((c) => c.id === q.id), `${q.id} needs itself`).toBe(false);
    }
  });

  it("knows what a quest opens, the other way round", () => {
    for (const q of QUESTS) for (const opened of unlocks(q.id)) expect(opened.quests).toContain(q.id);
  });

  it("names places by their floor", () => {
    expect(spotText([3222, 3218, 0])).toMatch(/^near /);
    expect(spotText([3222, 3218, 1])).toMatch(/, first floor$/);
    expect(spotText([3222, 9618, 0])).toMatch(/^under /);
  });

  it("says what a quest asks for in a line", () => {
    expect(needsText({ id: "x", name: "X", members: true, points: 1, varp: "", done: 0, skills: [{ skill: "crafting", level: 10 }], quests: ["cook"] })).toBe("10 Crafting, Cook's Assistant");
  });
});

describe("finding a quest", () => {
  it("reads the box and the free or members pick", () => {
    expect(parseQuestFilter({ q: " dragon ", show: "members" })).toEqual({ query: "dragon", show: "members" });
    expect(parseQuestFilter({ show: "nonsense" }).show).toBe("");
    expect(questsHref({ query: "romeo & juliet", show: "free" })).toBe("/quests?q=romeo+%26+juliet&show=free");
  });

  it("finds a quest by part of its name, ignoring apostrophes and ampersands", () => {
    expect(searchQuests({ query: "cooks", show: "" }).map((q) => q.id)).toContain("cook");
    expect(searchQuests({ query: "romeo and juliet", show: "" }).map((q) => q.id)).toEqual(["romeojuliet"]);
    expect(searchQuests({ query: "", show: "free" }).every((q) => !q.members)).toBe(true);
  });
});

describe("script links", () => {
  it("links a file at the checked commit, and a line when given", () => {
    expect(scriptLink("scripts/quests/quest_cook/scripts/cook.rs2")).toBe(`https://github.com/Zanaris-rs/Content/blob/${CONTENT_SHA}/scripts/quests/quest_cook/scripts/cook.rs2`);
    expect(scriptLink("scripts/a b.rs2:40")).toBe(`https://github.com/Zanaris-rs/Content/blob/${CONTENT_SHA}/scripts/a%20b.rs2#L40`);
  });
});

describe("the steps' words", () => {
  const text = (id: string) => JSON.parse(readFileSync(path.join(__dirname, "../../public/quest-text", `${id}.json`), "utf8")) as QuestText;

  it("keeps each step short, with its picks listed rather than quoted", () => {
    const long = QUESTS.flatMap((q) => (q.steps ?? []).flatMap((s, i) => (s.text.split(/\s+/).length > 45 ? [`${q.id}#${i + 1}`] : [])));
    expect(long).toEqual([]);
    const quoted = QUESTS.flatMap((q) => (q.steps ?? []).flatMap((s, i) => (/\bpick\b[^.]*["“]/i.test(s.text) ? [`${q.id}#${i + 1}`] : [])));
    expect(quoted).toEqual([]);
  });

  it("has the full dialogue of every step that says it has, with each pick in it", () => {
    for (const q of QUESTS) {
      const steps = q.steps ?? [];
      if (!steps.some((s) => s.talk)) continue;
      const said = text(q.id).steps;
      expect(said, q.id).toHaveLength(steps.length);
      steps.forEach((s, i) => {
        expect(said[i]?.length ?? 0, `${q.id}#${i + 1}`).toBe(s.talk ?? 0);
        const loose = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        const mine = new Set((said[i] ?? []).filter((l) => l.by === "you").map((l) => loose(l.say)));
        for (const o of s.options ?? []) if (s.talk) expect(mine.has(loose(o)), `${q.id}#${i + 1} "${o}"`).toBe(true);
      });
    }
  });

  it("tells every quest as a story, built into its text file", () => {
    const untold = QUESTS.filter((q) => q.steps?.length && !q.story).map((q) => q.id);
    expect(untold).toEqual([]);
    for (const q of QUESTS.filter((q) => q.story)) {
      const story = text(q.id).story!;
      expect(story.chapters.length, q.id).toBe(q.story!.chapters);
      expect(story.words, q.id).toBeGreaterThanOrEqual(1000);
      for (const c of story.chapters) expect(c.html, `${q.id} ${c.title}`).toMatch(/^<p>/);
    }
  });
});
