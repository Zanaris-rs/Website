/** See ../update-worldnav.sh for what this makes and why. Run under bun. */

import { gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { first, paramsOf, readBlocks, readConstants, readPack, walk } from "./configs";
import { Interpreter, levelOf, packCoord, parseCoord, parseScripts, xOf, zOf, type Active, type Coord, type Needs, type Outcome, type Script, type World } from "./runescript";

const CONTENT = path.resolve(process.env.CONTENT_DIR ?? "../Content");
const ENGINE = path.resolve(process.env.ENGINE_DIR ?? "../Engine-TS");
const OUT = process.env.OUT_DIR ?? "public/worldnav";
const REPORT = process.env.REPORT;
const scriptsDir = path.join(CONTENT, "scripts");

const { default: CollisionEngine } = await import(path.join(ENGINE, "src/engine/routefinder/CollisionEngine.ts"));
const { default: ReachStrategy } = await import(path.join(ENGINE, "src/engine/routefinder/ReachStrategy.ts"));
const { canTravel } = await import(path.join(ENGINE, "src/engine/routefinder/StepValidator.ts"));
const { CollisionFlag, locShapeLayer } = await import(path.join(ENGINE, "src/engine/routefinder/flags.ts"));

/* --- content -------------------------------------------------------------- */

const constants = readConstants(scriptsDir);
const locs = readBlocks(scriptsDir, ".loc");
const npcs = readBlocks(scriptsDir, ".npc");
const objs = readBlocks(scriptsDir, ".obj");
const params = readBlocks(scriptsDir, ".param");
const dbrows = readBlocks(scriptsDir, ".dbrow");
const locNames = readPack(CONTENT, "loc");
const npcNames = readPack(CONTENT, "npc");

const scripts = new Map<string, Script>();
const parseErrors: string[] = [];
let allScripts = "";
for (const file of walk(scriptsDir, ".rs2")) {
  const source = readFileSync(file, "utf8");
  allScripts += source;
  const parsed = parseScripts(source, path.relative(CONTENT, file));
  parseErrors.push(...parsed.errors);
  for (const script of parsed.scripts) scripts.set(`${script.trigger},${script.name}`, script);
}

/** Every quest's variable and finished value: the pairs `count_questpoints` tests. */
const questDone = new Map<string, number>();
const questAfter = new Map<string, number>();
const questPoints = readFileSync(path.join(scriptsDir, "general/scripts/quests.rs2"), "utf8").match(/\[proc,count_questpoints\][\s\S]*?\nreturn/)?.[0] ?? "";
for (const m of questPoints.matchAll(/%(\w+) (?:=|>=) \^(\w+)/g)) {
  const value = Number(constants.get(m[2]));
  if (!Number.isFinite(value)) continue;
  questDone.set(m[1], Math.max(questDone.get(m[1]) ?? 0, value));
  // A stage named for the same quest, a little past done.
  const stem = m[2].replace(/_?complete.*$/, "_");
  for (const [name, text] of constants) {
    const stage = Number(text);
    if (name.startsWith(stem) && stage > value && stage <= value + 10 && new RegExp(`%${m[1]} (?:=|!|<|>=|>|<=) \\^${name}\\b`).test(allScripts)) questAfter.set(m[1], Math.max(questAfter.get(m[1]) ?? 0, stage));
  }
}
/** Not quests, but done once and then done: what they are called, and the value that says so. */
const FEATS: Record<string, [name: string, done: number]> = {
  prayer_guild: ["Monastery order (31 Prayer)", 1],
  barcrawl: ["Alfred Grimhand's Barcrawl", Number(constants.get("barcrawl_complete"))],
};
for (const [name, [, done]] of Object.entries(FEATS)) questDone.set(name, done);
if (questDone.size < 50) throw new Error(`only ${questDone.size} quests read from count_questpoints; its shape has changed`);

/* --- collision ------------------------------------------------------------ */

type Placed = { id: number; name: string; x: number; z: number; level: number; shape: number; angle: number };
const flags = new CollisionEngine();
const placed: Placed[] = [];
const people: { name: string; x: number; z: number; level: number }[] = [];
const squares = new Set<string>();
/** Tiles with ground painted on them. Above the ground floor, a tile without any is thin air. */
const floors = new Set<Coord>();

const isActive = (name: string) => {
  const block = locs.get(name);
  const active = first(block, "active");
  if (active !== null) return active === "yes" || active === "true";
  return [1, 2, 3, 4, 5].some((i) => first(block, `op${i}`) !== null);
};
const sizeOf = (name: string) => ({ width: Number(first(locs.get(name), "width") ?? 1), length: Number(first(locs.get(name), "length") ?? 1) });

/** `GameMap.changeLocCollision`. */
function clip(target: typeof flags, p: Placed, add: boolean) {
  const block = locs.get(p.name);
  if (first(block, "blockwalk") === "no") return;
  const range = first(block, "blockrange") !== "no";
  const { width, length } = sizeOf(p.name);
  const layer = locShapeLayer(p.shape);
  if (layer === 0) target.changeWall(p.x, p.z, p.level, p.angle, p.shape, range, add);
  else if (layer === 2) {
    const turned = p.angle === 1 || p.angle === 3;
    target.changeLoc(p.x, p.z, p.level, turned ? length : width, turned ? width : length, range, add);
  } else if (layer === 3 && isActive(p.name)) target.changeFloor(p.x, p.z, p.level, add);
}

for (const file of readdirSync(path.join(CONTENT, "maps")).filter((f) => f.endsWith(".jm2")).sort()) {
  const [, mx, mz] = file.match(/^m(\d+)_(\d+)\.jm2$/)!.map(Number);
  squares.add(`${mx}_${mz}`);
  const land = new Uint8Array(4 * 4096);
  let section = "";
  const painted: [number, number, number][] = [];
  const lines = readFileSync(path.join(CONTENT, "maps", file), "utf8").split("\n");
  const later: [string, number, number, number, string][] = [];
  for (const line of lines) {
    if (line.startsWith("====")) {
      section = line.replaceAll("=", "").trim();
      continue;
    }
    const m = line.match(/^(\d) (\d+) (\d+): (.*)$/);
    if (!m) continue;
    const [level, x, z] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (section === "MAP") {
      const flag = m[4].match(/(?:^| )f(\d+)/);
      if (flag) land[level * 4096 + x * 64 + z] = Number(flag[1]);
      if (level > 0 && /(?:^| )[ou]\d/.test(m[4])) painted.push([level, x, z]);
    } else later.push([section, level, x, z, m[4]]);
  }
  for (let level = 0; level < 4; level++) {
    for (let x = 0; x < 64; x += 8) for (let z = 0; z < 64; z += 8) flags.allocateIfAbsent(mx * 64 + x, mz * 64 + z, level);
    for (let x = 0; x < 64; x++) {
      for (let z = 0; z < 64; z++) {
        if (!(land[level * 4096 + x * 64 + z] & 1)) continue;
        const bridged = land[4096 + x * 64 + z] & 2 ? 1 : 0;
        if (level - bridged >= 0) flags.changeFloor(mx * 64 + x, mz * 64 + z, level - bridged, true);
      }
    }
  }
  for (const [level, x, z] of painted) {
    const actual = level - (land[4096 + x * 64 + z] & 2 ? 1 : 0);
    if (actual > 0) floors.add(packCoord(actual, mx * 64 + x, mz * 64 + z));
  }
  for (const [kind, rawLevel, x, z, data] of later) {
    if (kind === "LOC") {
      const [id, shape = 10, angle = 0] = data.split(" ").map(Number);
      const level = rawLevel - (land[4096 + x * 64 + z] & 2 ? 1 : 0);
      if (level < 0) continue;
      const p = { id, name: locNames[id], x: mx * 64 + x, z: mz * 64 + z, level, shape, angle };
      placed.push(p);
      clip(flags, p, true);
    } else if (kind === "NPC") people.push({ name: npcNames[Number(data)], x: mx * 64 + x, z: mz * 64 + z, level: rawLevel });
  }
}
const stands = (level: number, x: number, z: number) => (flags.get(x, z, level) & CollisionFlag.WALK_BLOCKED) === 0;

/* --- the scripts, run ----------------------------------------------------- */

const configs = { loc: locs, npc: npcs, obj: objs };
const memo = new Map<string, ReturnType<World["config"]>>();
const world: World = {
  scripts,
  constants,
  config(kind, name) {
    const key = `${kind}:${name}`;
    let known = memo.get(key);
    if (known === undefined) {
      const block = configs[kind].get(name);
      known = block ? { category: first(block, "category"), params: paramsOf(block), name: first(block, "name") } : null;
      memo.set(key, known);
    }
    return known;
  },
  paramDefault: (name) => first(params.get(name), "default"),
  dbrow(name) {
    const block = dbrows.get(name);
    if (!block) return null;
    const row = new Map<string, string[]>();
    for (const line of block.keys.get("data") ?? []) {
      const comma = line.indexOf(",");
      row.set(line.slice(0, comma), [...(row.get(line.slice(0, comma)) ?? []), line.slice(comma + 1)]);
    }
    return row;
  },
  dbfind(table, column, value) {
    const wanted = String(value);
    return [...dbrows.values()].filter((b) => first(b, "table") === table && (b.keys.get("data") ?? []).some((d) => d === `${column},${wanted}` || d.startsWith(`${column},${wanted},`))).map((b) => b.name);
  },
  blocked: (c) => !stands(levelOf(c), xOf(c), zOf(c)),
  questDone,
  questAfter,
};
const interpreter = new Interpreter(world);

type Link = { from: Coord; to: Coord; ticks: number; needs: Needs; verb: string; thing: string; kind: "loc" | "npc" };
const links: Link[] = [];
/** Locs opened by nothing more than a click. */
const openDoors: Placed[] = [];

type Handler = { op: number; script: Script; item?: string };
function handlers(kind: "loc" | "npc", name: string): Handler[] {
  const category = world.config(kind, name)?.category;
  const out: Handler[] = [];
  for (let op = 1; op <= 4; op++) {
    const script =
      scripts.get(`op${kind}${op},${name}`) ?? scripts.get(`ap${kind}${op},${name}`) ?? (category ? (scripts.get(`op${kind}${op},_${category}`) ?? scripts.get(`ap${kind}${op},_${category}`)) : undefined);
    if (script && interpreter.moves(script)) out.push({ op, script });
  }
  const using = scripts.get(`op${kind}u,${name}`) ?? (category ? scripts.get(`op${kind}u,_${category}`) : undefined);
  if (using && interpreter.moves(using)) for (const item of interpreter.usedItems(using)) out.push({ op: 0, script: using, item });
  return out;
}

const free = (n: Needs) => Object.keys(n.stats).length + Object.keys(n.items).length + Object.keys(n.quests).length === 0 && !n.unsure && n.wildMax === null;

/** `a` asks for nothing `b` doesn't. */
function easier(a: Needs, b: Needs): boolean {
  return (
    (!a.unsure || b.unsure) &&
    (!a.members || b.members) &&
    Object.entries(a.stats).every(([k, v]) => (b.stats[k] ?? 0) >= v) &&
    Object.entries(a.items).every(([k, v]) => (b.items[k] ?? 0) >= v) &&
    Object.entries(a.quests).every(([k, v]) => b.quests[k] === v)
  );
}

function outcomesOf(script: Script, from: Coord, active: Active): Outcome[] {
  const all = (["done", "after", "fresh"] as const).flatMap((stage) => interpreter.explore(script, from, active, stage));
  return all.filter((o, i) => !all.some((p, j) => j !== i && p.at === o.at && p.opened === o.opened && p.became === o.became && p.ticks <= o.ticks && easier(p.needs, o.needs) && (j < i || !easier(o.needs, p.needs) || p.ticks < o.ticks)));
}

const known = new Map<string, Handler[]>();
const handlersOf = (kind: "loc" | "npc", name: string) => {
  const key = `${kind}:${name}`;
  let list = known.get(key);
  if (!list) known.set(key, (list = handlers(kind, name)));
  return list;
};

const GATHERING = /^(Chop|Mine|Steal|Pick\b|Fish|Net|Bait|Lure|Harpoon|Cage|Attack|Pickpocket|Spin|Prospect|Bank|Trade)/i;
const most = (a: Record<string, number>, b: Record<string, number>) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, Math.max(a[k] ?? 0, b[k] ?? 0)]));
const both = (a: Needs, b: Needs): Needs => ({
  stats: most(a.stats, b.stats),
  items: most(a.items, b.items),
  quests: { ...a.quests, ...b.quests },
  members: a.members || b.members,
  wildMax: a.wildMax === null ? b.wildMax : b.wildMax === null ? a.wildMax : Math.min(a.wildMax, b.wildMax),
  unsure: a.unsure || b.unsure,
  why: a.why ?? b.why,
});

for (const p of placed) {
  const acts = handlersOf("loc", p.name);
  if (acts.length === 0) continue;
  const block = locs.get(p.name);
  const { width, length } = sizeOf(p.name);
  const span = Math.max(width, length);
  const from: Coord[] = [];
  for (let x = p.x - 1; x <= p.x + span; x++) {
    for (let z = p.z - 1; z <= p.z + span; z++) {
      if (!stands(p.level, x, z)) continue;
      if (ReachStrategy.reached(flags, p.level, x, z, p.x, p.z, width, length, 1, p.angle, p.shape, approach(first(block, "forceapproach")))) from.push(packCoord(p.level, x, z));
    }
  }
  let opens = false;
  // Walls open; so do things that say so. A picked crop or a mined rock doesn't.
  const wall = p.shape <= 3 || p.shape === 9;
  const operate = (name: string, spent: number, had: Needs | null, depth: number, stood: Coord[]) => {
    const thing = locs.get(name);
    for (const { op, script, item } of handlersOf("loc", name)) {
      const verb = item ? `Use ${(first(objs.get(item), "name") ?? item).toLowerCase()} on` : (first(thing, `op${op}`) ?? "Use");
      // Gathering and theft move a player only by way of random events and arrests.
      if ((GATHERING.test(verb) && !(verb === "Mine" && script.name === name)) || /^Close/i.test(verb)) continue;
      const way = wall || /^(Use|Open|Slash|Push|Search|Cut|Climb|Squeeze|Remove|Lift|Move)/i.test(verb);
      if (!way && !interpreter.jumps(script)) continue;
      for (const at of stood) {
        for (const o of outcomesOf(script, at, { loc: { name, coord: packCoord(p.level, p.x, p.z), angle: p.angle, shape: p.shape }, item })) {
          const own = item ? { ...o.needs, items: { ...o.needs.items, [item]: Math.max(1, o.needs.items[item] ?? 0) } } : o.needs;
          const needs = had ? both(had, own) : own;
          const link = { from: at, ticks: spent + o.ticks, needs, verb, thing: first(thing, "name") ?? name, kind: "loc" as const };
          if (o.at !== at) links.push({ ...link, to: o.at });
          else if (o.opened && way) {
            if (first(block, "blockwalk") !== "no") {
              if (free(needs)) opens = true;
              else for (const to of through(p, at)) links.push({ ...link, to, ticks: link.ticks + 1 });
            }
            // A manhole with its cover off is another loc, with a way down of its own.
            if (o.became && o.became !== name && depth < 2) operate(o.became, link.ticks + 1, needs, depth + 1, [at]);
          }
        }
      }
    }
  };
  operate(p.name, 0, null, 0, from);
  if (opens) openDoors.push(p);
}

function approach(text: string | null): number {
  // The side that is left open; the engine is told the three that are not.
  const sides: Record<string, number> = { north: 0x1, east: 0x2, south: 0x4, west: 0x8 };
  if (text === null) return 0;
  return text in sides ? 0xf & ~sides[text] : Number(text) || 0;
}

/** Where a step through an opened door from `at` lands. */
function through(p: Placed, at: Coord): Coord[] {
  const [level, x, z] = [levelOf(at), xOf(at), zOf(at)];
  clip(flags, p, false);
  const out: Coord[] = [];
  for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    if (canTravel(flags, level, x, z, dx, dz, 1, 0, 0)) out.push(packCoord(level, x + dx, z + dz));
  }
  clip(flags, p, true);
  return out.filter((c) => !canTravel(flags, level, x, z, xOf(c) - x, zOf(c) - z, 1, 0, 0));
}

for (const p of people) {
  const acts = handlersOf("npc", p.name);
  if (acts.length === 0) continue;
  const block = npcs.get(p.name);
  const seen = new Set<Coord>();
  for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0], [0, 2], [2, 0], [0, -2], [-2, 0]]) {
    const [x, z] = [p.x + dx, p.z + dz];
    if (stands(p.level, x, z)) seen.add(packCoord(p.level, x, z));
  }
  for (const { op, script, item } of acts) {
    if (item || !interpreter.jumps(script) || GATHERING.test(first(block, `op${op}`) ?? "")) continue;
    for (const at of seen) {
      for (const o of outcomesOf(script, at, { npc: { name: p.name, coord: packCoord(p.level, p.x, p.z) } })) {
        if (o.at !== at) links.push({ from: at, to: o.at, ticks: o.ticks, needs: o.needs, verb: first(block, `op${op}`) ?? "Talk-to", thing: first(block, "name") ?? p.name, kind: "npc" });
      }
    }
  }
}


/* --- the grid ------------------------------------------------------------- */

const STEPS = [[1, 0], [0, 1], [1, 1], [1, -1]] as const;
const used = new Set<Coord>(links.flatMap((l) => [l.from, l.to]));
// Some walkways are built of locs alone; a tile the game puts a player on counts.
const solid = (level: number, x: number, z: number) => level === 0 || floors.has(packCoord(level, x, z)) || used.has(packCoord(level, x, z));

const slots: { level: number; mx: number; mz: number }[] = [];
const slotOf = new Map<string, number>();
for (const key of [...squares].sort()) {
  const [mx, mz] = key.split("_").map(Number);
  for (let level = 0; level < 4; level++) {
    let any = false;
    for (let x = 0; x < 64 && !any; x++) for (let z = 0; z < 64 && !any; z++) any = stands(level, mx * 64 + x, mz * 64 + z) && solid(level, mx * 64 + x, mz * 64 + z);
    if (!any) continue;
    slotOf.set(`${level}_${key}`, slots.length);
    slots.push({ level, mx, mz });
  }
}
/** Low bits: a step the map allows. High bits: one it allows once the doors are open. */
const grid = new Uint8Array(slots.length * 4096);
function readSteps(shift: number) {
  slots.forEach(({ level, mx, mz }, slot) => {
    for (let lx = 0; lx < 64; lx++) {
      for (let lz = 0; lz < 64; lz++) {
        const [x, z] = [mx * 64 + lx, mz * 64 + lz];
        if (!stands(level, x, z) || !solid(level, x, z)) continue;
        const at = slot * 4096 + lx * 64 + lz;
        STEPS.forEach(([dx, dz], bit) => {
          if (grid[at] & (1 << bit)) return;
          const [tx, tz] = [x + dx, z + dz];
          if (!slotOf.has(`${level}_${tx >> 6}_${tz >> 6}`) || !stands(level, tx, tz) || !solid(level, tx, tz)) return;
          if (canTravel(flags, level, x, z, dx, dz, 1, 0, 0) && canTravel(flags, level, tx, tz, -dx, -dz, 1, 0, 0)) grid[at] |= 1 << (bit + shift);
        });
      }
    }
  });
}
readSteps(0);
for (const door of openDoors) clip(flags, door, false);
readSteps(4);
for (const door of openDoors) clip(flags, door, true);

const nodeOf = (c: Coord): number => {
  const slot = slotOf.get(`${levelOf(c)}_${xOf(c) >> 6}_${zOf(c) >> 6}`);
  return slot === undefined ? -1 : slot * 4096 + (xOf(c) & 63) * 64 + (zOf(c) & 63);
};
const coordOf = (n: number): Coord => {
  const { level, mx, mz } = slots[n >> 12];
  return packCoord(level, mx * 64 + ((n >> 6) & 63), mz * 64 + (n & 63));
};
function* stepsFrom(c: Coord): Generator<{ to: Coord; door: boolean }> {
  const [level, x, z] = [levelOf(c), xOf(c), zOf(c)];
  for (const [bit, [dx, dz]] of STEPS.entries()) {
    const here = nodeOf(c);
    if (here >= 0 && grid[here] & (0x11 << bit)) yield { to: packCoord(level, x + dx, z + dz), door: !(grid[here] & (1 << bit)) };
    const back = packCoord(level, x - dx, z - dz);
    const there = nodeOf(back);
    if (there >= 0 && grid[there] & (0x11 << bit)) yield { to: back, door: !(grid[there] & (1 << bit)) };
  }
}

/* --- links, tidied -------------------------------------------------------- */

const standing = (c: Coord) => nodeOf(c) >= 0 && stands(levelOf(c), xOf(c), zOf(c)) && solid(levelOf(c), xOf(c), zOf(c));
/** Scripts sometimes set a player down on a blocked tile; they step off it. */
function settle(c: Coord): Coord | null {
  if (standing(c)) return c;
  for (let r = 1; r <= 2; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const near = packCoord(levelOf(c), xOf(c) + dx, zOf(c) + dz);
        if (Math.max(Math.abs(dx), Math.abs(dz)) === r && standing(near)) return near;
      }
    }
  }
  return null;
}

/** Whether running gets there as soon, so the link is no use to a route. */
function walkable(link: Link): boolean {
  if (levelOf(link.from) !== levelOf(link.to) || Math.abs(xOf(link.from) - xOf(link.to)) > 24 || Math.abs(zOf(link.from) - zOf(link.to)) > 24) return false;
  const best = new Map<Coord, number>([[link.from, 0]]);
  const queue: Coord[][] = [[link.from]];
  for (let d = 0; d <= link.ticks * 2; d++) {
    for (const c of queue[d] ?? []) {
      if (best.get(c)! < d) continue;
      if (c === link.to) return true;
      for (const { to, door } of stepsFrom(c)) {
        const next = d + (door ? 3 : 1);
        if ((best.get(to) ?? 1e9) <= next) continue;
        best.set(to, next);
        (queue[next] ??= []).push(to);
      }
    }
  }
  return false;
}

const dropped = { unsure: 0, nowhere: 0, walk: 0, unfinished: 0, twin: 0 };
function tidy(raw: Link[]): Link[] {
  const byEnds = new Map<string, Link[]>();
  for (const link of raw) {
    if (link.needs.unsure) {
      dropped.unsure++;
      continue;
    }
    const to = settle(link.to);
    if (to === null || !standing(link.from)) {
      dropped.nowhere++;
      continue;
    }
    // Clicking is a tick of its own.
    const tidied: Link = { ...link, to, ticks: Math.max(1, link.ticks) };
    const key = `${link.from}>${to}`;
    byEnds.set(key, [...(byEnds.get(key) ?? []), tidied]);
  }
  const out: Link[] = [];
  for (const group of byEnds.values()) {
    // Open to those who have done a quest and to those who haven't: open to all,
    // on the terms of whichever pays more. A toll waived by a quest is still a toll.
    for (const link of group) {
      for (const [quest, isDone] of Object.entries(link.needs.quests)) {
        const without = (n: Needs) => ({ ...n, quests: Object.fromEntries(Object.entries(n.quests).filter(([q]) => q !== quest)) });
        if (group.some((l) => l !== link && l.needs.quests[quest] === !isDone && l.thing === link.thing && easier(without(l.needs), without(link.needs)))) link.needs = without(link.needs);
      }
    }
    const kept: Link[] = [];
    for (const link of group.sort((a, b) => a.ticks - b.ticks)) {
      // What works only part-way through a quest is an escape or an arrest, not a way to travel.
      if (Object.values(link.needs.quests).includes(false)) dropped.unfinished++;
      else if (kept.some((k) => easier(k.needs, link.needs))) dropped.twin++;
      else if (walkable(link)) dropped.walk++;
      else kept.push(link);
    }
    out.push(...kept);
  }
  return out;
}
const tidyLinks = tidy(links);

/* --- teleports ------------------------------------------------------------ */

type Teleport = { name: string; via: string; to: Coord; ticks: number; needs: Needs };
const teleports: Teleport[] = [];
const lumbridge = packCoord(0, 3222, 3218);
const jewels: [label: string, script: string][] = [
  ["Amulet of glory", "opheld4,amulet_of_glory_4"],
  ["Ring of dueling", "opheld4,_category_136"],
  ["Games necklace", "opheld4,_necklace_of_minigames"],
];
for (const [via, key] of jewels) {
  const script = scripts.get(key);
  if (!script) throw new Error(`no [${key}]: the jewellery has moved`);
  for (const o of outcomesOf(script, lumbridge, {})) {
    if (o.at !== lumbridge) teleports.push({ name: via, via, to: o.at, ticks: o.ticks, needs: { ...o.needs, items: {}, members: true, unsure: false } });
  }
}
const spellRows = [...dbrows.values()].filter((b) => first(b, "table") === "magic_spell_table" && (b.keys.get("data") ?? []).some((d) => d.startsWith("tele_coord,")));
for (const row of spellRows) {
  const data = world.dbrow(row.name)!;
  const spell = data.get("spell")![0].slice(1);
  const script = scripts.get(`if_button,magic:${spell}`);
  if (!script) continue;
  const runes: Record<string, number> = {};
  const list = data.get("runesrequired")![0].split(",");
  for (let i = 0; i + 1 < list.length; i += 2) if (list[i] !== "null") runes[list[i]] = Number(list[i + 1]);
  const quests = spellQuests(spell);
  const to = settle(parseCoord(data.get("tele_coord")![0]));
  if (to === null) throw new Error(`${spell} lands nowhere`);
  teleports.push({
    name: `${spell[0].toUpperCase()}${spell.slice(1).replaceAll("_", " ")}`,
    via: "spell",
    to,
    ticks: teleports[0].ticks,
    needs: { stats: { magic: Number(data.get("levelrequired")![0]) }, items: runes, quests, members: data.get("members")![0] === "true", wildMax: 20, unsure: false },
  });
}
/** The quests `[label,magic_teleport]` names beside a spell. */
function spellQuests(spell: string): Record<string, boolean> {
  const source = readFileSync(path.join(scriptsDir, "skill_magic/scripts/spells/teleport.rs2"), "utf8");
  const out: Record<string, boolean> = {};
  for (const m of source.matchAll(/\$spell = \^(\w+) & %(\w+) </g)) if (m[1] === spell) out[m[2]] = true;
  return out;
}

/* --- names ---------------------------------------------------------------- */

const questNames: Record<string, string> = Object.fromEntries(Object.entries(FEATS).map(([k, [name]]) => [k, name]));
const questList = readFileSync(path.join(scriptsDir, "player/interfaces/questlist.if"), "utf8");
const listed = new Map<string, string>();
for (const m of questList.matchAll(/\n\[(\w+)\]\n([\s\S]*?)(?=\n\[|$)/g)) {
  const text = m[2].match(/^text=(.*)$/m)?.[1];
  if (text) listed.set(m[1], text);
}
for (const file of walk(scriptsDir, ".rs2")) {
  for (const m of readFileSync(file, "utf8").matchAll(/questlist:(\w+), ?%(\w+)/g)) if (listed.has(m[1])) questNames[m[2]] ??= listed.get(m[1])!;
}
const needed = new Set([...tidyLinks, ...teleports].flatMap((l) => Object.keys(l.needs.quests)));
const unnamed = [...needed].filter((q) => !questNames[q]);
const itemNames: Record<string, string> = {};
for (const l of [...tidyLinks, ...teleports]) for (const i of Object.keys(l.needs.items)) itemNames[i] = first(objs.get(i), "name") ?? i.replaceAll("_", " ");

/* --- what Lumbridge can reach --------------------------------------------- */

function flood(all: Link[]): Uint8Array {
  const seen = new Uint8Array(grid.length);
  const next = new Map<number, number[]>();
  for (const l of all) next.set(nodeOf(l.from), [...(next.get(nodeOf(l.from)) ?? []), nodeOf(l.to)]);
  const stack = [nodeOf(lumbridge), ...teleports.map((t) => nodeOf(settle(t.to)!))];
  while (stack.length > 0) {
    const n = stack.pop()!;
    if (n < 0 || seen[n]) continue;
    seen[n] = 1;
    for (const { to } of stepsFrom(coordOf(n))) stack.push(nodeOf(to));
    stack.push(...(next.get(n) ?? []));
  }
  return seen;
}
const seen = flood(tidyLinks);
if (REPORT) {
  const wider = flood([...tidyLinks, ...links.filter((l) => l.needs.unsure && standing(l.from) && settle(l.to) !== null).map((l) => ({ ...l, to: settle(l.to)! }))]);
  const gates = links.filter((l) => l.needs.unsure && seen[nodeOf(l.from)] && settle(l.to) !== null && !seen[nodeOf(settle(l.to)!)]);
  const area = new Map<string, number>();
  for (let n = 0; n < grid.length; n++) if (wider[n] && !seen[n]) area.set(`${slots[n >> 12].level}_${slots[n >> 12].mx}_${slots[n >> 12].mz}`, (area.get(`${slots[n >> 12].level}_${slots[n >> 12].mx}_${slots[n >> 12].mz}`) ?? 0) + 1);
  writeFileSync(`${REPORT}.gates`, JSON.stringify({ gates, area: [...area].sort((a, b) => b[1] - a[1]) }));
}
const near = (p: { level: number; x: number; z: number }) => [-2, -1, 0, 1, 2].some((dx) => [-2, -1, 0, 1, 2].some((dz) => seen[nodeOf(packCoord(p.level, p.x + dx, p.z + dz))] === 1));
const useful = tidyLinks.filter((l) => seen[nodeOf(l.from)]);
let tiles = 0;
let reached = 0;
const lost = new Map<string, number>();
for (let n = 0; n < grid.length; n++) {
  const c = coordOf(n);
  if (!grid[n] || !standing(c)) continue;
  tiles++;
  if (seen[n]) reached++;
  else {
    const key = `${levelOf(c)}_${xOf(c) >> 6}_${zOf(c) >> 6}`;
    lost.set(key, (lost.get(key) ?? 0) + 1);
  }
}

console.log(`scripts ${scripts.size}, unread ${parseErrors.length}; locs ${placed.length}, npcs ${people.length}, doors ${openDoors.length}`);
console.log(`after: ${[...questAfter].map(([q, n]) => `${q} ${questDone.get(q)}>${n}`).join(", ")}`);
console.log(`links ${links.length} -> ${tidyLinks.length} (${useful.length} reachable); dropped ${JSON.stringify(dropped)}`);
console.log(`teleports ${teleports.length}: ${teleports.map((t) => `${t.name}@${xOf(t.to)},${zOf(t.to)}/${t.ticks}/${t.needs.wildMax}/${Object.keys(t.needs.quests)}`).join("; ")}`);
console.log(`slots ${slots.length}, grid gz ${gzipSync(grid, { level: 9 }).length}; tiles ${tiles}, reached ${reached}; quests without a name: ${unnamed.join(" ")}`);
if (REPORT) {
  writeFileSync(REPORT, JSON.stringify({ links: tidyLinks, raw: links, lost: [...lost].sort((a, b) => b[1] - a[1]), truncated: [...interpreter.truncated], people: people.filter((p) => !near(p)).map((p) => [p.name, p.level, p.x, p.z]) }));
}

/* --- out ------------------------------------------------------------------ */

if (unnamed.length > 0) throw new Error(`quest variables with no name: ${unnamed.join(", ")}`);
const ITEM_WORDS: Record<string, string> = { knife: "Knife or slashing weapon", bronze_pickaxe: "Any pickaxe", bronze_axe: "Any woodcutting axe" };
const commit = (dir: string) => execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();

const free2play = new Set<string>();
for (const line of readFileSync(path.join(CONTENT, "maps/free2play.csv"), "utf8").split("\n")) {
  if (/^\d+(_\d+){4}/.test(line)) free2play.add(`${xOf(parseCoord(line.trim())) >> 3}_${zOf(parseCoord(line.trim())) >> 3}`);
}
if (free2play.size === 0) throw new Error("free2play.csv has no zones");

/** Requirements, each set written once. */
const needList: object[] = [];
const needIndex = new Map<string, number>();
function needId(n: Needs): number {
  const plain: Record<string, unknown> = {};
  if (Object.keys(n.stats).length) plain.stats = Object.fromEntries(Object.entries(n.stats).sort());
  if (Object.keys(n.items).length) plain.items = Object.entries(n.items).sort().map(([id, count]) => [ITEM_WORDS[id] ?? itemNames[id], count]);
  if (Object.keys(n.quests).length) plain.quests = Object.keys(n.quests).map((q) => questNames[q]).sort();
  if (n.members) plain.members = true;
  const key = JSON.stringify(plain);
  let id = needIndex.get(key);
  if (id === undefined) needIndex.set(key, (id = needList.push(plain) - 1));
  return id;
}
const acts: [verb: string, thing: string][] = [];
const actIndex = new Map<string, number>();
function actId(verb: string, thing: string): number {
  const key = `${verb}|${thing}`;
  let id = actIndex.get(key);
  if (id === undefined) actIndex.set(key, (id = acts.push([verb, thing]) - 1));
  return id;
}
const rows = tidyLinks
  .map((l) => [nodeOf(l.from), nodeOf(l.to), l.ticks, actId(l.verb, l.thing), needId(l.needs)])
  .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);

mkdirSync(OUT, { recursive: true });
// Level 9 and no timestamp: the same content makes the same bytes.
writeFileSync(path.join(OUT, "steps.bin"), gzipSync(grid, { level: 9 }));
writeFileSync(
  path.join(OUT, "links.json"),
  `${JSON.stringify({
    source: { content: commit(CONTENT), engine: commit(ENGINE) },
    slots: slots.map((s) => [s.level, s.mx, s.mz]),
    free: slots.map(({ mx, mz }) => Array.from({ length: 8 }, (_, zx) => Array.from({ length: 8 }, (_, zz) => (free2play.has(`${mx * 8 + zx}_${mz * 8 + zz}`) ? 1 << zz : 0)).reduce((a, b) => a | b).toString(16).padStart(2, "0")).join("")),
    wild: (world.dbrow("wilderness_zones")!.get("coord_pair") ?? []).map((pair) => pair.split(",").map(parseCoord)).map(([a, b]) => [levelOf(a), xOf(a), zOf(a), levelOf(b), xOf(b), zOf(b)]),
    acts,
    needs: needList,
    links: rows.flat(),
    teleports: teleports.map((t) => ({ name: t.name, spell: t.via === "spell", to: nodeOf(settle(t.to)!), ticks: t.ticks, wildMax: t.needs.wildMax, needs: needId(t.needs) })),
  })}\n`,
);
