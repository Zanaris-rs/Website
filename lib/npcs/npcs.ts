import table from "./npcs.json";

/**
 * Everyone in the world, where (the map files' spawns, and where scripts bring the rest),
 * and what the site has on them (`npcs.json`, written by `npm run
 * npcs:update`, `scripts/update-npcs.mts`), with each quest's start. Small
 * enough for the Map pane to carry, so it needs none of the bigger tables.
 *
 * Pure: no database, no React.
 */

export type Spot = readonly [number, number, number];

export type Npc = {
  /** The content debugname: `cook`, `man2`. */
  readonly id: string;
  readonly name: string;
  /** The combat level shown, 0 for none. */
  readonly level: number;
  readonly ops: readonly string[];
  readonly at: readonly Spot[];
  readonly drop?: string;
  readonly shops?: readonly { readonly slug: string; readonly title: string }[];
  readonly quests?: readonly { readonly id: string; readonly start?: true }[];
  /**
   * For one no map file places: a script spawns it ("spawns"), someone changes
   * into it ("changes", `from` naming them when the script says surely who),
   * or it is only where its quest guide says ("guide").
   */
  readonly how?: "spawns" | "changes" | "guide";
  readonly from?: string;
};

/** How someone comes to be on the map, when no map file stands them there; null when one does. */
export function howThere(npc: Pick<Npc, "how" | "from">): string | null {
  if (npc.how === "spawns") return "a script brings them";
  if (npc.how === "changes") return npc.from ? `${npc.from} turns into them` : "someone here turns into them";
  if (npc.how === "guide") return "where the quest guide finds them";
  return null;
}

export type QuestStep = { readonly n: number; readonly title: string; readonly at: Spot };
export type QuestStart = {
  readonly id: string;
  readonly name: string;
  readonly members: boolean;
  readonly at: Spot | null;
  readonly npc?: string;
  /** The guide's steps that happen in one place, numbered as the guide numbers them. */
  readonly steps: readonly QuestStep[];
};

type Raw = { content: string; quests: QuestStart[]; npcs: Npc[] };
const RAW = table as unknown as Raw;

export const NPCS: readonly Npc[] = RAW.npcs;
export const QUEST_STARTS: readonly QuestStart[] = RAW.quests;

const BY_ID = new Map(NPCS.map((n) => [n.id, n]));
const QUEST_BY_ID = new Map(QUEST_STARTS.map((q) => [q.id, q]));

export function npcById(id: string): Npc | null {
  return BY_ID.get(id) ?? null;
}

export function questStart(id: string): QuestStart | null {
  return QUEST_BY_ID.get(id) ?? null;
}

const fold = (name: string) => name.trim().toLowerCase();

/**
 * Everyone who goes by a name, as the game shows it: "Man" is several npcs
 * (and levels), each with their own spawns.
 */
export type NpcName = { readonly name: string; readonly npcs: readonly Npc[]; readonly at: readonly Spot[] };

export const NPC_NAMES: readonly NpcName[] = (() => {
  const by = new Map<string, Npc[]>();
  for (const npc of NPCS) {
    const key = fold(npc.name);
    by.set(key, [...(by.get(key) ?? []), npc]);
  }
  return [...by.values()].map((npcs) => ({ name: npcs[0].name, npcs, at: npcs.flatMap((n) => n.at) }));
})();

const NAME_BY_KEY = new Map(NPC_NAMES.map((n) => [fold(n.name), n]));

export function npcNamed(name: string): NpcName | null {
  return NAME_BY_KEY.get(fold(name)) ?? null;
}

/** "level 2", "levels 2 and 5", or "" for none. */
export function levelsText(npcs: readonly Npc[]): string {
  const levels = [...new Set(npcs.map((n) => n.level).filter((l) => l > 0))].sort((a, b) => a - b);
  if (levels.length === 0) return "";
  if (levels.length === 1) return `level ${levels[0]}`;
  return `levels ${levels.slice(0, -1).join(", ")} and ${levels[levels.length - 1]}`;
}
