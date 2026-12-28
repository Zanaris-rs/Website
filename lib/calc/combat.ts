import gearData from "./gear.json";
import { COMBAT_STATS, type CombatStat, type Stats } from "./levels";
import npcData from "./npcs.json";
import spellData from "./spells.json";

/**
 * What a hit does, worked out as the game's scripts work it out: whole-number
 * arithmetic, rounded down at each step, in the scripts' order.
 *
 * `scripts/calculators.ts` writes the data and stops if the scripts these
 * formulas were copied from change: `player_combat_stat.rs2` (rolls and max
 * hit), `pvm_hit_roll.rs2`, `pvm_combat_damage.rs2`, `player_combat.rs2` (XP)
 * and `specs/`. A members world is assumed throughout.
 */

export type Slot = "hat" | "back" | "front" | "righthand" | "torso" | "lefthand" | "legs" | "hands" | "feet" | "ring" | "quiver";

export type Gear = {
  id: number;
  name: string;
  slot: string;
  /** In the order of `BONUSES`. */
  b: number[];
  members?: boolean;
  /** Takes both hands. */
  two?: boolean;
  /** Ticks between attacks. */
  speed?: number;
  /** A weapon's category, or a quiver item's. */
  kind?: string;
  needs?: Partial<Record<string, number>>;
  /** Ammunition may not outrank its bow. */
  tier?: number;
  /** Special attack energy, of 1000. */
  spec?: number;
  /** Poisoned with karambwan. */
  kp?: boolean;
  /** Its config name, when a formula asks after it. */
  key?: string;
};

export type Npc = {
  id: string;
  name: string;
  level: number;
  hp: number;
  def: number;
  mag: number;
  size?: number;
  /** Defence bonuses: stab, slash, crush, ranged, magic. */
  d: number[];
  undead?: boolean;
  demon?: boolean;
  /** The most one hit can do. */
  cap?: number;
  /** Combat XP, in thousandths of the usual. */
  xp?: number;
  key?: string;
};

export type Spell = { key: string; name: string; level: number; xp: number; max: number; members: boolean; staff: number | null };

export const GEAR = gearData as unknown as readonly Gear[];
export const NPCS = npcData as unknown as readonly Npc[];
export const SPELLS = spellData as readonly Spell[];

const gearById = new Map(GEAR.map((g) => [g.id, g]));
const npcById = new Map(NPCS.map((n) => [n.id, n]));
export const gearOf = (id: number) => gearById.get(id);
export const npcOf = (id: string) => npcById.get(id);

export const BONUSES = ["Stab", "Slash", "Crush", "Magic", "Range", "Stab", "Slash", "Crush", "Magic", "Range", "Strength", "Prayer", "Ranged strength"] as const;
const B = { stab: 0, slash: 1, crush: 2, magic: 3, ranged: 4, strength: 10, prayer: 11, rangedStrength: 12 } as const;

export type DamageType = "stab" | "slash" | "crush" | "ranged" | "magic";
const DEFENCE: Record<DamageType, number> = { stab: 0, slash: 1, crush: 2, ranged: 3, magic: 4 };

type Style = "accurate" | "aggressive" | "controlled" | "defensive" | "ranged accurate" | "rapid" | "longrange";
type Mode = readonly [Style, DamageType];

/** `combat.dbrow`: what each kind of weapon's buttons do, in order. */
const chop: readonly Mode[] = [["accurate", "slash"], ["aggressive", "slash"], ["aggressive", "crush"], ["defensive", "slash"]];
const crush: readonly Mode[] = [["accurate", "crush"], ["aggressive", "crush"], ["defensive", "crush"]];
const cut: readonly Mode[] = [["accurate", "slash"], ["aggressive", "slash"], ["controlled", "stab"], ["defensive", "slash"]];
const shoot: readonly Mode[] = [["ranged accurate", "ranged"], ["rapid", "ranged"], ["longrange", "ranged"]];
const MODES: Readonly<Record<string, readonly Mode[]>> = {
  "2h_sword": chop,
  axe: chop,
  blunt: crush,
  pickaxe: [["accurate", "stab"], ["aggressive", "stab"], ["aggressive", "crush"], ["defensive", "stab"]],
  scythe: [["accurate", "slash"], ["aggressive", "stab"], ["aggressive", "crush"], ["defensive", "slash"]],
  slash: cut,
  claws: cut,
  spear: [["controlled", "stab"], ["controlled", "slash"], ["controlled", "crush"], ["defensive", "stab"]],
  spiked: [["accurate", "crush"], ["aggressive", "crush"], ["controlled", "stab"], ["defensive", "crush"]],
  stab: [["accurate", "stab"], ["aggressive", "stab"], ["aggressive", "slash"], ["defensive", "stab"]],
  staff: crush,
  polearm: [["controlled", "stab"], ["aggressive", "slash"], ["defensive", "stab"]],
  bow: shoot,
  crossbow: shoot,
  thrown: shoot,
  javelin: shoot,
};

/** Attack, strength, ranged. */
const STYLE_BONUS: Readonly<Record<Style, readonly [number, number, number]>> = {
  accurate: [3, 0, 0],
  aggressive: [0, 3, 0],
  controlled: [1, 1, 0],
  defensive: [0, 0, 0],
  "ranged accurate": [0, 0, 3],
  rapid: [0, 0, 0],
  longrange: [0, 0, 0],
};

/** XP in tenths a point of damage, hitpoints apart. */
const STYLE_XP: Readonly<Record<Style, Partial<Record<CombatStat, number>>>> = {
  accurate: { attack: 40 },
  aggressive: { strength: 40 },
  controlled: { attack: 13.3, strength: 13.3, defence: 13.3 },
  defensive: { defence: 40 },
  "ranged accurate": { ranged: 40 },
  rapid: { ranged: 40 },
  longrange: { ranged: 20, defence: 20 },
};
const HITPOINTS_XP = 13.3;

/** `consume_effects.dbrow`: a flat boost, then a percentage of your level. */
export const POTIONS = [
  { key: "", name: "No potion", boosts: {} },
  { key: "combat", name: "Attack and strength", boosts: { attack: [3, 10], strength: [3, 10] } },
  { key: "super", name: "Super attack and strength", boosts: { attack: [5, 15], strength: [5, 15] } },
  { key: "zamorak", name: "Zamorak potion", boosts: { attack: [2, 20], strength: [2, 12] } },
  { key: "ranging", name: "Ranging potion", boosts: { ranged: [4, 10] } },
  { key: "magic", name: "Magic potion", boosts: { magic: [4, 0] } },
  { key: "mindbomb", name: "Wizard’s mind bomb", boosts: { magic: [2, 2] } },
] as const satisfies readonly { key: string; name: string; boosts: Partial<Record<CombatStat, readonly [number, number]>> }[];
export type Potion = (typeof POTIONS)[number]["key"];

export const PRAYERS = {
  attack: [
    [100, "No attack prayer", 1],
    [105, "Clarity of Thought", 7],
    [110, "Improved Reflexes", 16],
    [115, "Incredible Reflexes", 34],
  ],
  strength: [
    [100, "No strength prayer", 1],
    [105, "Burst of Strength", 4],
    [110, "Superhuman Strength", 13],
    [115, "Ultimate Strength", 31],
  ],
} as const;

export type Setup = {
  /** Your own levels, before any potion. */
  stats: Stats;
  potion: Potion;
  /** Percent: 100, 105, 110 or 115. */
  attackPrayer: number;
  strengthPrayer: number;
  worn: readonly Gear[];
  spell: Spell | null;
  /** The Charge spell is on. */
  charge: boolean;
  /** Garlic in the pack, for Count Draynor. */
  garlic: boolean;
};

export const DEFAULT_STATS: Stats = { attack: 1, strength: 1, defence: 1, hitpoints: 10, ranged: 1, prayer: 1, magic: 1 };

const div = (a: number, b: number) => Math.trunc(a / b);
/** The scripts' `scale(a, b, c)`. */
const scale = (a: number, b: number, c: number) => div(a * c, b);
const effective = (level: number, prayer: number) => scale(Math.max(100, prayer), 100, level);
const roll = (eff: number, bonus: number) => eff * (bonus + 64);
const maxHitOf = (strength: number) => div(strength + 320, 640);

export function boosted(setup: Setup): Stats {
  const out = { ...setup.stats };
  const boosts: Partial<Record<CombatStat, readonly [number, number]>> = POTIONS.find((p) => p.key === setup.potion)?.boosts ?? {};
  for (const stat of COMBAT_STATS) {
    const boost = boosts[stat];
    if (boost) out[stat] = Math.min(255, out[stat] + Math.trunc(boost[0] + (out[stat] * boost[1]) / 100));
  }
  return out;
}

/** `[proc,equip_get_bonuses]`: ammunition's strength counts only with something to fire it. */
export function bonuses(worn: readonly Gear[]): number[] {
  const weapon = worn.find((g) => g.slot === "righthand");
  const out = new Array<number>(BONUSES.length).fill(0);
  for (const g of worn) {
    const counts =
      g.slot !== "quiver" || !weapon || (g.kind === "arrows" && weapon.kind === "bow") || (g.kind === "bolts" && weapon.kind === "crossbow");
    g.b.forEach((n, i) => {
      if (i !== B.rangedStrength || counts) out[i] += n;
    });
  }
  return out;
}

/** The chance that a roll of 0 to `attack` beats one of 0 to `defence`. */
export function hitChance(attack: number, defence: number): number {
  const a = Math.max(0, attack);
  const d = Math.max(0, defence);
  return a > d ? 1 - (d + 2) / (2 * (a + 1)) : a / (2 * (d + 1));
}

/**
 * Attacks needed, on average, to take `hp` hitpoints when each lands with
 * `chance` and does `low` to `high`, all as likely. Counts the damage a last
 * hit wastes, which dividing by the average hit doesn't.
 */
export function attacksToKill(hp: number, chance: number, low: number, high: number): number {
  if (chance <= 0 || high <= 0) return Infinity;
  const each = 1 / (high - low + 1);
  const nothing = low <= 0 ? each : 0;
  const need = [0];
  for (let h = 1; h <= hp; h++) {
    let after = 0;
    for (let d = Math.max(1, low); d <= high; d++) if (d < h) after += need[h - d] * each;
    need[h] = (1 / chance + after) / (1 - nothing);
  }
  return need[hp];
}

export type Outcome = {
  id: string;
  label: string;
  type: DamageType;
  /** Why it does nothing, when it can't work at all. */
  cannot?: string;
  max: number;
  /** Null with nobody to hit. */
  chance: number | null;
  speed: number;
  dps: number | null;
  /** Seconds, on average. */
  kill: number | null;
  /** XP in tenths for one kill, by skill. */
  xp: Partial<Record<CombatStat, number>> | null;
};

export type Special = { name: string; hits: number; max: number; chance: number | null; average: number | null; energy: number };

type Hit = { low: number; high: number; cannot?: string };

const ELEMENTS: Readonly<Record<string, string>> = { air: "wind", water: "water", earth: "earth", fire: "fire" };
const SALARIN: Readonly<Record<string, number>> = { wind_strike: 9, water_strike: 10, earth_strike: 11, fire_strike: 12 };
const has = (worn: readonly Gear[], key: string) => worn.some((g) => g.key === key);

/** `pvm_combat_damage.rs2`: what a landed hit does to this monster. */
function damage(max: number, type: DamageType, setup: Setup, npc: Npc | null): Hit {
  const { worn, spell } = setup;
  const dagannoth = npc?.key?.startsWith("horror_dagganoth_") ? npc.key.slice("horror_dagganoth_".length) : null;
  const none = (cannot: string): Hit => ({ low: 0, high: 0, cannot });
  const garlic = npc?.key === "count_draynor" && setup.garlic ? 1 : 0;

  if (npc?.key === "ikov_firewarrior" && !(type === "ranged" && has(worn, "ice_arrow"))) return none("Only ice arrows hurt it");
  if (npc?.key === "delrith" && !has(worn, "silverlight")) return none("Only Silverlight hurts him");

  if (type === "magic" && spell) {
    if (spell.key === "crumble_undead" && npc && !npc.undead) return none("Only works on the undead");
    if (has(worn, "gauntlets_of_chaos") && spell.key.endsWith("_bolt")) max += 3;
    max += garlic;
    if (dagannoth) {
      const element = ELEMENTS[dagannoth];
      // The right element always does its most.
      return element && spell.key.startsWith(`${element}_`) ? { low: max, high: max } : none("Immune to this in this form");
    }
    const fixed = npc?.key === "salarin_the_twisted" ? SALARIN[spell.key] : undefined;
    if (fixed) return { low: fixed, high: fixed };
    return { low: 0, high: Math.min(max, npc?.cap ?? 1000) };
  }

  if (dagannoth && dagannoth !== (type === "ranged" ? "ranged" : "melee")) return none("Immune to this in this form");
  const plain = max;
  max += garlic;
  if (type === "ranged") {
    if (has(worn, "holy_water") && npc) {
      if (!npc.demon) return none("Holy water only hurts demons");
      max = scale(160, 100, plain) + (npc.key === "nezikchened" ? 5 : 0);
    }
  } else {
    if (npc?.demon && has(worn, "silverlight")) max = scale(160, 100, max);
    if (npc?.undead && has(worn, "crystalshard_necklace")) max = scale(7, 6, max);
  }
  return { low: 0, high: Math.min(max, npc?.cap ?? 1000) };
}

/** `[proc,pvm_attack_roll]`. */
function attackRoll(base: number, type: DamageType, worn: readonly Gear[], npc: Npc | null): number {
  if (npc?.key === "tbwt_beast" && (type === "magic" || !worn.find((g) => g.slot === "righthand")?.kp)) return 0;
  return type !== "ranged" && type !== "magic" && npc?.undead && has(worn, "crystalshard_necklace") ? scale(7, 6, base) : base;
}

export function defenceRoll(npc: Npc, type: DamageType): number {
  return roll((type === "magic" ? npc.mag : npc.def) + 9, npc.d[DEFENCE[type]]);
}

const TICK = 0.6;

function outcome(id: string, label: string, type: DamageType, attack: number, hit: Hit, speed: number, npc: Npc | null, rates: Partial<Record<CombatStat, number>>, cast = 0): Outcome {
  const base = { id, label, type, cannot: hit.cannot, max: hit.high, speed };
  if (!npc) return { ...base, chance: null, dps: null, kill: null, xp: null };
  const chance = hit.cannot ? 0 : hitChance(attack, defenceRoll(npc, type));
  const attacks = attacksToKill(npc.hp, chance, hit.low, hit.high);
  const xp: Partial<Record<CombatStat, number>> = {};
  const dealt = (npc.hp * (npc.xp ?? 1000)) / 1000;
  const titan = npc.key === "black_knight_titan";
  for (const [stat, rate] of Object.entries(rates)) xp[stat as CombatStat] = (titan ? 10 : rate) * dealt;
  xp.hitpoints = HITPOINTS_XP * dealt;
  // A spell pays its own XP on every cast, hit or not.
  if (cast) xp.magic = (xp.magic ?? 0) + cast * attacks;
  return { ...base, chance, dps: (chance * (hit.low + hit.high)) / 2 / (speed * TICK), kill: attacks * speed * TICK, xp };
}

/** Why this ammunition won't fire, or null. */
export function ammoProblem(worn: readonly Gear[]): string | null {
  const weapon = worn.find((g) => g.slot === "righthand");
  if (weapon?.kind !== "bow" && weapon?.kind !== "crossbow") return null;
  const ammo = worn.find((g) => g.slot === "quiver");
  const wants = weapon.key === "ogre_bow" ? "ogre_arrows" : weapon.kind === "bow" ? "arrows" : "bolts";
  if (!ammo) return `Needs ${wants.replace("_", " ")}`;
  if (ammo.kind !== wants) return `Only fires ${wants.replace("_", " ")}`;
  if ((ammo.tier ?? 0) > (weapon.tier ?? 0)) return "Not powerful enough for that ammunition";
  return null;
}

const upper = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Every way this setup can attack: the weapon's own styles, then the spell. */
export function attacks(setup: Setup, npc: Npc | null): Outcome[] {
  const { worn, spell } = setup;
  const stats = boosted(setup);
  const total = bonuses(worn);
  const weapon = worn.find((g) => g.slot === "righthand");
  const modes = MODES[weapon?.kind ?? ""] ?? crush;
  const wrong = ammoProblem(worn);
  const out = modes.map(([style, type], i) => {
    const [att, str, rng] = STYLE_BONUS[style];
    const ranged = type === "ranged";
    const aim = ranged ? effective(stats.ranged, 100) + 8 + rng : effective(stats.attack, setup.attackPrayer) + 8 + att;
    const power = ranged ? aim : effective(stats.strength, setup.strengthPrayer) + 8 + str;
    const max = maxHitOf(roll(power, total[ranged ? B.rangedStrength : B.strength]));
    const hit = wrong ? { low: 0, high: 0, cannot: wrong } : damage(max, type, setup, npc);
    const speed = (weapon?.speed ?? 4) - (style === "rapid" ? 1 : 0);
    const label = ranged ? upper(style.replace("ranged ", "")) : `${upper(style)} (${type})`;
    return outcome(String(i), label, type, attackRoll(roll(aim, total[B[type]]), type, worn, npc), hit, speed, npc, STYLE_XP[style]);
  });
  if (spell) out.push(cast(spell, setup, npc, stats, total));
  return out;
}

const GODS: Readonly<Record<string, string>> = { claws_of_guthix: "guthix", saradomin_strike: "saradomin", flames_of_zamorak: "zamorak" };

function cast(spell: Spell, setup: Setup, npc: Npc | null, stats: Stats, total: number[]): Outcome {
  const god = GODS[spell.key];
  const charged = setup.charge && god && has(setup.worn, `${god}_cape`) && has(setup.worn, `${god}_staff`);
  const max = charged ? scale(3, 2, spell.max) : spell.max;
  let hit = damage(max, "magic", { ...setup, spell }, npc);
  if (stats.magic < spell.level) hit = { low: 0, high: 0, cannot: `Needs ${spell.level} Magic` };
  else if (spell.staff !== null && !setup.worn.some((g) => g.id === spell.staff)) hit = { low: 0, high: 0, cannot: `Needs ${gearOf(spell.staff)?.name ?? "its staff"}` };
  const attack = attackRoll(roll(stats.magic + 9, total[B.magic]), "magic", setup.worn, npc);
  return outcome(`spell:${spell.key}`, spell.name, "magic", attack, hit, 5, npc, { magic: 20 }, spell.xp);
}

/** Every combat spell, as this setup would cast it. */
export function spellbook(setup: Setup, npc: Npc | null): Outcome[] {
  const stats = boosted(setup);
  const total = bonuses(setup.worn);
  return SPELLS.map((spell) => cast(spell, setup, npc, stats, total));
}

/** The best of them against this monster, or by max hit with nobody to hit. */
export function best(outcomes: readonly Outcome[]): Outcome | null {
  let top: Outcome | null = null;
  for (const o of outcomes) {
    if (o.cannot) continue;
    if (!top || (o.dps ?? o.max) > (top.dps ?? top.max)) top = o;
  }
  return top;
}

type Spec = {
  name: string;
  hits?: (npc: Npc | null) => number;
  /** Percent of the attack roll; "always" can't miss. */
  accuracy?: readonly [number, number] | "always";
  damage?: number;
  /** What it is rolled against, when not the style's own. */
  against?: DamageType;
  /** Worked from ranged level + 10 and the ammunition alone. */
  arrow?: true;
};

/** `skill_combat/scripts/player/specs`. */
const dagger: Spec = { name: "Puncture", hits: () => 2, accuracy: [115, 100], damage: 115, against: "slash" };
const SPECS: Readonly<Record<string, Spec>> = {
  dragon_dagger: dagger,
  dragon_dagger_p: dagger,
  dragon_longsword: { name: "Cleave", damage: 125, against: "slash" },
  dragon_mace: { name: "Shatter", accuracy: [125, 100], damage: 150, against: "crush" },
  dragon_halberd: { name: "Sweep", hits: (npc) => ((npc?.size ?? 1) > 1 ? 2 : 1), damage: 110, against: "slash" },
  rune_claws: { name: "Impale", damage: 110 },
  magic_shortbow: { name: "Snapshot", hits: () => 2, accuracy: [10, 7], arrow: true },
  magic_longbow: { name: "Powershot", accuracy: "always", arrow: true },
  rune_thrownaxe: { name: "Chainhit", arrow: true },
};

/** The weapon's special attack on the style that suits it best, or null. */
export function special(setup: Setup, npc: Npc | null): Special | null {
  const { worn } = setup;
  const weapon = worn.find((g) => g.slot === "righthand");
  const spec = SPECS[weapon?.key ?? ""];
  if (!weapon?.spec || !spec || ammoProblem(worn)) return null;
  const stats = boosted(setup);
  const total = bonuses(worn);
  const hits = spec.hits?.(npc) ?? 1;
  let top: Special | null = null;
  for (const [style, type] of MODES[weapon.kind ?? ""] ?? crush) {
    const [att, str, rng] = STYLE_BONUS[style];
    const ranged = type === "ranged";
    const aim = ranged ? effective(stats.ranged, 100) + 8 + rng : effective(stats.attack, setup.attackPrayer) + 8 + att;
    // These read one item's strength: the quiver's, or the axe itself.
    const ammo = weapon.kind === "bow" ? worn.find((g) => g.slot === "quiver") : weapon;
    const base = spec.arrow
      ? maxHitOf(roll(stats.ranged + 10, ammo?.b[B.rangedStrength] ?? 0))
      : maxHitOf(roll(effective(stats.strength, setup.strengthPrayer) + 8 + str, total[B.strength]));
    const hit = damage(scale(spec.damage ?? 100, 100, base), type, setup, npc);
    const aimed = attackRoll(roll(aim, total[B[type]]), type, worn, npc);
    const always = spec.accuracy === "always";
    const attack = Array.isArray(spec.accuracy) ? scale(spec.accuracy[0], spec.accuracy[1], aimed) : aimed;
    const chance = !npc ? null : hit.cannot ? 0 : always ? 1 : hitChance(attack, defenceRoll(npc, spec.against ?? type));
    const average = chance === null ? null : (hits * chance * (hit.low + hit.high)) / 2;
    if (!top || (average ?? hit.high) > (top.average ?? top.max)) top = { name: spec.name, hits, max: hit.high, chance, average, energy: weapon.spec };
  }
  return top;
}

/* --- choosing gear ---------------------------------------------------- */

/** The levels this item asks for that you don't have. */
export function missing(gear: Gear, stats: Stats): string[] {
  return Object.entries(gear.needs ?? {})
    .filter(([stat, level]) => (stats[stat as CombatStat] ?? 99) < (level ?? 0))
    .map(([stat, level]) => `${level} ${upper(stat)}`);
}

/** `worn` with `gear` put on: one item a slot, and nothing beside a two-handed weapon. */
export function wear(worn: readonly Gear[], gear: Gear): Gear[] {
  return [
    ...worn.filter((g) => g.slot !== gear.slot && !(gear.two && g.slot === "lefthand") && !(gear.slot === "lefthand" && g.two)),
    gear,
  ];
}

const METAL = ["full helm", "platebody", "platelegs", "kiteshield"];
const metal = (name: string) => [name, METAL.map((piece) => `${name} ${piece}`)] as const;

/** Armour worn together, by the names of its pieces. */
export const SETS: readonly { readonly name: string; readonly gear: readonly Gear[] }[] = (
  [
    ...["Bronze", "Iron", "Steel", "Black", "Mithril", "Adamant", "Rune"].map(metal),
    ["Dragon", ["Dragon med helm", "Dragon chainbody", "Dragon platelegs", "Dragon sq shield"]],
    ["Leather", ["Leather cowl", "Leather body", "Leather chaps", "Leather vambraces", "Leather boots"]],
    ["Studded leather", ["Coif", "Studded body", "Studded chaps", "Leather vambraces"]],
    ["Green dragonhide", ["Coif", "Dragonhide body", "Dragonhide chaps", "Dragon vambraces"]],
    ...["blue", "red", "black"].map((c) => [`${c[0].toUpperCase()}${c.slice(1)} dragonhide`, ["Coif", `Dragonhide body (${c})`, `Dragonhide chaps (${c})`, `Dragon vambraces (${c})`]] as const),
    ["Splitbark", ["Splitbark helm", "Splitbark body", "Splitbark legs", "Splitbark gauntlets", "Splitbark greaves"]],
  ] as (readonly [string, readonly string[]])[]
).map(([name, pieces]) => ({ name, gear: pieces.flatMap((piece) => GEAR.find((g) => g.name === piece) ?? []) }));

/** What a piece is worn for, in a few words. */
export function worth(gear: Gear): string {
  const [attack, defence] = [Math.max(...gear.b.slice(0, 5)), Math.max(...gear.b.slice(5, 10))];
  const parts = [
    [attack, "att"],
    [gear.b[B.strength], "str"],
    [gear.b[B.rangedStrength], "ranged str"],
    [defence, "def"],
    [gear.b[B.prayer], "prayer"],
  ] as const;
  return parts
    .filter(([n]) => n > 0)
    .slice(0, 2)
    .map(([n, what]) => `+${n} ${what}`)
    .join(", ");
}

/** What a slot can hold: what you can wear first, then by what it adds. */
export function gearFor(slot: string, stats: Stats): Gear[] {
  const sum = (g: Gear) => (slot === "righthand" ? Math.max(...g.b.slice(0, 5)) + g.b[B.strength] : g.b.reduce((a, b) => a + b, 0));
  // A colour, a trim or a charge changes nothing here: one of each will do.
  const seen = new Set<string>();
  const once = GEAR.filter((g) => {
    if (g.slot !== slot) return false;
    const key = `${g.name.replace(/\s*\(.*$/, "")}|${g.b}|${g.kp ?? ""}`;
    return !seen.has(key) && seen.add(key);
  });
  return once.sort((a, b) => Number(missing(a, stats).length > 0) - Number(missing(b, stats).length > 0) || sum(b) - sum(a));
}

export type Choice = { weapon: Gear; worn: Gear[]; ammo: Gear | null; best: Outcome };

const AMMO = GEAR.filter((g) => g.slot === "quiver" && !/\(|fire arrows/i.test(g.name)).sort((a, b) => b.b[B.rangedStrength] - a.b[B.rangedStrength]);

/** Wielded, but nothing anyone would choose: a random event's broken tools. */
const NO_CHOICE = /^Broken (axe|pickaxe)/;

/** Every weapon you can wield, best first, with the rest of the setup as it is. */
export function rankWeapons(setup: Setup, npc: Npc, freeOnly = false): Choice[] {
  const out: Choice[] = [];
  const seen = new Set<string>();
  for (const weapon of GEAR) {
    if (weapon.slot !== "righthand" || NO_CHOICE.test(weapon.name) || (freeOnly && weapon.members) || missing(weapon, setup.stats).length > 0) continue;
    let worn = wear(setup.worn, weapon);
    let ammo: Gear | null = null;
    if (ammoProblem(worn)) {
      const fits = AMMO.find((a) => !(freeOnly && a.members) && ammoProblem(wear(worn, a)) === null);
      if (!fits) continue;
      ammo = fits;
      worn = wear(worn, fits);
    }
    const top = best(attacks({ ...setup, worn, spell: null }, npc));
    if (!top || !top.dps) continue;
    // A poisoned copy fights the same: one row does for both.
    const key = `${weapon.name.replace(/\s*\(.*$/, "")}|${top.dps}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ weapon, worn, ammo, best: top });
  }
  return out.sort((a, b) => (b.best.dps ?? 0) - (a.best.dps ?? 0));
}
