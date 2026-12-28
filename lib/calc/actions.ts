import { NPCS } from "./combat";
import type { SkillKey, XpQuery } from "./query";
import data from "./xp.json";

/** What pays XP in each skill, written by `scripts/calculators.ts`. XP is in tenths. */
export type Action = { name: string; item: number | null; level: number; xp: number; members: boolean; group?: string; at?: readonly number[] };

const ACTIONS = data as Readonly<Record<string, readonly Action[]>>;

/**
 * A skill's actions. The fighting skills' are kills: 4 XP for each point of
 * damage in the skill being trained, 1.33 in Hitpoints whatever the style.
 */
export function actionsFor(skill: SkillKey): readonly Action[] {
  if (skill in ACTIONS) return ACTIONS[skill];
  const rate = skill === "hitpoints" ? 13.3 : 40;
  return NPCS.filter((n) => n.key !== "black_knight_titan").map((n) => ({
    name: `${n.name}${n.level > 0 ? ` (level ${n.level})` : ""}`,
    item: null,
    level: 1,
    xp: (n.hp * rate * (n.xp ?? 1000)) / 1000,
    members: false,
  }));
}

/** A skill's actions as the address narrows and sorts them; `level` is the one its XP reaches. */
export function chosenActions(q: XpQuery, level: number): Action[] {
  const text = q.q.toLowerCase();
  const key = (a: Action) => (q.sort === "xp" ? a.xp : q.sort === "name" ? a.name : a.level);
  return actionsFor(q.skill)
    .filter((a) => (!text || a.name.toLowerCase().includes(text) || a.group?.toLowerCase().includes(text)) && (!q.kind || a.group === q.kind) && (!q.world || a.members === (q.world === "members")) && (!q.can || a.level <= level))
    .sort((a, b) => {
      const [x, y] = [key(a), key(b)];
      return q.dir * (typeof x === "string" ? x.localeCompare(y as string, "en-GB") : x - (y as number));
    });
}

/** How many more of `action` take `xp` to `goal`. */
export function actionsLeft(xp: number, goal: number, action: Action): number {
  return Math.ceil((Math.max(0, goal - xp) * 10) / action.xp);
}
