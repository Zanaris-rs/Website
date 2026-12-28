import { isFighting, preyFor } from "./training";
import { describe, expect, it } from "vitest";

import { actionsFor, actionsLeft, chosenActions } from "./actions";
import { ammoProblem, attacks, attacksToKill, best, bonuses, DEFAULT_STATS, GEAR, gearFor, hitChance, missing, NPCS, npcOf, rankWeapons, PRESETS, special, SPELLS, wear, type Gear, type Setup, presetWorn, worth } from "./combat";
import { combatLevel, levelForXp, toNextCombat, xpForLevel, type Stats } from "./levels";
import { combatHref, parseCombat, parseXp, SKILLS, xpHref } from "./query";

const MAXED: Stats = { attack: 99, strength: 99, defence: 99, hitpoints: 99, ranged: 99, prayer: 99, magic: 99 };
const item = (name: string): Gear => {
  const found = GEAR.find((g) => g.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
};
const setup = (patch: Partial<Setup> = {}): Setup => ({ stats: MAXED, potion: "", attackPrayer: 100, strengthPrayer: 100, worn: [], spell: null, charge: false, garlic: false, ...patch });
const spell = (key: string) => SPELLS.find((s) => s.key === key)!;
const foe = (key: string) => NPCS.find((n) => n.key === key)!;

describe("levels", () => {
  it("is the engine's table", () => {
    expect([2, 10, 50, 92, 99].map(xpForLevel)).toEqual([83, 1154, 101333, 6517253, 13034431]);
    for (let level = 1; level <= 99; level++) {
      expect(levelForXp(xpForLevel(level))).toBe(level);
      if (level > 1) expect(levelForXp(xpForLevel(level) - 1)).toBe(level - 1);
    }
  });

  it("counts combat level", () => {
    expect(combatLevel(DEFAULT_STATS)).toBe(3);
    expect(combatLevel(MAXED)).toBe(126);
    expect(toNextCombat(MAXED).attack).toBeNull();
    const next = toNextCombat({ ...DEFAULT_STATS, attack: 40, strength: 40 });
    expect(combatLevel({ ...DEFAULT_STATS, attack: 40 + next.attack!, strength: 40 })).toBe(combatLevel({ ...DEFAULT_STATS, attack: 40, strength: 40 }) + 1);
  });
});

describe("rolls", () => {
  it("has the chance that counting every pair gives", () => {
    for (const a of [0, 1, 2, 7, 20]) {
      for (const d of [0, 1, 3, 7, 19, 30]) {
        let wins = 0;
        for (let i = 0; i <= a; i++) for (let j = 0; j <= d; j++) if (i > j) wins++;
        expect(hitChance(a, d)).toBeCloseTo(wins / ((a + 1) * (d + 1)), 10);
      }
    }
  });

  it("counts attacks to kill", () => {
    // One hitpoint, a hit of 0 or 1 that always lands: a coin toss.
    expect(attacksToKill(1, 1, 0, 1)).toBeCloseTo(2, 10);
    expect(attacksToKill(10, 0.5, 5, 5)).toBeCloseTo(4, 10);
    expect(attacksToKill(5, 0, 0, 9)).toBe(Infinity);
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    let total = 0;
    for (let n = 0; n < 40000; n++) for (let hp = 12; hp > 0; total++) if (random() < 0.6) hp -= Math.floor(random() * 6);
    expect(total / 40000).toBeCloseTo(attacksToKill(12, 0.6, 0, 5), 0);
  });
});

describe("max hits", () => {
  it("is the scripts' arithmetic", () => {
    // (99 + 8 + 3) × 64, + 320, ÷ 640
    expect(attacks(setup(), null).map((o) => o.max)).toEqual([11, 11, 11]);
    // Strength 99, aggressive: 110 × (44 + 64) = 11880; + 320, ÷ 640 = 19.06
    expect(attacks(setup({ worn: [item("Rune scimitar")] }), null)[1].max).toBe(19);
    // Super strength: 99 + 5 + 14 = 118; × 1.15 = 135; + 11 = 146; × 108 = 15768
    expect(attacks(setup({ worn: [item("Rune scimitar")], potion: "super", strengthPrayer: 115 }), null)[1].max).toBe(25);
  });

  it("counts arrows only with a bow to fire them", () => {
    const arrows = item("Rune arrow");
    expect(bonuses([arrows, item("Rune scimitar")])[12]).toBe(0);
    expect(bonuses([arrows, item("Magic shortbow")])[12]).toBe(49);
    expect(ammoProblem([arrows, item("Oak shortbow")])).toMatch(/powerful/);
    expect(ammoProblem([item("Magic shortbow")])).toBe("Needs arrows");
    expect(ammoProblem([arrows, item("Magic shortbow")])).toBeNull();
  });

  it("fires rapid a tick sooner", () => {
    const [accurate, rapid] = attacks(setup({ worn: [item("Magic shortbow"), item("Rune arrow")] }), null);
    expect(accurate.speed - rapid.speed).toBe(1);
  });
});

describe("monsters with rules of their own", () => {
  it("doubles down on demons with Silverlight", () => {
    const demon = npcOf("lesser-demon-82")!;
    const worn = [item("Silverlight")];
    const plain = attacks(setup({ worn }), null)[1].max;
    expect(attacks(setup({ worn }), demon)[1].max).toBe(Math.floor((plain * 160) / 100));
  });

  it("lets the Dagannoth mother be hurt only by what her form allows", () => {
    const air = foe("horror_dagganoth_air");
    expect(attacks(setup(), air).every((o) => o.cannot)).toBe(true);
    const wind = attacks(setup({ spell: spell("wind_wave") }), air).at(-1)!;
    expect(wind.cannot).toBeUndefined();
    // Always the full 17.
    expect(wind.dps).toBeCloseTo((wind.chance! * 17) / 3, 10);
    expect(attacks(setup({ spell: spell("fire_wave") }), air).at(-1)!.cannot).toBeTruthy();
  });

  it("keeps crumble undead for the undead", () => {
    expect(attacks(setup({ spell: spell("crumble_undead") }), npcOf("lesser-demon-82")!).at(-1)!.cannot).toMatch(/undead/);
  });

  it("raises a god spell only with Charge, the cape and the staff", () => {
    const god = (patch: Partial<Setup>) => attacks(setup({ spell: spell("saradomin_strike"), ...patch }), null).at(-1)!;
    const staff = GEAR.find((g) => g.key === "saradomin_staff")!;
    const cape = GEAR.find((g) => g.key === "saradomin_cape")!;
    expect(god({}).cannot).toMatch(/saradomin/);
    expect(god({ worn: [staff], charge: true }).max).toBe(20);
    expect(god({ worn: [staff, cape] }).max).toBe(20);
    expect(god({ worn: [staff, cape], charge: true }).max).toBe(30);
  });
});

describe("a kill", () => {
  it("pays for the damage, and magic for every cast besides", () => {
    const demon = npcOf("lesser-demon-82")!;
    const melee = attacks(setup({ worn: [item("Rune scimitar")] }), demon)[0];
    expect(melee.xp!.attack).toBeCloseTo(79 * 40, 6);
    expect(melee.xp!.hitpoints).toBeCloseTo(79 * 13.3, 6);
    const magic = attacks(setup({ spell: spell("fire_wave") }), demon).at(-1)!;
    expect(magic.xp!.magic).toBeCloseTo(79 * 20 + (425 * magic.kill!) / 3, 6);
  });

  it("gives the dagger's special two hits at 115%", () => {
    const worn = [item("Dragon dagger")];
    const spec = special(setup({ worn }), npcOf("lesser-demon-82")!)!;
    expect(spec).toMatchObject({ hits: 2, energy: 250 });
    expect(spec.max).toBe(Math.floor((attacks(setup({ worn }), null)[1].max * 115) / 100));
    expect(special(setup({ worn: [item("Rune scimitar")] }), null)).toBeNull();
  });
});

describe("choosing gear", () => {
  it("takes the shield off for a two-handed weapon", () => {
    const shield = GEAR.find((g) => g.slot === "lefthand")!;
    const worn = wear([shield], item("Magic shortbow"));
    expect(worn.map((g) => g.slot)).toEqual(["righthand"]);
    expect(wear(worn, shield)).toEqual([shield]);
  });

  it("ranks only what you can wield, best first", () => {
    const novice = rankWeapons(setup({ stats: DEFAULT_STATS }), npcOf("goblin-2")!);
    expect(novice.length).toBeGreaterThan(5);
    expect(novice.every((c) => Object.values(c.weapon.needs ?? {}).every((l) => (l ?? 0) <= 1))).toBe(true);
    const dps = novice.map((c) => c.best.dps!);
    expect(dps).toEqual([...dps].sort((a, b) => b - a));
    expect(rankWeapons(setup(), npcOf("goblin-2")!, true).some((c) => c.weapon.members || c.ammo?.members)).toBe(false);
  });

  it("finds a best style for every weapon", () => {
    for (const g of GEAR.filter((x) => x.slot === "righthand" && x.kind !== "bow" && x.kind !== "crossbow")) expect(best(attacks(setup({ worn: [g] }), null)), g.name).not.toBeNull();
  });
});

describe("addresses", () => {
  it("carries a whole setup there and back", () => {
    const q = parseCombat(new URLSearchParams("lv=60.61.62.63.64.43.70&wear=1333.1169&npc=lesser-demon-82&cast=fire_wave&pot=super&pray=110.115&with=charge.garlic"));
    expect(q.stats).toEqual({ attack: 60, strength: 61, defence: 62, hitpoints: 63, ranged: 64, prayer: 43, magic: 70 });
    expect(q.worn.map((g) => g.name)).toEqual(["Rune scimitar", "Coif"]);
    expect(parseCombat(new URL(combatHref(q), "http://x").searchParams)).toEqual(q);
  });

  it("leaves the levels out unless they were typed", () => {
    const mine = { ...MAXED, attack: 42 };
    const q = parseCombat(new URLSearchParams("who=lynx titan&npc=lesser-demon-82"), mine);
    expect(q).toMatchObject({ who: "lynx titan", typed: false, stats: mine });
    expect(combatHref(q)).not.toContain("lv=");
    expect(parseXp(new URLSearchParams("skill=magic")).xp).toBeNull();
  });

  it("reads nonsense as not set", () => {
    const q = parseCombat(new URLSearchParams("lv=0.200.x&wear=99999.-1.1333.1333&npc=nobody&cast=x&pot=x&pray=300"));
    expect(q).toMatchObject({ stats: DEFAULT_STATS, npc: null, spell: null, potion: "", attackPrayer: 100 });
    expect(q.worn).toHaveLength(1);
    expect(combatHref(parseCombat(new URLSearchParams()))).toBe("/calculators/combat");
    expect(xpHref(parseXp(new URLSearchParams("skill=dancing&xp=-4&to=500")))).toBe("/calculators/xp");
  });
});

describe("choosing gear", () => {
  it("puts on whole outfits: one to a slot, and nothing a pure can't wear", () => {
    for (const { name, gear } of PRESETS) {
      expect(gear.length, name).toBeGreaterThanOrEqual(6);
      expect(new Set(gear.map((g) => g.slot)).size, name).toBe(gear.length);
      // No shield beside a weapon that needs both hands.
      expect(gear.reduce<readonly Gear[]>(wear, []).length, name).toBe(gear.length);
      const levels = Object.fromEntries(Object.entries({ Defence: "defence", Ranged: "ranged", Magic: "magic" }).map(([word, stat]) => [stat, Number(new RegExp(`(\\d+) ${word}`).exec(name)?.[1] ?? 99)]));
      if (levels.defence < 99) for (const g of gear) expect(missing(g, { ...MAXED, defence: levels.defence }), `${name}: ${g.name}`).toEqual([]);
      if (/free worlds/.test(name)) expect(gear.filter((g) => g.members).map((g) => g.name), name).toEqual([]);
    }
    const max = PRESETS[0];
    expect(presetWorn([...max.gear].reverse(), null)).toBe(max);
    expect(presetWorn(max.gear.slice(1), null)).toBeNull();
  });

  it("lists the best first", () => {
    const names = (how: "melee" | "ranged" | "magic") => gearFor("righthand", how).map((g) => g.name);
    expect(names("melee")[0]).toBe("Dragon longsword");
    expect(names("melee").filter((n) => n.includes("longsword"))[0]).toBe("Dragon longsword");
    expect(names("melee").indexOf("Decorative sword")).toBeGreaterThan(10);
    expect(names("ranged")[0]).toBe("Magic shortbow");
    expect(gearFor("hands", "ranged")[0].name).toBe("Dragon vambraces (black)");
    expect(gearFor("ring")[0].name).toBe("Ring of recoil");
  });

  it("says which attack a piece helps", () => {
    expect(worth(item("Leather vambraces"))).toMatch(/^\+4 ranged attack/);
    expect(worth(item("Climbing boots"))).toMatch(/^\+2 strength/);
  });
});

describe("what to fight", () => {
  const at = (level: number) => ({ ...MAXED, ...Object.fromEntries(Object.keys(MAXED).map((k) => [k, level])) }) as typeof MAXED;

  it("puts easy things first, and hard ones last", () => {
    const prey = preyFor("attack", at(20));
    expect(prey.length).toBeGreaterThan(200);
    const tough = prey.map((p) => p.tough);
    expect(tough.slice(tough.indexOf(true)).every(Boolean)).toBe(true);
    expect(prey.slice(0, 10).every((p) => p.npc.level < 40)).toBe(true);
  });

  it("knows blue dragons are good for magic, but not the best", () => {
    const magic = preyFor("magic", at(85));
    const dragon = magic.findIndex((p) => p.npc.name === "Blue dragon");
    expect(magic[dragon].weak).toEqual(["magic"]);
    expect(dragon).toBeGreaterThan(0);
    expect(dragon).toBeLessThan(20);
  });
});

describe("the XP list", () => {
  const read = (text: string) => parseXp(new URLSearchParams(text));

  it("narrows by kind, world and level, and says so in its address", () => {
    const q = read("skill=thieving&kind=Doors&can=1&sort=xp&dir=desc");
    expect(read(xpHref(q).split("?")[1])).toEqual(q);
    const doors = chosenActions(q, 40);
    expect(doors.length).toBeGreaterThan(3);
    expect(doors.every((a) => a.group === "Doors" && a.level <= 40)).toBe(true);
    expect(doors.map((a) => a.xp)).toEqual(doors.map((a) => a.xp).sort((a, b) => b - a));
    expect(chosenActions(read("skill=cooking&world=free"), 1).every((a) => !a.members)).toBe(true);
  });

  it("knows the ways that aren't in a table", () => {
    const find = (skill: string, name: string) => chosenActions(read(`skill=${skill}&q=${name}`), 99)[0];
    expect(find("cooking", "jug of wine")).toMatchObject({ level: 35, xp: 1100 });
    expect(find("smithing", "cannonball")).toMatchObject({ level: 35, xp: 375 });
    expect(find("agility", "1,000 arena tickets")).toMatchObject({ xp: 3200000 });
  });
});

describe("XP actions", () => {
  it("has something for every skill, each paying XP", () => {
    for (const [skill] of SKILLS) {
      if (isFighting(skill) && skill !== "magic") continue;
      const actions = actionsFor(skill);
      expect(actions.length, skill).toBeGreaterThan(0);
      for (const a of actions) expect(a.xp, a.name).toBeGreaterThan(0);
    }
  });

  it("counts what is left", () => {
    const willow = actionsFor("woodcutting").find((a) => a.name.startsWith("Willow"))!;
    expect(actionsLeft(xpForLevel(30), xpForLevel(60), willow)).toBe(Math.ceil((273742 - 13363) / 67.5));
    expect(actionsLeft(500, 400, willow)).toBe(0);
  });
});

it("knows no gear that players can't have", () => {
  // Staff mode has a dagger with 255 in everything; the game's best weapon bonus is well under that.
  expect(GEAR.filter((g) => Math.max(...g.b) > 150).map((g) => g.name)).toEqual([]);
});

it("knows the levels gear asks for, past any quest check before them", () => {
  const needs = (name: string) => GEAR.find((g) => g.name === name)?.needs;
  expect(needs("Fremennik blade")).toEqual({ attack: 30 });
  expect(needs("Staff of iban")).toEqual({ attack: 50, magic: 50 });
  expect(needs("Rune scimitar")).toEqual({ attack: 40 });
});
