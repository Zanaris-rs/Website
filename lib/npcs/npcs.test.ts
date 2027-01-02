import { describe, expect, it } from "vitest";

import { areaOf } from "@/lib/map/areas";
import { QUESTS } from "@/lib/quests/quests";

import { howThere, levelsText, npcById, npcNamed, NPCS, QUEST_STARTS, questStart } from "./npcs";

describe("npcs", () => {
  it("places everyone named, once each by debugname", () => {
    expect(NPCS.length).toBeGreaterThan(1000);
    expect(new Set(NPCS.map((n) => n.id)).size).toBe(NPCS.length);
    for (const npc of NPCS) {
      expect(npc.name).not.toBe("");
      expect(npc.at.length).toBeGreaterThan(0);
    }
  });

  it("knows the Cook, where she stands, and the quest she starts", () => {
    const cook = npcById("cook")!;
    expect(cook.name).toBe("Cook");
    expect(cook.at.some(([x, z]) => Math.abs(x - 3208) < 6 && Math.abs(z - 3214) < 6)).toBe(true);
    expect(cook.quests).toContainEqual({ id: "cook", start: true });
  });

  it("groups everyone who goes by one name", () => {
    const men = npcNamed("man")!;
    expect(men.npcs.length).toBeGreaterThan(1);
    expect(men.at.length).toBe(men.npcs.reduce((n, npc) => n + npc.at.length, 0));
    expect(npcNamed("nobody at all")).toBeNull();
  });

  it("links a monster to its drop table", () => {
    const goblins = npcNamed("Goblin")!.npcs;
    expect(goblins.some((g) => g.drop?.startsWith("goblin-"))).toBe(true);
    expect(npcById("cook")!.drop).toBeUndefined();
  });

  it("has every quest's start, matching the guides", () => {
    expect(QUEST_STARTS.map((q) => q.id)).toEqual(QUESTS.map((q) => q.id));
    for (const q of QUESTS) {
      const start = questStart(q.id)!;
      expect(start.at).toEqual(q.start?.at ?? null);
      if (start.at) expect(areaOf(start.at[0], start.at[1])).toBeGreaterThanOrEqual(0);
      const placed = (q.steps ?? []).flatMap((step, i) => (step.at ? [{ n: i + 1, title: step.title, at: step.at }] : []));
      expect(start.steps).toEqual(placed);
    }
  });

  it("says levels plainly", () => {
    expect(levelsText([])).toBe("");
    expect(levelsText([{ level: 2 }, { level: 0 }] as never)).toBe("level 2");
    expect(levelsText([{ level: 5 }, { level: 2 }, { level: 2 }, { level: 9 }] as never)).toBe("levels 2, 5 and 9");
  });

  it("finds everyone a quest guide names, and says how those no map file places get there", () => {
    const ids = new Set(NPCS.map((n) => n.id));
    for (const q of QUESTS) for (const id of [q.start?.npc, ...(q.steps ?? []).map((st) => st.npc)]) if (id) expect(ids, `${q.id}: ${id}`).toContain(id);
    expect(npcById("canafis_stranger")).toMatchObject({ how: "changes", from: "Vanstrom Klause", at: [[3503, 3477, 0]] });
    expect(npcById("skeleton_hellhound")).toMatchObject({ how: "spawns", at: [[3506, 9834, 0]] });
    expect(npcById("chompy_bird")?.how).toBe("guide");
    expect(howThere(npcById("canafis_stranger")!)).toBe("Vanstrom Klause turns into them");
    expect(howThere(npcById("cook")!)).toBeNull();
  });
});
