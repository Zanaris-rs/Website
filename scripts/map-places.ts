/**
 * Where things are, for the world map: rocks by their ore, trees by their
 * kind, fishing by what is caught, stalls, chests and locked doors, and the
 * furnaces, ranges, wheels and altars the client's own map leaves unmarked.
 *
 *   lib/map/places.json   kinds of place, each with every spot it is found at
 *
 * Read from the content's map files and the tables its skills use. Things of a
 * kind that stand together are one spot, with how many there are.
 *
 *   npm run places:update      CONTENT_DIR defaults to ../Content
 */

import { writeFileSync } from "node:fs";
import path from "node:path";

import { first, placed, readBlocks, readPack, type Block } from "./worldnav/configs";

const CONTENT = path.resolve(process.env.CONTENT_DIR ?? "../Content");
const SCRIPTS = path.join(CONTENT, "scripts");

const locs = readBlocks(SCRIPTS, ".loc");
const npcs = readBlocks(SCRIPTS, ".npc");
const rows = [...readBlocks(SCRIPTS, ".dbrow").values()];
const objIds = new Map(readPack(CONTENT, "obj").map((name, id) => [name, id]));

const all = (row: Block, column: string) => (row.keys.get("data") ?? []).filter((d) => d.startsWith(`${column},`)).map((d) => d.slice(column.length + 1));
const table = (name: string) => rows.filter((row) => first(row, "table") === name);
const item = (obj: string) => {
  const id = objIds.get(obj);
  if (id === undefined) throw new Error(`no such item: ${obj}`);
  return id;
};
const ofCategory = (...categories: string[]) => [...locs.values()].filter((l) => categories.includes(first(l, "category") ?? "")).map((l) => l.name);

/** `symbol`: the client's map key already has a word and a picture for it. */
type Kind = { name: string; group: "symbol" | "Rocks" | "Trees" | "Fishing" | "Thieving" | "Skills"; item: number | null; from: ReadonlySet<string> };
const kinds: Kind[] = [];
const kind = (group: Kind["group"], name: string, obj: string | null, from: readonly string[]) => kinds.push({ group, name, item: obj === null ? null : item(obj), from: new Set(from) });

kind("symbol", "Anvil", null, ofCategory("anvil"));
kind("symbol", "Furnace", null, ofCategory("smithing_furnace"));
kind("symbol", "Cooking Range", null, ofCategory("cooking_oven"));
kind("symbol", "Spinning Wheel", null, ofCategory("spinning_wheel"));
kind("symbol", "Potters Wheel", null, ofCategory("potters_wheel"));
kind("symbol", "Altar", null, ofCategory("prayer_altar"));
kind("symbol", "Water Source", null, ofCategory("watersource", "well"));
kind("symbol", "Bank", null, ["bankbooth"]);

const ORES: readonly (readonly [string, string])[] = [
  ["clay", "Clay"],
  ["copper_ore", "Copper"],
  ["tin_ore", "Tin"],
  ["blurite_ore", "Blurite"],
  ["iron_ore", "Iron"],
  ["silver_ore", "Silver"],
  ["coal", "Coal"],
  ["gold_ore", "Gold"],
  ["mithril_ore", "Mithril"],
  ["adamantite_ore", "Adamantite"],
  ["runite_ore", "Runite"],
];
for (const [ore, name] of ORES) kind("Rocks", name, ore, table("mining_table").filter((row) => all(row, "rock_output").includes(ore)).flatMap((row) => all(row, "rock")));
kind("Rocks", "Gems", "uncut_opal", ["gemrock"]);
// The mining sites themselves, where the client has no symbol.
kind("symbol", "Mining Site", null, [...kinds].filter((k) => k.group === "Rocks").flatMap((k) => [...k.from]));

for (const [log, name] of [["willow_logs", "Willow"], ["maple_logs", "Maple"], ["yew_logs", "Yew"], ["magic_logs", "Magic"]] as const) {
  kind("Trees", name, log, table("woodcutting_trees").filter((row) => all(row, "product").includes(log)).flatMap((row) => all(row, "tree")));
}

const spots = (category: string) => [...npcs.values()].filter((n) => first(n, "category") === category).map((n) => n.name);
kind("Fishing", "Shrimps, sardine, herring", "raw_shrimp", spots("saltfish"));
kind("Fishing", "Trout, salmon, pike", "raw_trout", spots("freshfish"));
kind("Fishing", "Lobster, tuna, swordfish", "raw_lobster", spots("rarefish"));
kind("Fishing", "Mackerel, cod, bass, shark", "raw_shark", spots("memberfish"));
kind("Fishing", "Slimy eel", "mort_slimey_eel", spots("slimeyfish"));
kind("Fishing", "Lava eel", "raw_lava_eel", [...npcs.keys()].filter((n) => n.endsWith("_lavafish")));

kind("Thieving", "Stalls", "cake", [...table("stealing").flatMap((row) => all(row, "loc")), ...[...locs.keys()].filter((l) => l.startsWith("mm_stall_"))]);
kind("Thieving", "Trapped chests", "coins", table("trapped_chest").flatMap((row) => all(row, "loc")));
kind("Thieving", "Locked doors", "lockpick", table("locked_door").flatMap((row) => all(row, "loc")));

kind("Skills", "Pottery oven", "bowl_empty", ofCategory("pottery_oven"));
kind("Skills", "Sand pit", "bucket_sand", ofCategory("sand_pit"));
kind("Skills", "Runecrafting ruins", "air_talisman", ofCategory("rc_ruins"));

/* --- the map files -------------------------------------------------------- */

type Spot = { x: number; z: number; level: number };
const found = new Map<Kind, Spot[]>(kinds.map((k) => [k, []]));

for (const { kind, name, ...spot } of placed(CONTENT)) {
  for (const [k, list] of found) if ((kind === "npc") === (k.group === "Fishing") && k.from.has(name)) list.push(spot);
}

/** Standing together: each within a few steps of another, on one floor. */
const NEAR: Partial<Record<Kind["group"], number>> = { Rocks: 8, Trees: 8, Fishing: 10, symbol: 10 };
function together(spots: readonly Spot[], near: number): Spot[][] {
  const groups: Spot[][] = [];
  for (const spot of spots) {
    const touching = groups.filter((g) => g.some((o) => o.level === spot.level && Math.max(Math.abs(o.x - spot.x), Math.abs(o.z - spot.z)) <= near));
    const joined = [spot, ...touching.flat()];
    for (const g of touching) groups.splice(groups.indexOf(g), 1);
    groups.push(joined);
  }
  return groups;
}

const out = kinds.map((k) => {
  const at = together(found.get(k)!, NEAR[k.group] ?? 3).map((g) => {
    const [cx, cz] = [g.reduce((n, p) => n + p.x, 0) / g.length, g.reduce((n, p) => n + p.z, 0) / g.length];
    // The one nearest the middle, so the mark is on a real one.
    const mid = g.reduce((a, b) => (Math.hypot(b.x - cx, b.z - cz) < Math.hypot(a.x - cx, a.z - cz) ? b : a));
    return [mid.x, mid.z, mid.level, g.length];
  });
  if (at.length === 0) throw new Error(`${k.name}: none on the map; has its config moved?`);
  at.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  return { name: k.name, group: k.group, item: k.item, at };
});
writeFileSync("lib/map/places.json", `[\n${out.map((k) => JSON.stringify(k)).join(",\n")}\n]\n`);
for (const k of out) console.log(`${k.group.padEnd(9)} ${k.name}: ${k.at.length} spots, ${k.at.reduce((n, p) => n + p[3], 0)} in all`);
