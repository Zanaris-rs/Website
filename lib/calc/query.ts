import { DEFAULT_STATS, gearOf, npcOf, POTIONS, PRAYERS, SPELLS, type Gear, type Npc, type Potion, type Setup } from "./combat";
import { COMBAT_STATS, MAX_LEVEL, MAX_XP, type Stats } from "./levels";

/**
 * The calculators' addresses: each is its calculator's whole state, so a
 * setup can be copied and shared. Anything an address gets wrong is read as
 * not set.
 */

export const XP_PATH = "/calculators/xp";
export const COMBAT_PATH = "/calculators/combat";

/** `typed`: the levels are the address's own, not those of whoever is looking. */
export type CombatQuery = Setup & { npc: Npc | null; typed: boolean; who: string };

/** The player an address names, whose levels it uses; "" for the reader. */
export const nameIn = (text: string | null): string => (text !== null && /^[a-z0-9_ ]{1,12}$/i.test(text) ? text.trim() : "");

const whole = (text: string | null, low: number, high: number): number | null => {
  if (text === null || !/^\d{1,9}$/.test(text)) return null;
  const n = Number(text);
  return n >= low && n <= high ? n : null;
};

/** An address with no levels in it means the reader's: `mine`. */
export function parseCombat(params: URLSearchParams, mine: Stats = DEFAULT_STATS): CombatQuery {
  const stats: Stats = { ...mine };
  const levels = (params.get("lv") ?? "").split(".");
  const typed = levels.length === COMBAT_STATS.length;
  if (typed) {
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
    typed,
    who: nameIn(params.get("who")),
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
    ["who", q.who],
    ["lv", q.typed ? levels : ""],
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

/** "level" is a list's own order: a monster's, best to train on first. */
export const XP_SORTS = ["level", "name", "xp", "hour", "loot", "hp"] as const;

export type XpQuery = {
  who: string;
  skill: SkillKey;
  /** Null for the reader's own. */
  xp: number | null;
  to: number | null;
  q: string;
  /** One group of the skill's actions, or "". */
  kind: string;
  /** What a free world can do, or only what it can't. */
  world: "" | "free" | "members";
  /** Only what the level reached can do. */
  can: boolean;
  /** Magic's other list: what to fight, beside the spells. */
  fight: boolean;
  sort: (typeof XP_SORTS)[number];
  dir: 1 | -1;
};

export function parseXp(params: URLSearchParams): XpQuery {
  const skill = SKILLS.find(([key]) => key === params.get("skill"))?.[0] ?? "woodcutting";
  return {
    who: nameIn(params.get("who")),
    skill,
    xp: whole(params.get("xp"), 0, MAX_XP),
    to: whole(params.get("to"), 2, MAX_LEVEL),
    q: (params.get("q") ?? "").trim().slice(0, 40),
    kind: (params.get("kind") ?? "").slice(0, 40),
    world: params.get("world") === "free" ? "free" : params.get("world") === "members" ? "members" : "",
    can: params.get("can") === "1",
    fight: skill === "magic" && params.get("show") === "monsters",
    sort: XP_SORTS.find((sort) => sort === params.get("sort")) ?? "level",
    dir: params.get("dir") === "desc" ? -1 : 1,
  };
}

export function xpHref(q: XpQuery): string {
  return href(XP_PATH, [
    ["who", q.who],
    ["skill", q.skill === "woodcutting" ? "" : q.skill],
    ["xp", q.xp === null ? "" : String(q.xp)],
    ["to", q.to === null ? "" : String(q.to)],
    ["q", q.q],
    ["kind", q.kind],
    ["world", q.world],
    ["can", q.can ? "1" : ""],
    ["show", q.fight && q.skill === "magic" ? "monsters" : ""],
    ["sort", q.sort === "level" ? "" : q.sort],
    ["dir", q.dir === -1 ? "desc" : ""],
  ]);
}
