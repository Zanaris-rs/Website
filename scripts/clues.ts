/**
 * The treasure trail guide, read together with the content it describes:
 *
 *   content/clues/guide.json   written by hand: each clue's answer where the
 *                              scroll does not say it outright (a map, an
 *                              anagram, a riddle), who to talk to, and each
 *                              tier's load-out: what to take on a trail
 *   lib/clues/clues.json       what the site shows
 *
 * Everything else is read from the game: which clues each tier draws from
 * (`trail_<tier>_enum`), each scroll's words, the square to dig or search
 * (`trail_coord`), which are searched (`trail_loc`), which need the sextant,
 * which bring a Zamorak or Saradomin wizard up when you dig
 * (`trail_guardian`), the challenge questions and their answers, the puzzle
 * boxes, the monster whose key opens a locked chest or drawers
 * (`trail_checkmediumdrop`), the map each map clue opens (drawn by
 * `npm run clues:maps`), the monsters that drop each tier (from
 * `lib/drops/drops.json`), how many clues a trail is and what the casket
 * gives. The nearest teleports are measured from the teleports' own
 * squares in the scripts. A guide names npcs and items by their debugnames,
 * so a renamed one fails here rather than showing a wrong place.
 *
 *   npm run clues:update        CONTENT_DIR defaults to ../Content
 *   bun scripts/clues.ts --report   prints each clue with the places near it
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { first, paramsOf, placed, readBlocks, readConstants, readPack } from "./worldnav/configs";

const CONTENT = path.resolve(process.env.CONTENT_DIR ?? "../Content");
const SCRIPTS = path.join(CONTENT, "scripts");
const TRAIL = path.join(SCRIPTS, "minigames/game_trail");
const REPORT = process.argv.includes("--report");

const objs = readBlocks(SCRIPTS, ".obj");
const npcs = readBlocks(SCRIPTS, ".npc");
const enums = readBlocks(SCRIPTS, ".enum");
const rows = readBlocks(SCRIPTS, ".dbrow");
const constants = readConstants(SCRIPTS);
const objIds = new Map(readPack(CONTENT, "obj").map((name, id) => [name, id]));
const npcNames = new Set(readPack(CONTENT, "npc").filter(Boolean));
const calcNpcs = JSON.parse(readFileSync("lib/calc/npcs.json", "utf8")) as { id: string; name: string; level: number }[];
const drops = JSON.parse(readFileSync("lib/drops/drops.json", "utf8")) as { monsters: { id: string; kinds: { n: number; rows: (number | string)[][] }[] }[] };
const labels = JSON.parse(readFileSync("lib/map/labels.json", "utf8")) as { name: string; x: number; z: number; size: number }[];

const problems: string[] = [];
const warnings: string[] = [];

type Spot = [number, number, number];
const TIERS = ["easy", "medium", "hard"] as const;
type Tier = (typeof TIERS)[number];

/** `0_50_50_21_18` (level, square x, square z, x, z) to `[x, z, level]`. */
function coord(text: string): Spot {
  const [level, mx, mz, x, z] = text.split("_").map(Number);
  return [mx * 64 + x, mz * 64 + z, level];
}

const objName = (obj: string) => first(objs.get(obj), "name") ?? obj;
const objId = (obj: string, where: string): number => {
  const id = objIds.get(obj);
  if (id === undefined) problems.push(`${where}: no obj called ${obj}`);
  return id ?? -1;
};
const npcName = (npc: string) => first(npcs.get(npc), "name") ?? npc;
const npcLevel = (npc: string) => Number(first(npcs.get(npc), "vislevel")) || 0;

/* --- where things stand --------------------------------------------------- */

const spots = new Map<string, Spot[]>();
const locsAt = new Map<string, string[]>();
const locsAll = (key: string) => locsAt.get(key) ?? [];
for (const p of placed(CONTENT)) {
  const key = `${p.kind}:${p.name}`;
  if (!spots.has(key)) spots.set(key, []);
  spots.get(key)!.push([p.x, p.z, p.level]);
  if (p.kind === "loc") locsAt.set(`${p.x}_${p.z}_${p.level}`, [...locsAll(`${p.x}_${p.z}_${p.level}`), p.name]);
}

/** What a searched square holds, when it is one of the things clues hide in: "Crate", "Drawers". */
const SEARCHED = new Set(["Crate", "Crates", "Boxes", "Drawers", "Closed chest", "Chest", "Bookcase", "Cupboard", "Sacks", "Barrel"]);
function locNameAt([x, z, level]: Spot): string | null {
  const names = [...locsAll(`${x}_${z}_${level}`)].map((loc) => first(readLoc(loc), "name")).filter((n): n is string => n !== null && SEARCHED.has(n));
  const name = names[0];
  return name === "Closed chest" ? "Chest" : name ?? null;
}
const locBlocks = readBlocks(SCRIPTS, ".loc");
const readLoc = (name: string) => locBlocks.get(name);

/** The nearest map labels to a square, nearest first, as a report aid. */
function near([x, z]: Spot, count = 2): string {
  const surface = z >= 6400 ? z - 6400 : z;
  return labels
    .map((l) => ({ l, d: Math.max(Math.abs(l.x - x), Math.abs(l.z - surface)) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, count)
    .map(({ l, d }) => `${l.name} (${d})`)
    .join(", ");
}

/** Wilderness level of a square, or 0: `wilderness_levels.rs2` over `wilderness_zones`. */
function wilderness([x, z]: Spot): number {
  for (const value of rows.get("wilderness_zones")?.keys.get("data") ?? []) {
    const [, a, b] = value.split(",");
    const [x1, z1] = coord(a);
    const [x2, z2] = coord(b);
    if (x >= x1 && x <= x2 && z >= z1 && z <= z2) return Math.floor((z - z1) / 8) + 1;
  }
  return 0;
}

/* --- teleports ------------------------------------------------------------ */

type Teleport = { id: string; name: string; kind: "spell" | "jewellery" | "tree" | "glider"; at: Spot; needs?: string; level?: number; obj?: number };
const teleports: Teleport[] = [];

for (const [name, block] of rows) {
  const m = name.match(/^magic_spell_teleport_(\w+)$/);
  if (!m) continue;
  const data = block.keys.get("data") ?? [];
  const tele = data.find((d) => d.startsWith("tele_coord,"));
  if (!tele) continue;
  const at = coord(tele.split(",")[1]);
  const level = Number(data.find((d) => d.startsWith("levelrequired,"))?.split(",")[1]);
  const title = m[1][0].toUpperCase() + m[1].slice(1);
  // The Watchtower's square in this content is off every map sheet; it is left out rather than measured wrong.
  if (!(at[0] >= 2048 && at[0] < 3648 && ((at[1] >= 2624 && at[1] < 4032) || (at[1] >= 9024 && at[1] < 10432)))) {
    warnings.push(`${title} Teleport lands at ${at.join(",")}, off the map; left out of the nearest teleports`);
    continue;
  }
  const needs = m[1] === "ardougne" ? "Plague City" : m[1] === "trollheim" ? "Eadgar's Ruse" : undefined;
  teleports.push({ id: `spell-${m[1]}`, name: `${title} Teleport`, kind: "spell", at, level, ...(needs ? { needs } : {}) });
}
{
  // Amulet of glory: `amulet_of_glory.rs2`, its four choices and their squares in order.
  const source = readFileSync(path.join(SCRIPTS, "general/scripts/enchanted_jewellry/amulet_of_glory.rs2"), "utf8");
  const choice = source.match(/~p_choice5_header\("([^"]+)", 1, "([^"]+)", 2, "([^"]+)", 3, "([^"]+)", 4/)!;
  const squares = [...source.matchAll(/case (\d) : ~player_teleport_normal\((\w+)\)/g)];
  for (const [, n, c] of squares) {
    const place = choice[Number(n)].replace(/\.$/, "");
    teleports.push({ id: `glory-${n}`, name: `Amulet of glory: ${place}`, kind: "jewellery", at: coord(c), obj: objIds.get("amulet_of_glory_4") });
  }
  // Ring of dueling: `ring_of_dueling.rs2`, the Duel Arena and Castle Wars.
  const duel = readFileSync(path.join(SCRIPTS, "general/scripts/enchanted_jewellry/ring_of_dueling.rs2"), "utf8");
  const arenas = [...duel.matchAll(/~player_teleport_normal\(map_findsquare\((\w+),/g)].map((m) => coord(m[1]));
  if (arenas.length !== 2) problems.push("the ring of dueling no longer has two squares; check ring_of_dueling.rs2");
  arenas.forEach((at, i) => teleports.push({ id: `duel-${i + 1}`, name: `Ring of dueling: ${i === 0 ? "Duel Arena" : "Castle Wars"}`, kind: "jewellery", at, obj: objIds.get("ring_of_dueling_8") }));
  // Games necklace: into the Burthorpe Games Room, a ladder under Burthorpe; measured from the ladder's top.
  const games = readFileSync(path.join(SCRIPTS, "general/scripts/enchanted_jewellry/necklace_of_minigames.rs2"), "utf8");
  if (!games.includes("0_34_77_31_12")) problems.push("the games necklace no longer lands in the Games Room; check its square");
  teleports.push({ id: "games", name: "Games necklace: Burthorpe", kind: "jewellery", at: [2898, 3567, 0], obj: objIds.get("necklace_of_minigames_8") });
}
for (const [key, name] of [["khazard_tree", "Battlefield of Khazard"], ["varrock_tree", "Forest north of Varrock"], ["village_tree", "Tree Gnome Village"], ["stronghold_tree", "Gnome Stronghold"]] as const) {
  teleports.push({ id: `tree-${key}`, name: `Spirit tree: ${name}`, kind: "tree", at: coord(constants.get(key)!), needs: "Tree Gnome Village" });
}
for (const [key, name] of [["ta_quir_priw", "Ta Quir Priw (Gnome Stronghold)"], ["sindarpos", "Sindarpos (White Wolf Mountain)"], ["lemanto_andra", "Lemanto Andra (Digsite)"], ["kar_hewo", "Kar-Hewo (Al Kharid)"], ["gandius", "Gandius (Karamja)"]] as const) {
  const at = coord(constants.get(key)!);
  teleports.push({ id: `glider-${key}`, name: `Gnome glider: ${name}`, kind: "glider", at: [at[0], at[1], 0], needs: "The Grand Tree" });
}

/** The nearest few ways in, by squares as the crow flies: always the nearest spell or jewellery, then any quest way nearer still. */
function nearest([x, z]: Spot): { id: string; d: number }[] {
  const surface = z >= 6400 ? z - 6400 : z;
  const ranked = teleports.map((t) => ({ t, d: Math.max(Math.abs(t.at[0] - x), Math.abs(t.at[1] - surface)) })).sort((a, b) => a.d - b.d);
  const plain = ranked.filter((r) => !r.t.needs);
  const out = plain.slice(0, 2);
  const quest = ranked.find((r) => r.t.needs);
  if (quest && quest.d < out[0].d) out.unshift(quest);
  return out.map((r) => ({ id: r.t.id, d: r.d }));
}

/* --- the scripts ---------------------------------------------------------- */

const tierSource = (tier: Tier) => readFileSync(path.join(TRAIL, "scripts", tier, `trail_clue_${tier}.rs2`), "utf8");
/** Which map each map clue opens. */
const mapOf = new Map<string, string>();
for (const tier of TIERS) for (const m of tierSource(tier).matchAll(/\[opheld1,(\w+)\]\s*~full_trail_readclue_map\((\w+)\)/g)) mapOf.set(m[1], m[2]);

/** The monster whose kill drops a locked riddle's key: `trail_checkmediumdrop`. */
const keyOf = new Map<string, { who: string; npc?: string }>();
{
  const source = tierSource("medium");
  for (const m of source.matchAll(/if\((.+?) & inv_total\(inv, (trail_clue_medium_riddle\d+)\) > 0/g)) {
    const test = m[1];
    const type = test.match(/npc_type = (\w+)/);
    const category = test.match(/npc_category = (\w+)/);
    const name = test.match(/compare\(npc_name, "([^"]+)"\)/);
    if (type) {
      if (!npcNames.has(type[1])) problems.push(`key drop: no npc ${type[1]}`);
      keyOf.set(m[2], { who: npcName(type[1]), npc: type[1] });
    } else if (category) keyOf.set(m[2], { who: `any ${category[1]}` });
    else if (name) keyOf.set(m[2], { who: `any ${name[1].toLowerCase()}` });
    else problems.push(`key drop: cannot read "${test}"`);
  }
}

/** A locked riddle's chest or drawers: the square its `riddle_loc_medium_expNNN` label is tested on. */
const lockedAt = new Map<string, Spot>();
for (const file of ["general_use/scripts/drawers.rs2", "general_use/scripts/chests.rs2"]) {
  const source = readFileSync(path.join(SCRIPTS, file), "utf8");
  for (const m of source.matchAll(/loc_coord = (\d+_\d+_\d+_\d+_\d+)\) \{\s*(?:\/\/[^\n]*\s*)*(?:if\(inv_total\(inv, trail_clue_easy_vague003\) = 1\) \{\s*@riddle_loc_easy_exp008;\s*\} else \{\s*)?@riddle_loc_medium_exp(\d+)/g)) {
    lockedAt.set(`trail_clue_medium_riddle${m[2]}`, coord(m[1]));
  }
}

/** Rewards: how many rolls, the rare table's chance, and what is on it. */
function rewards(tier: Tier) {
  const source = readFileSync(path.join(TRAIL, "scripts", tier, `trail_clue_${tier}_reward.rs2`), "utf8");
  const rolls = source.match(/\$rolls = calc\((\d+) \+ random\((\d+)\)\)/)!;
  const rare = source.match(/if\s*\(random\((\d+)\) = 0\)/)!;
  const section = (proc: string) => {
    const at = source.indexOf(`[proc,${proc}]`);
    if (at < 0) return "";
    const next = source.indexOf("\n[", at + 1);
    return source.slice(at, next < 0 ? undefined : next);
  };
  const items = (text: string) => [...new Set([...text.matchAll(/inv_add\(trail_rewardinv, (\w+)/g)].map((m) => m[1]))];
  const rareItems = items(section(`trail_clue_${tier}_rare`) + section(`trail_clue_${tier}_ultrarare`)).filter((o) => !o.startsWith("cert_") && o !== "coins");
  return {
    rolls: [Number(rolls[1]), Number(rolls[1]) + Number(rolls[2]) - 1],
    rare: Number(rare[1]),
    rareItems: rareItems.map((o) => ({ id: objId(o, `${tier} rewards`), name: objName(o) })),
  };
}

/**
 * How many clues a trail is. Each casket opened counts one solved
 * (`trail_clue_progress`), and `trail_<tier>_complete` ends the trail once
 * that reaches `maxsteps`, or on a coin flip from two short of it: so from
 * `maxsteps - 2` to `maxsteps` clues.
 */
function length(tier: Tier): [number, number] {
  const max = Number(constants.get(`trail_${tier}_maxsteps`));
  return [max - 2, max];
}

/* --- the guide ------------------------------------------------------------ */

type GuideClue = { answer?: string; npc?: string; at?: Spot; tip?: string; quest?: string };
const quests = new Map((JSON.parse(readFileSync("lib/quests/quests.json", "utf8")) as { quests: { id: string; name: string }[] }).quests.map((q) => [q.id, q.name]));
type GuideItem = { obj: string; count?: number; note?: string };
type Loadout = { summary: string; groups: { title: string; note?: string; items: GuideItem[] }[]; tips?: string[] };
type Guide = { clues: Record<string, GuideClue>; loadouts: Record<Tier, Loadout>; sextant: { steps: { npc: string; text: string }[] } };
const guide = JSON.parse(readFileSync("content/clues/guide.json", "utf8")) as Guide;

function text(where: string, value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    problems.push(`${where} is not text`);
    return "";
  }
  if (/<[a-z/]|\*\*|`/.test(value)) problems.push(`${where} has markup`);
  return value.trim();
}

/** The first of some spots, when they all stand together; else null. */
function together(found: Spot[]): Spot | null {
  if (found.length === 0) return null;
  const [x0, z0] = found[0];
  return found.every(([x, z]) => Math.abs(x - x0) <= 24 && Math.abs(z - z0) <= 24) ? found[0] : null;
}

function npcSpot(clue: string, npc: string, at?: Spot): Spot | null {
  if (at) return at;
  const found = spots.get(`npc:${npc}`) ?? [];
  if (found.length === 0) {
    warnings.push(`${clue}: the map places no ${npc}; give "at"`);
    return null;
  }
  const [x0, z0] = found[0];
  if (found.every(([x, z]) => Math.abs(x - x0) <= 24 && Math.abs(z - z0) <= 24)) return found[0];
  warnings.push(`${clue}: ${found.length} of ${npc} stand apart; give "at"`);
  return found[0];
}

/** The scroll's own words, one line each as the scroll shows them; colour tags dropped. */
const scrollLines = (desc: string) => desc.replace(/@\w{3}@/g, "").split("|").map((l) => l.trim());

/* --- the clues ------------------------------------------------------------ */

type Built = {
  id: string;
  tier: Tier;
  kind: "map" | "search" | "dig" | "talk" | "coords" | "locked" | "anagram" | "riddle";
  how: "dig" | "search" | "talk";
  lines: string[];
  map?: string;
  answer?: string;
  tip?: string;
  at: Spot | null;
  who?: string;
  thing?: string;
  sextant?: true;
  guardian?: { name: string; level: number; npc: string };
  key?: { who: string; calc?: string; at?: Spot };
  quest?: { id: string; name: string };
  challenge?: { question: string; answer: number };
  puzzle?: true;
  wilderness?: number;
  teleports: { id: string; d: number }[];
  src: string;
};

const calcByName = new Map<string, string>();
for (const n of calcNpcs) if (!calcByName.has(`${n.name}-${n.level}`)) calcByName.set(`${n.name}-${n.level}`, n.id);

const seen = new Set<string>();
const clues: Built[] = [];
for (const tier of TIERS) {
  for (const value of enums.get(`trail_${tier}_enum`)!.keys.get("val")!) {
    const obj = value.split(",")[1];
    seen.add(obj);
    const id = obj.replace(/^trail_clue_/, "").replace("_", "-");
    const block = objs.get(obj);
    if (!block) {
      problems.push(`${obj}: no such obj`);
      continue;
    }
    const p = paramsOf(block);
    const g = guide.clues[id] ?? {};
    const lines = p.has("trail_desc") ? scrollLines(p.get("trail_desc")!) : [];
    const map = mapOf.get(obj);
    const sextant = p.has("trail_sextant");
    const kind: Built["kind"] = map ? "map" : sextant ? "coords" : /_anagram/.test(obj) && lines.some((l) => /anagram/i.test(l)) ? "anagram" : lockedAt.has(obj) ? "locked" : /_riddle/.test(obj) ? "riddle" : p.has("trail_coord") ? (p.has("trail_loc") ? "search" : "dig") : "talk";
    let at: Spot | null = p.has("trail_coord") ? coord(p.get("trail_coord")!) : lockedAt.get(obj) ?? null;
    let how: Built["how"] = p.has("trail_casket") ? "dig" : at ? "search" : "talk";
    let who: string | undefined;
    if (g.at) {
      at = g.at;
      if (how === "talk" && !g.npc) how = "search";
    }
    if (g.npc) {
      if (!npcNames.has(g.npc)) problems.push(`${id}: no npc called ${g.npc}`);
      who = npcName(g.npc);
      at = npcSpot(id, g.npc, g.at);
      how = "talk";
    }
    if (!at) problems.push(`${id}: no place: give "npc" or "at"`);
    if ((kind === "map" || kind === "anagram" || kind === "riddle" || kind === "locked") && !g.answer) warnings.push(`${id}: a ${kind} with no answer`);
    const guardian = p.get("trail_guardian");
    const challenge = objs.get(`${obj}_challenge`);
    const cp = challenge ? paramsOf(challenge) : null;
    const key = keyOf.get(obj);
    const thing = how === "search" && at ? locNameAt(at) ?? undefined : undefined;
    const keyCalc = key?.npc ? calcByName.get(`${npcName(key.npc)}-${npcLevel(key.npc)}`) : undefined;
    const keyAt = key?.npc ? together(spots.get(`npc:${key.npc}`) ?? []) : null;
    if (g.quest && !quests.has(g.quest)) problems.push(`${id}: no quest ${g.quest}`);
    clues.push({
      id,
      tier,
      kind,
      how,
      lines,
      ...(map ? { map } : {}),
      ...(g.answer ? { answer: text(`${id} answer`, g.answer) } : {}),
      ...(g.tip ? { tip: text(`${id} tip`, g.tip) } : {}),
      at,
      ...(who ? { who } : {}),
      ...(thing ? { thing } : {}),
      ...(sextant ? { sextant: true as const } : {}),
      ...(guardian ? { guardian: { name: npcName(guardian), level: npcLevel(guardian), npc: guardian } } : {}),
      ...(key ? { key: { who: key.who, ...(keyCalc ? { calc: keyCalc } : {}), ...(keyAt ? { at: keyAt } : {}) } } : {}),
      ...(g.quest && quests.has(g.quest) ? { quest: { id: g.quest, name: quests.get(g.quest)! } } : {}),
      ...(cp ? { challenge: { question: scrollLines(cp.get("trail_desc")!).join(" "), answer: Number(cp.get("trail_challenge_answer")) } } : {}),
      ...(objs.has(`${obj}_puzzlebox`) ? { puzzle: true as const } : {}),
      ...(at && wilderness(at) ? { wilderness: wilderness(at) } : {}),
      teleports: at ? nearest(at) : [],
      src: path.relative(CONTENT, block.file),
    });
  }
}
for (const id of Object.keys(guide.clues)) if (!clues.some((c) => c.id === id)) problems.push(`guide clue ${id}: no such clue in any tier`);

/* --- each tier ------------------------------------------------------------ */

const tiers = TIERS.map((tier) => {
  const mine = clues.filter((c) => c.tier === tier);
  const l = guide.loadouts[tier];
  if (!l) problems.push(`no load-out for ${tier}`);
  // Who drops this tier, and how often: the drop tables' own rows.
  const droppers = drops.monsters
    .flatMap((m) => {
      const chance = m.kinds.flatMap((k) => k.rows).find((r) => r[0] === `clue:${tier}`);
      if (!chance) return [];
      const n = calcNpcs.find((c) => c.id === m.id);
      return n ? [{ id: m.id, name: n.name, level: n.level, n: Number(chance[3]), d: Number(chance[4]) }] : [];
    })
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  // Which teleports are nearest the most clues of this tier.
  const counts = new Map<string, number>();
  for (const c of mine) {
    const best = c.teleports.find((t) => !teleports.find((x) => x.id === t.id)?.needs);
    if (best) counts.set(best.id, (counts.get(best.id) ?? 0) + 1);
  }
  return {
    tier,
    count: mine.length,
    length: length(tier),
    ...rewards(tier),
    droppers,
    bestTeleports: [...counts].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, n })),
    summary: text(`${tier} summary`, l?.summary),
    groups: (l?.groups ?? []).map((group) => ({
      title: text(`${tier} group title`, group.title),
      ...(group.note ? { note: text(`${tier} group note`, group.note) } : {}),
      items: group.items.map((item) => ({ id: objId(item.obj, `${tier} load-out`), name: objName(item.obj), count: item.count ?? 1, ...(item.note ? { note: text(`${tier} ${item.obj} note`, item.note) } : {}) })),
    })),
    tips: (l?.tips ?? []).map((t, i) => text(`${tier} tip ${i + 1}`, t)),
  };
});

const sextant = guide.sextant.steps.map((s, i) => {
  if (!npcNames.has(s.npc)) problems.push(`sextant step ${i + 1}: no npc ${s.npc}`);
  return { who: npcName(s.npc), text: text(`sextant step ${i + 1}`, s.text), at: npcSpot(`sextant step ${i + 1}`, s.npc) };
});

/* --- out ------------------------------------------------------------------ */

if (REPORT) {
  for (const c of clues) {
    console.log(`${c.id.padEnd(18)} ${c.kind.padEnd(8)} ${c.how.padEnd(6)} ${c.at?.join(",") ?? "-"}  ${c.thing ?? ""}  ${c.who ?? ""} | ${c.at ? near(c.at, 3) : ""} | ${c.lines.join(" ")}${c.answer ? ` => ${c.answer}` : ""}`);
  }
}

for (const w of warnings) console.warn(`warning: ${w}`);
if (problems.length) {
  for (const p of problems) console.error(`error: ${p}`);
  throw new Error(`${problems.length} problems in the clue guide`);
}
if (REPORT) process.exit(0);

const contentSha = execFileSync("git", ["-C", CONTENT, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
for (const c of clues) if (c.map && !existsSync(`public/img/clues/maps/${c.map}.png`)) problems.push(`${c.id}: no picture of ${c.map}; run npm run clues:maps`);
if (problems.length) throw new Error(problems.join("\n"));

mkdirSync("lib/clues", { recursive: true });
const lines = (list: unknown[]) => list.map((x) => JSON.stringify(x)).join(",\n");
writeFileSync(
  "lib/clues/clues.json",
  `{\n"content": ${JSON.stringify(contentSha)},\n"teleports": [\n${lines(teleports)}\n],\n"sextant": ${JSON.stringify(sextant)},\n"tiers": [\n${lines(tiers)}\n],\n"clues": [\n${lines(clues)}\n]\n}\n`,
);
console.log(`wrote lib/clues/clues.json: ${clues.length} clues (${TIERS.map((t) => `${clues.filter((c) => c.tier === t).length} ${t}`).join(", ")}), ${teleports.length} teleports; warnings ${warnings.length}`);
