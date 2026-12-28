import { DEFAULT_STATS, gearOf, npcOf, POTIONS, PRAYERS, SPELLS, type Gear, type Npc, type Potion, type Setup } from "./combat";
import { COMBAT_STATS, MAX_LEVEL, MAX_XP, type Stats } from "./levels";

/**
 * The calculators' addresses: each is its calculator's whole state, so a
 * setup can be copied and shared. Anything an address gets wrong is read as
 * not set.
 */

export const XP_PATH = "/calculators/xp";
export const COMBAT_PATH = "/calculators/combat";

export type CombatQuery = Setup & { npc: Npc | null };

const whole = (text: string | null, low: number, high: number): number | null => {
  if (text === null || !/^\d{1,9}$/.test(text)) return null;
  const n = Number(text);
  return n >= low && n <= high ? n : null;
};

export function parseCombat(params: URLSearchParams): CombatQuery {
  const stats: Stats = { ...DEFAULT_STATS };
  const levels = (params.get("lv") ?? "").split(".");
  if (levels.length === COMBAT_STATS.length) {
    COMBAT_STATS.forEach((stat, i) => {
      stats[stat] = whole(levels[i], 1, MAX_LEVEL) ?? stats[stat];
    });
  }
  const worn: Gear[] = [];
  for (const id of (params.get("wear") ?? "").split(".")) {
    const gear = /^\d{1,5}$/.test(id) ? gearOf(Number(id)) : undefined;
    if (gear && !worn.some((g) => g.slot === gear.slot || (g.two && gear.slot === "lefthand") || (gear.two && g.slot === "lefthand"))) worn.push(gear);
  }
  const [attack, strength] = (params.get("pray") ?? "").split(".").map(Number);
  const pot = params.get("pot") ?? "";
  const extras = (params.get("with") ?? "").split(".");
  return {
    stats,
    worn,
    npc: npcOf(params.get("npc") ?? "") ?? null,
    spell: SPELLS.find((s) => s.key === params.get("cast")) ?? null,
    potion: POTIONS.some((p) => p.key === pot) ? (pot as Potion) : "",
    attackPrayer: PRAYERS.attack.some(([p]) => p === attack) ? attack : 100,
    strengthPrayer: PRAYERS.strength.some(([p]) => p === strength) ? strength : 100,
    charge: extras.includes("charge"),
    garlic: extras.includes("garlic"),
  };
}

const href = (path: string, entries: readonly (readonly [string, string])[]) => {
  const query = new URLSearchParams(entries.filter(([, value]) => value !== "").map(([k, v]) => [k, v])).toString();
  return query ? `${path}?${query}` : path;
};

export function combatHref(q: CombatQuery): string {
  const levels = COMBAT_STATS.map((stat) => q.stats[stat]).join(".");
  return href(COMBAT_PATH, [
    ["lv", levels === COMBAT_STATS.map((stat) => DEFAULT_STATS[stat]).join(".") ? "" : levels],
    ["wear", q.worn.map((g) => g.id).join(".")],
    ["npc", q.npc?.id ?? ""],
    ["cast", q.spell?.key ?? ""],
    ["pot", q.potion],
    ["pray", q.attackPrayer === 100 && q.strengthPrayer === 100 ? "" : `${q.attackPrayer}.${q.strengthPrayer}`],
    ["with", [q.charge ? "charge" : "", q.garlic ? "garlic" : ""].filter(Boolean).join(".")],
  ]);
}

/** Skills by the name their icon and hiscores category go by. */
export const SKILLS = [
  ["attack", "Attack", 1],
  ["strength", "Strength", 3],
  ["defence", "Defence", 2],
  ["hitpoints", "Hitpoints", 4],
  ["ranged", "Ranged", 5],
  ["prayer", "Prayer", 6],
  ["magic", "Magic", 7],
  ["cooking", "Cooking", 8],
  ["woodcutting", "Woodcutting", 9],
  ["fletching", "Fletching", 10],
  ["fishing", "Fishing", 11],
  ["firemaking", "Firemaking", 12],
  ["crafting", "Crafting", 13],
  ["smithing", "Smithing", 14],
  ["mining", "Mining", 15],
  ["herblore", "Herblore", 16],
  ["agility", "Agility", 17],
  ["thieving", "Thieving", 18],
  ["runecraft", "Runecraft", 21],
] as const;
export type SkillKey = (typeof SKILLS)[number][0];

export const XP_SORTS = ["level", "name", "xp"] as const;

export type XpQuery = {
  skill: SkillKey;
  xp: number;
  to: number | null;
  q: string;
  /** One group of the skill's actions, or "". */
  kind: string;
  /** What a free world can do, or only what it can't. */
  world: "" | "free" | "members";
  /** Only what the level reached can do. */
  can: boolean;
  sort: (typeof XP_SORTS)[number];
  dir: 1 | -1;
};

export function parseXp(params: URLSearchParams): XpQuery {
  const skill = SKILLS.find(([key]) => key === params.get("skill"))?.[0] ?? "woodcutting";
  return {
    skill,
    xp: whole(params.get("xp"), 0, MAX_XP) ?? 0,
    to: whole(params.get("to"), 2, MAX_LEVEL),
    q: (params.get("q") ?? "").trim().slice(0, 40),
    kind: (params.get("kind") ?? "").slice(0, 40),
    world: params.get("world") === "free" ? "free" : params.get("world") === "members" ? "members" : "",
    can: params.get("can") === "1",
    sort: XP_SORTS.find((sort) => sort === params.get("sort")) ?? "level",
    dir: params.get("dir") === "desc" ? -1 : 1,
  };
}

export function xpHref(q: XpQuery): string {
  return href(XP_PATH, [
    ["skill", q.skill === "woodcutting" ? "" : q.skill],
    ["xp", q.xp > 0 ? String(q.xp) : ""],
    ["to", q.to === null ? "" : String(q.to)],
    ["q", q.q],
    ["kind", q.kind],
    ["world", q.world],
    ["can", q.can ? "1" : ""],
    ["sort", q.sort === "level" ? "" : q.sort],
    ["dir", q.dir === -1 ? "desc" : ""],
  ]);
}
