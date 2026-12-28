import { attacks, GEAR, missing, NPCS, SPELLS, wear, type DamageType, defenceRoll, type Gear, type Npc, type Outcome, type Setup } from "./combat";
import { combatLevel, type CombatStat, type Stats } from "./levels";
import type { XpQuery } from "./query";

/**
 * What to fight to train a combat skill. Every monster that stands in the
 * world is fought, by the combat calculator's own sums, with the plain gear
 * your levels allow; what is worth training on is then what pays the most XP
 * an hour, with something added for what it drops.
 */

export const FIGHTING = ["attack", "strength", "defence", "hitpoints", "ranged", "magic"] as const;
export type FightingSkill = (typeof FIGHTING)[number];
export const isFighting = (skill: string): skill is FightingSkill => (FIGHTING as readonly string[]).includes(skill);

export type Prey = {
  npc: Npc;
  /** The attack this skill trains with, on it. */
  with: Outcome;
  /** XP a kill in the skill, in tenths. */
  xp: number;
  /** Whole XP an hour, finding the next one counted. */
  hour: number;
  /** Coins an hour, by the game's own prices. */
  loot: number;
  /** The kinds of attack it defends worst against, of those that could be used: none when they are all as good. */
  weak: DamageType[];
  /** Well above you: it would be a hard fight. */
  tough: boolean;
};

const TYPES: readonly DamageType[] = ["stab", "slash", "crush", "ranged", "magic"];
const named = (name: string) => GEAR.find((g) => g.name === name)!;
const METALS = ["Rune", "Adamant", "Mithril", "Steel", "Iron", "Bronze"];
const BOWS = ["Magic", "Yew", "Maple", "Willow", "Oak"].map((wood) => named(`${wood} shortbow`));

/** The usual gear for these levels: what most people would have on by then. */
export function kitFor(skill: FightingSkill, stats: Stats): Pick<Setup, "worn" | "spell"> {
  const can = (g: Gear) => missing(g, stats).length === 0;
  const neck = named("Amulet of power");
  if (skill === "magic") {
    const spell = SPELLS.filter((s) => /^(wind|water|earth|fire)_/.test(s.key) && s.level <= stats.magic).reduce((a, b) => (b.max > a.max ? b : a));
    return { worn: [named("Staff of fire"), neck], spell };
  }
  if (skill === "ranged") {
    const bow = BOWS.find(can) ?? named("Shortbow");
    const arrow = METALS.map((m) => named(`${m} arrow`)).find((a) => (a.tier ?? 0) <= (bow.tier ?? 0)) ?? named("Bronze arrow");
    return { worn: wear(wear([bow], arrow), neck), spell: null };
  }
  const blade = [named("Dragon longsword"), ...METALS.map((m) => named(`${m} scimitar`))].find(can)!;
  return { worn: [blade, neck], spell: null };
}

/** Seconds between one kill and the next: a few to walk to it, more to wait where there are few. */
const between = (npc: Npc) => ((npc.n ?? 1) >= 8 ? 5 : (npc.n ?? 1) >= 4 ? 10 : 30);

/** Of every kind, or of the melee ones alone for whoever is training melee. */
export function weakness(npc: Npc, melee = false): DamageType[] {
  const types = melee ? TYPES.slice(0, 3) : TYPES;
  const rolls = types.map((type) => Math.max(0, defenceRoll(npc, type)));
  const least = Math.min(...rolls);
  // As good as each other within a twentieth.
  const weak = types.filter((_, i) => rolls[i] <= least * 1.05);
  return weak.length === types.length ? [] : weak;
}

/** XP an hour, raised by up to half for good drops. */
const RICH = 40_000;
const score = (p: Prey) => p.hour * (1 + Math.min(1, p.loot / RICH) / 2);

export function preyFor(skill: FightingSkill, stats: Stats): Prey[] {
  const setup: Setup = { stats, potion: "", attackPrayer: 100, strengthPrayer: 100, charge: false, garlic: false, ...kitFor(skill, stats) };
  const you = combatLevel(stats);
  const seen = new Set<string>();
  const out: Prey[] = [];
  for (const npc of [...NPCS].sort((a, b) => (b.n ?? 0) - (a.n ?? 0))) {
    // The titan pays by rules of his own, and a few are in quests alone.
    if (!npc.n || npc.key === "black_knight_titan") continue;
    // One of a name and level will do: the commonest.
    const name = `${npc.name}|${npc.level}`;
    if (seen.has(name)) continue;
    const paid = (o: Outcome) => (skill === "hitpoints" ? o.xp?.hitpoints : o.xp?.[skill as CombatStat]) ?? 0;
    const rate = (o: Outcome) => paid(o) / 10 / ((o.kill ?? Infinity) + between(npc));
    const top = attacks(setup, npc)
      .filter((o) => !o.cannot && Number.isFinite(o.kill) && paid(o) > 0 && (skill !== "magic" || o.type === "magic"))
      .reduce<Outcome | null>((a, b) => (a && rate(a) >= rate(b) ? a : b), null);
    if (!top) continue;
    seen.add(name);
    const kills = 3600 / (top.kill! + between(npc));
    out.push({ npc, with: top, xp: paid(top), hour: rate(top) * 3600, loot: (npc.loot ?? 0) * kills, weak: weakness(npc, skill !== "ranged" && skill !== "magic"), tough: npc.level > you * 1.25 + 10 });
  }
  return out.sort((a, b) => Number(a.tough) - Number(b.tough) || score(b) - score(a));
}

/** The monsters as the address narrows and sorts them. */
export function chosenPrey(all: readonly Prey[], q: Pick<XpQuery, "q" | "world" | "can" | "sort" | "dir">): Prey[] {
  const text = q.q.toLowerCase();
  const found = all.filter((p) => (!text || p.npc.name.toLowerCase().includes(text)) && (!q.world || Boolean(p.npc.free) === (q.world === "free")) && (!q.can || !p.tough));
  if (q.sort === "level") return found;
  const key = (p: Prey) => (q.sort === "name" ? p.npc.name : q.sort === "xp" ? p.xp : q.sort === "loot" ? p.loot : q.sort === "hp" ? p.npc.hp : p.hour);
  return found.sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    return q.dir * (typeof x === "string" ? x.localeCompare(y as string, "en-GB") : x - (y as number));
  });
}
