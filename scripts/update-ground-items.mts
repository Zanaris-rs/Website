/**
 * `npm run grounditems:update` — rebuild `lib/ground-items/spawns.json`, the
 * table behind `/grounditems`: every item that lies on the ground in the world
 * from the moment the server starts, where it lies, how fast it comes back and
 * what it is worth.
 *
 *   CONTENT_DIR=../Content ENGINE_DIR=../Engine-TS npm run grounditems:update
 *
 * Both default to the sibling checkouts (`../Content`, `../Engine-TS`), which
 * resolve inside a workspace too. Re-run after a content bump and commit the
 * result. The output has no timestamp in it, so an unchanged content tree
 * leaves `git status` clean.
 *
 * --- what a spawn is ----------------------------------------------------
 *
 * One line in the `==== OBJ ====` section of a map file,
 * `content/maps/m<X>_<Z>.jm2`: `level localX localZ: objId count`. The world
 * position is mapsquare * 64 + local. The engine reads these in
 * `GameMap.loadObjs` and places each one with `spawnObj`; the obj id is the
 * line in `content/pack/obj.pack`, and the name and numbers come from the
 * `[debugname]` block in a `*.obj` config, resolved with the packer's rules
 * (see `scripts/update-item-names.sh`). Configs under `scripts/_unpack/` are
 * read too: the packer compiles them (it only exempts `_unpack` from the
 * "configs live in configs/" rule), and `coins` is defined nowhere else.
 *
 * --- what is read from the engine, and why it is checked ----------------
 *
 * The respawn time is a rule in code, not a number in content, so the page can
 * only state it if the code still says it. This script reads the engine's
 * source and stops if any of these has moved:
 *
 *   ObjType.respawnrate      the default, 100 ticks, for an obj that sets none
 *   World.TICKRATE           600 ms a tick
 *   World.scaleByPlayerCount ((4000 - min(players, 2000)) * rate / 4000) | 0,
 *                            which `removeObj` applies when a spawn is taken
 *   GameMap.spawnObj         on a free world, skip a spawn outside a
 *                            free2play.csv zone and any members obj
 *
 * The alchemy prices come from content (`skill_magic/scripts/spells/
 * alchemy.rs2`): the two `scale(n, 10, oc_cost($item))` calls, and the
 * `is_alchable` switch for what cannot be alched at all.
 *
 * --- where a spawn is ---------------------------------------------------
 *
 * The content has no named regions, so a spawn takes the nearest town or place
 * label from the world map (`maps/labels.txt`, sizes 0 and 1) within
 * `NEAR_MAX` tiles, and says how far it is. Underground (z >= 6400) is matched
 * at z - 6400 and marked as such: that names the place above the dungeon, which
 * is not always where you go in. Squares the 2004 map never labelled (quest
 * areas, cutscenes, Ape Atoll) are named in `SQUARE_NAMES` below, each with the
 * content that names it. Nothing here is a name made up for the page.
 */

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const CONTENT_DIR = process.env.CONTENT_DIR ?? "../Content";
const ENGINE_DIR = process.env.ENGINE_DIR ?? "../Engine-TS";
const OUT = process.env.OUT ?? "lib/ground-items/spawns.json";

/** Beyond this many tiles from any label, a spawn is not given a place name. */
const NEAR_MAX = 120;

/** The surface's underground copy sits this many tiles north. */
const UNDERGROUND_Z = 6400;

/**
 * Squares `labels.txt` misses: `mx_mz`, or `level_mx_mz` where one square holds
 * two places. Each name is one the content itself uses or plainly implies, and
 * the reason says where.
 */
const SQUARE_NAMES: Record<string, { name: string; why: string }> = {
  "43_70": { name: "Haunted Mine", why: "Haunted Mine quest: hauntedmine_endcart_coord and the lever points are in this square" },
  "43_71": { name: "Haunted Mine", why: "Haunted Mine quest: its locs and skeletal miners are in this square" },
  "42_42": { name: "Ape Atoll", why: "Monkey Madness treats 0_42_42..2_43_43 as the atoll" },
  "43_43": { name: "Ape Atoll", why: "Monkey Madness treats 0_42_42..2_43_43 as the atoll" },
  "42_142": { name: "Ape Atoll dungeon", why: "ape_atoll_dungeon.rs2 zone; \"Somewhere far below the Ape Atoll...\"" },
  "43_143": { name: "Ape Atoll temple dungeon", why: "The Ape Atoll temple's trapdoor and rope lead here (mm_temple.rs2)" },
  "40_71": { name: "Monkey Madness cutscene", why: "Monkey Madness chapter 2 cutscene zone" },
  "39_71": { name: "Tai Bwo Wannai Trio cutscene", why: "Tai Bwo Wannai Trio cutscene spawn constants" },
  "41_73": { name: "Realm of the Fisher King (healed)", why: "Holy Grail: the whistle brings you here after grail_given_whistle; King Percival" },
  "43_73": { name: "Realm of the Fisher King (unhealed)", why: "Holy Grail: the whistle brings you here before grail_given_whistle; the Fisher King" },
  "43_60": { name: "Trollweiss Mountain", why: "Troll Romance: \"Crevasse out to Trollweiss Mountain\" leads here" },
  "37_73": { name: "Legends Quest lower dungeon", why: "Legends Quest sets legends_enter_lower_dungeon on the way in" },
  "44_50": { name: "Crandor", why: "maps/labels.txt names Crandor at 2839,3271 as a size-2 label, which this reads past; Dragon Slayer's ship lands here" },
  "41_46": { name: "Feldip Hills (Rantz)", why: "Big Chompy Bird Hunting: Rantz's area; the nearest region label is Feldip Hills" },
  "0_54_148": { name: "Kalphite Queen's chamber", why: "kalphite_chamber_entrance_coord; the Kalphite Queen" },
  "2_54_148": { name: "Kalphite burrow", why: "kalphite_burrow_entrance_coord, which exits to the desert" },
};

const content = (...parts: string[]) => path.join(CONTENT_DIR, ...parts);
const engine = (...parts: string[]) => path.join(ENGINE_DIR, ...parts);
const read = (file: string) => readFileSync(file, "utf8");

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

function must(match: RegExpMatchArray | null, what: string): RegExpMatchArray {
  if (!match) fail(`${what} has moved; read the engine and update this script`);
  return match;
}

/* --- the engine's rules ------------------------------------------------ */

const objType = read(engine("src/cache/config/ObjType.ts"));
const world = read(engine("src/engine/World.ts"));
const gameMap = read(engine("src/engine/GameMap.ts"));

const defaultRespawn = Number(must(objType.match(/^\s*respawnrate = (\d+);/m), "ObjType.respawnrate")[1]);
const tickMs = Number(must(world.match(/TICKRATE: number = (\d+);/), "World.TICKRATE")[1]);
must(
  world.match(/Math\.min\(this\.getTotalPlayers\(\), 2000\);\s*return \(\(\(4000 - playerCount\) \* rate\) \/ 4000\) \| 0;/),
  "World.scaleByPlayerCount",
);
must(world.match(/removeObj\(obj: Obj, duration: number\)[\s\S]{0,300}scaleByPlayerCount\(duration\)/), "World.removeObj");
must(gameMap.match(/!this\.members && !this\.isFreeToPlay\(absoluteX, absoluteZ\)/), "GameMap.spawnObj's free-world check");
must(gameMap.match(/\(objType\.members && this\.members\) \|\| !objType\.members/), "GameMap.spawnObj's members check");

/* --- alchemy, from content ---------------------------------------------- */

const alchemy = read(content("scripts/skill_magic/scripts/spells/alchemy.rs2"));
const scales = [...alchemy.matchAll(/scale\((\d+), (\d+), oc_cost\(\$item\)\)/g)];
if (scales.length !== 2) fail("alchemy.rs2 no longer has exactly two scale(n, d, oc_cost) calls");
const [highNum, highDen] = [Number(scales[0][1]), Number(scales[0][2])];
const [lowNum, lowDen] = [Number(scales[1][1]), Number(scales[1][2])];
if (alchemy.indexOf("magic_spell_high_alch](") > alchemy.indexOf("magic_spell_low_alch](")) {
  fail("alchemy.rs2 no longer defines high alchemy before low alchemy");
}
const alchableProc = must(alchemy.match(/\[proc,is_alchable\][\s\S]*?\nreturn\(true\);/), "alchemy.rs2 [proc,is_alchable]")[0];
// Every case that refuses outright. The rune cases only check that a cast
// would leave enough runes, so a case whose body opens with `if` is not one.
const noAlchObjs = new Set(
  [...alchableProc.matchAll(/^\s*case (\w+) :\s*\n\s*(?!if\b)\S/gm)].map((m) => m[1]).filter((name) => name !== "default"),
);
const noAlchCategories = new Set([...alchableProc.matchAll(/oc_category\(\$item\) = (\w+)/g)].map((m) => m[1]));
const noAlchParam = must(alchableProc.match(/oc_param\(\$item, (\w+)\) = \^true/), "is_alchable's param check")[1];

/* --- objs ---------------------------------------------------------------- */

const debugnames = new Map<number, string>();
for (const line of read(content("pack/obj.pack")).split("\n")) {
  const match = /^(\d+)=(\S+)$/.exec(line.trim());
  if (match) debugnames.set(Number(match[1]), match[2]);
}

type Config = Map<string, string> & { params?: Map<string, string> };
const configs = new Map<string, Config>();

function objFiles(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) objFiles(full, found);
    else if (entry.name.endsWith(".obj")) found.push(full);
  }
  return found;
}

for (const file of objFiles(content("scripts"))) {
  let current: Config | null = null;
  for (const raw of read(file).split("\n")) {
    const line = raw.trim();
    const header = /^\[(\S+)\]$/.exec(line);
    if (header) {
      if (configs.has(header[1])) fail(`obj ${header[1]} is defined twice`);
      current = new Map() as Config;
      current.params = new Map();
      configs.set(header[1], current);
      continue;
    }
    if (!current || line.startsWith("//")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq);
    const value = line.slice(eq + 1);
    if (key === "param") {
      const comma = value.indexOf(",");
      current.params!.set(value.slice(0, comma), value.slice(comma + 1));
    } else if (!current.has(key)) {
      current.set(key, value);
    }
  }
}

const yes = (value: string | undefined) => value === "yes" || value === "true";

/** Grams to kilograms, rounded to whole grams the way the packer stores them. */
function weightKg(value: string | undefined): number {
  if (!value) return 0;
  const unit = /^([\d.]+)(kg|oz|lb|g)$/.exec(value);
  if (!unit) return 0;
  const factor = { kg: 1000, oz: 28.3495, lb: 453.592, g: 1 }[unit[2] as "kg" | "oz" | "lb" | "g"];
  return Math.trunc(Number(unit[1]) * factor) / 1000;
}

type Item = {
  name: string;
  members: boolean;
  stackable: boolean;
  tradeable: boolean;
  note: boolean;
  cost: number;
  high: number | null;
  low: number | null;
  weight: number;
  respawn: number;
  respawnSet: boolean;
  slot: string;
};

function describe(debugname: string): Item | null {
  const noted = debugname.startsWith("cert_");
  const config = configs.get(debugname) ?? (noted ? (new Map() as Config) : undefined);
  if (!config) return null;
  const base = noted ? describe(debugname.slice("cert_".length)) : null;
  const ownName = config.get("name") ?? (config.has("model") ? debugname.charAt(0).toUpperCase() + debugname.slice(1).replace(/_/g, " ") : debugname);
  const cost = base ? base.cost : Number(config.get("cost") ?? 1);
  const category = config.get("category") ?? "";
  const alchable = !(noAlchObjs.has(debugname) || noAlchCategories.has(category) || config.params?.get(noAlchParam) === "1" || config.params?.get(noAlchParam) === "yes");
  return {
    name: base ? base.name : ownName,
    members: base ? base.members : yes(config.get("members")),
    stackable: noted || yes(config.get("stackable")),
    tradeable: base ? base.tradeable : config.get("tradeable") !== "no" && config.get("tradeable") !== "false" && !config.has("dummyitem"),
    note: noted,
    cost,
    high: alchable ? Math.max(Math.trunc((highNum * cost) / highDen), 1) : null,
    low: alchable ? Math.max(Math.trunc((lowNum * cost) / lowDen), 1) : null,
    weight: weightKg(config.get("weight")),
    respawn: Number(config.get("respawnrate") ?? defaultRespawn),
    respawnSet: config.has("respawnrate"),
    slot: config.get("wearpos") ?? "",
  };
}

/* --- free-world zones, the wilderness, the labels ------------------------ */

const freeZones = new Set<string>();
for (const line of read(content("maps/free2play.csv")).split("\n")) {
  const parts = line.trim().split("_").map(Number);
  if (parts.length !== 5 || parts.some(Number.isNaN)) continue;
  const [, mx, mz, lx, lz] = parts;
  // GameMap.isFreeToPlay ignores the level and looks at zone (x >> 3, z >> 3).
  freeZones.add(`${((mx << 6) + lx) >> 3}_${((mz << 6) + lz) >> 3}`);
}

const coord = (text: string) => {
  const [level, mx, mz, lx, lz] = text.split("_").map(Number);
  return { level, x: (mx << 6) + lx, z: (mz << 6) + lz };
};
const wildZones = [...read(content("scripts/areas/area_wilderness/configs/wilderness_zones.dbrow")).matchAll(/^data=coord_pair,(\S+),(\S+)$/gm)].map((m) => [coord(m[1]), coord(m[2])]);
if (wildZones.length === 0) fail("wilderness_zones.dbrow has no coord pairs");

/** `[proc,wilderness_level]`: a new level every 8 tiles north of the zone's start. */
function wildernessLevel(level: number, x: number, z: number): number {
  for (const [a, b] of wildZones) {
    if (level >= a.level && level <= b.level && x >= a.x && x <= b.x && z >= a.z && z <= b.z) {
      return Math.trunc((z - a.z) / 8) + 1;
    }
  }
  return 0;
}

const places = read(content("maps/labels.txt"))
  .split("\n")
  .map((line) => /^=(.+),(\d+),(\d+),(\d)$/.exec(line.trim()))
  .filter((m): m is RegExpExecArray => m !== null && Number(m[4]) < 2 && !m[1].startsWith("("))
  .map((m) => ({ name: m[1].replace(/\//g, " "), x: Number(m[2]), z: Number(m[3]) }));

/* --- the spawns ----------------------------------------------------------- */

type Spawn = { id: number; count: number; x: number; z: number; level: number; area: string; dist: number | null; wild: number; freeZone: boolean };

const items = new Map<number, Item>();
const spawns: Spawn[] = [];
const named = new Map<string, string>();
const unresolved: string[] = [];

for (const file of readdirSync(content("maps")).sort()) {
  const square = /^m(\d+)_(\d+)\.jm2$/.exec(file);
  if (!square) continue;
  const [mx, mz] = [Number(square[1]), Number(square[2])];
  let section = "";
  read(content("maps", file))
    .split("\n")
    .forEach((raw, index) => {
      const line = raw.trim();
      if (line.startsWith("====")) {
        section = line.replace(/=/g, "").trim();
        return;
      }
      if (section !== "OBJ" || !line) return;
      const parts = /^(\d+) (\d+) (\d+): (\d+) (\d+)$/.exec(line);
      if (!parts) {
        unresolved.push(`maps/${file}:${index + 1} unparsed`);
        return;
      }
      const [level, lx, lz, id, count] = parts.slice(1).map(Number);
      const debugname = debugnames.get(id);
      const item = items.get(id) ?? (debugname ? describe(debugname) : null);
      if (!item) {
        unresolved.push(`maps/${file}:${index + 1} obj ${id} has no config`);
        return;
      }
      items.set(id, item);

      const x = (mx << 6) + lx;
      const z = (mz << 6) + lz;
      const own = SQUARE_NAMES[`${level}_${mx}_${mz}`] ?? SQUARE_NAMES[`${mx}_${mz}`];
      let area: string;
      let dist: number | null = null;
      if (own) {
        area = own.name;
        named.set(own.name, own.why);
      } else {
        const under = z >= UNDERGROUND_Z;
        const surfaceZ = under ? z - UNDERGROUND_Z : z;
        let best = places[0];
        let bestD = Infinity;
        for (const place of places) {
          const d = Math.hypot(place.x - x, place.z - surfaceZ);
          if (d < bestD) [best, bestD] = [place, d];
        }
        if (bestD > NEAR_MAX) {
          unresolved.push(`maps/${file}:${index + 1} no place within ${NEAR_MAX} tiles; add it to SQUARE_NAMES`);
          return;
        }
        area = best.name + (under ? " (underground)" : "");
        dist = Math.round(bestD);
      }
      spawns.push({ id, count, x, z, level, area, dist, wild: wildernessLevel(level, x, z), freeZone: freeZones.has(`${x >> 3}_${z >> 3}`) });
    });
}

if (unresolved.length > 0) fail(`unresolved spawns:\n  ${unresolved.join("\n  ")}`);

spawns.sort((a, b) => a.x - b.x || a.z - b.z || a.level - b.level || a.id - b.id);

/*
 * Two different objs on the ground can share a name ("Bones" are also the
 * monkey's). A list with two identical names in it is unreadable, so a shared
 * name takes whatever its debugname adds, as `scripts/update-item-names.sh`
 * does for the whole catalogue: the obj the name was written for stays plain.
 */
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const sharing = new Map<string, number[]>();
for (const [id, item] of items) sharing.set(item.name, [...(sharing.get(item.name) ?? []), id]);
for (const [name, ids] of sharing) {
  if (ids.length < 2) continue;
  const extra = new Map(
    ids.map((id) => {
      const debugname = debugnames.get(id)!.replace(/^cert_/, "");
      return [id, debugname.split("_").filter((token) => token && !slug(name).includes(slug(token))).join(" ")];
    }),
  );
  const distinct = new Set(extra.values()).size === ids.length;
  for (const id of ids) {
    const qualifier = distinct ? extra.get(id)! : debugnames.get(id)!.replace(/_/g, " ");
    if (qualifier) items.get(id)!.name = `${name} (${qualifier})`;
  }
}

/* --- write ---------------------------------------------------------------- */

function revision(dir: string): string {
  try {
    return execFileSync("git", ["-C", dir, "rev-parse", "--short=12", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

const rules = {
  tickMs,
  defaultRespawn,
  busyPlayers: 2000,
  high: [highNum, highDen],
  low: [lowNum, lowDen],
  noAlchemy: { objs: [...noAlchObjs].sort(), categories: [...noAlchCategories].sort(), param: noAlchParam },
};

const sortedItems = [...items].sort((a, b) => a[0] - b[0]);
const lines = [
  "{",
  `  "source": ${JSON.stringify({ content: revision(CONTENT_DIR), engine: revision(ENGINE_DIR) })},`,
  `  "rules": ${JSON.stringify(rules)},`,
  `  "named": ${JSON.stringify(Object.fromEntries([...named].sort()))},`,
  '  "items": {',
  sortedItems.map(([id, item], i) => `    ${JSON.stringify(String(id))}: ${JSON.stringify(item)}${i < sortedItems.length - 1 ? "," : ""}`).join("\n"),
  "  },",
  '  "spawns": [',
  spawns.map((spawn, i) => `    ${JSON.stringify(spawn)}${i < spawns.length - 1 ? "," : ""}`).join("\n"),
  "  ]",
  "}",
  "",
];
writeFileSync(OUT, lines.join("\n"));

const free = spawns.filter((s) => s.freeZone && !items.get(s.id)!.members).length;
console.log(`content     ${CONTENT_DIR} @ ${revision(CONTENT_DIR)}`);
console.log(`engine      ${ENGINE_DIR} @ ${revision(ENGINE_DIR)}`);
console.log(`rules       respawn default ${defaultRespawn} ticks, ${tickMs} ms a tick; high ${highNum}/${highDen}, low ${lowNum}/${lowDen}`);
console.log(`no alchemy  ${[...noAlchObjs].join(", ")}; categories ${[...noAlchCategories].join(", ")}; param ${noAlchParam}`);
console.log(`spawns      ${spawns.length} of ${items.size} items (${free} also on free worlds, ${spawns.filter((s) => s.wild > 0).length} in the Wilderness)`);
console.log(`named       ${spawns.filter((s) => s.dist === null).length} spawns in squares named from content`);
console.log(`wrote ${OUT}`);
