/**
 * The treasure trails, read from the game's own scripts:
 *
 *   scripts/minigames/game_trail/   each tier's clue list (`trail_<tier>_enum`),
 *                                   each scroll's words and params, the map
 *                                   clues' interfaces, the rewards procs
 *   every npc and loc script        who and what answers a clue: an `opnpc`
 *                                   handler that holds it, a search handler at
 *                                   the clue's square, the spade's dig
 *   maps/*.jm2                      where those npcs stand and which loc is
 *                                   at a clue's square
 *   lib/drops/drops.json            which monsters drop each tier (the drop
 *                                   tables' own generator follows the death
 *                                   scripts)
 *
 * and written to `lib/clues/clues.json`. Nothing is written from memory of the
 * game: a clue whose answer cannot be found in the scripts fails the run, and a
 * fact the scripts leave uncertain is said in the clue's `note`.
 *
 *   npm run clues:update      CONTENT_DIR defaults to ../Content
 */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { placeNear } from "../lib/drops/drops";
import { MAP_LABELS } from "../lib/map/labels";

import { first, paramsOf, placed, readBlocks, readConstants, readPack, walk } from "./worldnav/configs";

const CONTENT = path.resolve(process.env.CONTENT_DIR ?? "../Content");
const SCRIPTS = path.join(CONTENT, "scripts");
const TRAIL = path.join(SCRIPTS, "minigames/game_trail");
const TIERS = ["easy", "medium", "hard"] as const;
type Tier = (typeof TIERS)[number];

const problems: string[] = [];
const fail = (what: string) => problems.push(what);

const objs = readBlocks(SCRIPTS, ".obj");
const npcs = readBlocks(SCRIPTS, ".npc");
const locs = readBlocks(SCRIPTS, ".loc");
const enums = readBlocks(SCRIPTS, ".enum");
const dbrows = readBlocks(SCRIPTS, ".dbrow");
const constants = readConstants(SCRIPTS);
const objIds = new Map(readPack(CONTENT, "obj").map((name, id) => [name, id] as const));
const locNames = readPack(CONTENT, "loc");

const rel = (file: string) => path.relative(CONTENT, file);

/* --- the scripts, in blocks ------------------------------------------------ */

/** One `[trigger,subject]` block of a script: its header's line and its body. */
type ScriptBlock = { file: string; line: number; trigger: string; subject: string; lines: string[] };

const blocks: ScriptBlock[] = [];
for (const file of walk(SCRIPTS, ".rs2")) {
  let block: ScriptBlock | null = null;
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((raw, i) => {
      const line = raw.replace(/\r$/, "");
      const head = line.match(/^\[(\w+),([^\]]+)\]/);
      if (head) {
        block = { file: rel(file), line: i + 1, trigger: head[1], subject: head[2], lines: [] };
        blocks.push(block);
      }
      block?.lines.push(line);
    });
}
const word = (name: string) => new RegExp(`\\b${name}\\b`);
/** The blocks that name `name`, with the line of the first mention. */
function mentions(name: string): { block: ScriptBlock; at: number }[] {
  const re = word(name);
  return blocks.flatMap((block) => {
    const at = block.lines.findIndex((l) => re.test(l.replace(/\/\/.*$/, "")));
    return at < 0 ? [] : [{ block, at }];
  });
}
const src = (block: ScriptBlock, at = 0) => `${block.file}:${block.line + at}`;

/* --- coordinates, places --------------------------------------------------- */

export type Spot = [number, number, number];
const COORD = /\b([0-3])_(\d+)_(\d+)_(\d+)_(\d+)\b/;
function coordOf(text: string): Spot | null {
  const m = text.match(COORD);
  if (!m) return null;
  const [level, mx, mz, lx, lz] = m.slice(1).map(Number);
  return [mx * 64 + lx, mz * 64 + lz, level];
}
const apart = (a: readonly number[], b: readonly number[]) => Math.max(Math.abs(a[0] - b[0]), Math.abs(fold(a[1]) - fold(b[1])));
const fold = (z: number) => (z >= 6400 ? z - 6400 : z);

/** The wilderness, as `wilderness_level` reads `wilderness_zones`: its level at a square, or 0. */
const wildZones: [Spot, Spot][] = [];
for (const value of dbrows.get("wilderness_zones")?.keys.get("data") ?? []) {
  const coords = [...value.matchAll(new RegExp(COORD, "g"))].map((m) => coordOf(m[0])!);
  if (coords.length === 2) wildZones.push([coords[0], coords[1]]);
}
if (wildZones.length === 0) fail("no wilderness_zones");
function wildLevel([x, z, level]: Spot): number {
  for (const [a, b] of wildZones) {
    if (x >= a[0] && x <= b[0] && z >= a[1] && z <= b[1] && level >= a[2] && level <= b[2]) return Math.floor((z - a[1]) / 8) + 1;
  }
  return 0;
}

/** Each npc the map places, by debugname. */
const npcSpots = new Map<string, Spot[]>();
for (const p of placed(CONTENT)) {
  if (p.kind !== "npc") continue;
  if (!npcSpots.has(p.name)) npcSpots.set(p.name, []);
  npcSpots.get(p.name)!.push([p.x, p.z, p.level]);
}

/** Every loc at a square, a floor down where it stands over a bridge, as the game (and `placed`) has it. */
const locsAt = new Map<string, { name: string; shape: number }[]>();
{
  const maps = path.join(CONTENT, "maps");
  for (const file of walk(maps, ".jm2")) {
    const [, mx, mz] = path.basename(file).match(/^m(\d+)_(\d+)\.jm2$/)!.map(Number);
    let section = "";
    const bridges = new Set<number>();
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (line.startsWith("====")) {
        section = line.replaceAll("=", "").trim();
        continue;
      }
      if (section === "MAP") {
        const t = line.match(/^1 (\d+) (\d+):.* f(\d+)/);
        if (t && Number(t[3]) & 2) bridges.add(Number(t[1]) * 64 + Number(t[2]));
        continue;
      }
      if (section !== "LOC") continue;
      const m = line.match(/^(\d) (\d+) (\d+): (\d+) (\d+)/);
      if (!m) continue;
      const level = Math.max(0, Number(m[1]) - (bridges.has(Number(m[2]) * 64 + Number(m[3])) ? 1 : 0));
      const key = `${level}_${mx * 64 + Number(m[2])}_${mz * 64 + Number(m[3])}`;
      if (!locsAt.has(key)) locsAt.set(key, []);
      locsAt.get(key)!.push({ name: locNames[Number(m[4])], shape: Number(m[5]) });
    }
  }
}
const locsOn = ([x, z, level]: Spot) => locsAt.get(`${level}_${x}_${z}`) ?? [];

/* --- names ------------------------------------------------------------------ */

const objName = (name: string): string => {
  const base = name.startsWith("cert_") ? name.slice(5) : name;
  const shown = first(objs.get(base), "name");
  if (!shown) fail(`no name for obj ${name}`);
  return shown ?? name;
};
function objId(name: string): number {
  const id = objIds.get(name);
  if (id === undefined) {
    fail(`no obj called ${name}`);
    return -1;
  }
  return id;
}
const npcName = (name: string) => first(npcs.get(name), "name") ?? (fail(`no npc called ${name}`), name);
const npcLevel = (name: string) => Number(first(npcs.get(name), "vislevel")) || 0;
const locName = (name: string) => first(locs.get(name), "name");

/** An item: its id, its name, and the id of the item itself when it is a banknote. */
export type Item = { id: number; name: string; base?: number };
function item(name: string): Item {
  const id = objId(name);
  return name.startsWith("cert_") ? { id, name: objName(name), base: objId(name.slice(5)) } : { id, name: objName(name) };
}

/* --- the clues -------------------------------------------------------------- */

type Type = "direct" | "riddle" | "anagram" | "coordinate" | "map";
type NpcAt = { id: string; name: string; level: number; at: Spot | null; count: number; named?: boolean };
type Step = { text: string; at?: Spot };

type Clue = {
  tier: Tier;
  id: string;
  obj: number;
  type: Type;
  /** The scroll's lines, as `|` breaks them, colour tags and all; null for a map. */
  text: string[] | null;
  /** A map clue: the steps written on it (`2W`, `4S`), in the order the interface lists them. */
  marks?: string[];
  how: "dig" | "search" | "talk";
  answer: string;
  steps?: Step[];
  at: Spot | null;
  near: string | null;
  wild?: number;
  npc?: NpcAt;
  loc?: string;
  challenge?: { question: string[]; answer: number };
  puzzle?: boolean;
  key?: { from: string; npcs: string[]; at: Spot | null };
  guardian?: { name: string; level: number };
  items?: Item[];
  /** The nearest teleport to its square, and how far it lands. */
  tele?: { name: string; d: number };
  src: string;
  note?: string;
};

/** Each map clue's interface, from its `opheld1` handler. */
const mapIface = new Map<string, string>();
for (const b of blocks) {
  if (b.trigger !== "opheld1" || !b.file.startsWith(rel(TRAIL))) continue;
  const m = b.lines.join("\n").match(/~full_trail_readclue_map\((\w+)\)/);
  if (m) mapIface.set(b.subject, m[1]);
}

function mapMarks(iface: string): string[] {
  const file = path.join(TRAIL, "interfaces", `${iface}.if`);
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    fail(`no interface ${iface}`);
    return [];
  }
  return [...text.matchAll(/^text=(\d+[NSEW])\s*$/gm)].map((m) => m[1]);
}

/** The search handlers any trail_loc clue answers to: a loc's debugname or `_category`, and the op. */
const genericSearch = new Map<string, number>();
for (const b of blocks) {
  const op = b.trigger.match(/^oploc(\d)$/);
  if (!op) continue;
  const body = b.lines.join("\n");
  if (/oc_param\(\$clue, trail_loc\)/.test(body) && /@trail_clue_loc_interact\(\$clue\)/.test(body)) genericSearch.set(b.subject, Number(op[1]));
}
if (genericSearch.size === 0) fail("no search handlers for trail_loc clues");

const locCategory = (name: string) => first(locs.get(name), "category");
const locOp = (name: string, n: number) => first(locs.get(name), `op${n}`);
const handles = (subject: string, name: string) => subject === name || subject === `_${locCategory(name)}`;

/** How a loc is worked: `Search the crates.`, or the right-click menu for any other op. */
function opLine(name: string, n: number): string {
  const op = locOp(name, n);
  const shown = (locName(name) ?? name).toLowerCase();
  if (!op) fail(`loc ${name} has no op${n}`);
  return n === 1 ? `${op} the ${shown}` : `Right-click the ${shown} and choose ${op}`;
}

/** What to do at a loc for a search handler that is `subject`'s op `n`: one op, or opening it first. */
type Search = { line: string; then?: string; loc: string };
function searchLine(at: Spot, subjects: Map<string, number>, clue: string): Search | null {
  for (const here of locsOn(at)) {
    for (const [subject, n] of subjects) {
      if (handles(subject, here.name)) return { line: opLine(here.name, n), loc: locName(here.name) ?? here.name };
    }
    // A closed one becomes the one the handler is for: open it, then the handler's op.
    const params = paramsOf(locs.get(here.name));
    for (const [key, other] of params) {
      if (!key.endsWith("_other")) continue;
      for (const [subject, n] of subjects) {
        if (!handles(subject, other)) continue;
        const open = locOp(here.name, 1);
        const then = locOp(other, n);
        const shown = (locName(here.name) ?? here.name).toLowerCase();
        return { line: `${open} the ${shown}`, then: n === 1 ? `${then?.toLowerCase()} them` : `right-click them and choose ${then}`, loc: locName(here.name) ?? here.name };
      }
    }
  }
  fail(`${clue}: no loc at ${at.join(",")} answers a search (${locsOn(at).map((l) => l.name).join(", ") || "nothing there"})`);
  return null;
}

/** On which floor, for a sentence: "on the first floor". */
const FLOORS = ["", "on the first floor", "on the second floor", "on the top floor"];
function placePhrase(at: Spot | null): string {
  if (!at) return "";
  const near = placeNear([at[0], at[1]]);
  const floor = FLOORS[at[2]] ?? "";
  return [floor, near].filter(Boolean).join(", ");
}
/** One line to do: the first thing and its place, then what follows. */
const sentence = (line: string, at: Spot | null, then?: string) => {
  const place = placePhrase(at);
  return `${line}${place ? ` ${place}` : ""}${then ? `, then ${then}` : ""}.`;
};
const full = (s: Search) => (s.then ? `${s.line}, then ${s.then}` : s.line);

/** What stands beside a dig square, to say where to dig: the nearest named loc within two squares. */
function beside(at: Spot): string | null {
  let best: { name: string; d: number } | null = null;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      for (const here of locsOn([at[0] + dx, at[1] + dz, at[2]])) {
        // Walls, their decorations and the ground's own bits say little.
        if (here.shape < 10 || here.shape === 22) continue;
        const name = locName(here.name);
        if (!name || name === "null") continue;
        const d = Math.max(Math.abs(dx), Math.abs(dz));
        if (!best || d < best.d) best = { name, d };
      }
    }
  }
  return best ? best.name.toLowerCase() : null;
}

/** Who a talk clue is for: the npc of the handler, narrowed by what the handler tests. */
function npcOf(block: ScriptBlock, at: number, clue: string, clueText: string): NpcAt | null {
  let id = block.subject;
  const before = block.lines.slice(0, at + 1).join("\n");
  if (id.startsWith("_")) {
    const m = before.match(/npc_type = (\w+)/);
    if (!m) {
      fail(`${clue}: ${src(block)} is for every ${id} and names none`);
      return null;
    }
    id = m[1];
  }
  let spots = npcSpots.get(id) ?? [];
  // `inzone(movecoord(^c, -8, 0, -8), movecoord(^c, 8, 0, 8), npc_coord)`: only the one there.
  const zone = before.match(/inzone\(movecoord\(\^(\w+), (-?\d+), 0, (-?\d+)\), movecoord\(\^\1, (-?\d+), 0, (-?\d+)\), npc_coord\)/);
  if (zone) {
    const centre = coordOf(constants.get(zone[1]) ?? "");
    if (!centre) fail(`${clue}: no coord ^${zone[1]}`);
    else {
      const [, , lo1, lo2, hi1, hi2] = zone.map(Number);
      spots = spots.filter(([x, z]) => x >= centre[0] + lo1 && x <= centre[0] + hi1 && z >= centre[1] + lo2 && z <= centre[1] + hi2);
    }
  }
  // Several apart: the one whose place the clue names ("the tanner in Al Kharid").
  const said = clueText.toLowerCase();
  const named = spots.find((s) => MAP_LABELS.some((l) => apart([l.x, l.z], s) <= 80 && said.includes(l.name.toLowerCase())));
  return { id, name: npcName(id), level: npcLevel(id), at: named ?? spots[0] ?? null, count: spots.length, ...(named ? { named: true } : {}) };
}

/** A proper name ("King Bolren", "Black Heather"), or a common one ("Zoo keeper", "Guard dog"). */
const proper = (name: string) => name.split(" ").slice(1).some((w) => /^[A-Z]/.test(w));

/** "Talk to Hans", "Talk to the cook": a common name takes "the", as the clue or the npc's own line has it. */
function whom(npc: NpcAt, block: ScriptBlock, clueText: string): string {
  const said = blocks.filter((b) => b.file === block.file).flatMap((b) => b.lines).join("\n");
  const name = npc.name;
  if (proper(name)) return name;
  const common = name.includes(" ") || new RegExp(`\\bthe ${name}\\b`, "i").test(clueText) || /"The [\w ]+ has given you/.test(said);
  return common ? `the ${name.toLowerCase()}` : name;
}

function talkLine(npc: NpcAt, block: ScriptBlock, clueText: string): string {
  const op = Number(block.trigger.replace("opnpc", ""));
  const verb = first(npcs.get(npc.id), `op${op}`);
  const who = whom(npc, block, clueText);
  // The first op is the left click.
  if (op === 1) return /^Talk/.test(verb ?? "") ? `Talk to ${who}` : `${verb} ${who}`;
  return `Right-click ${who} and choose ${verb}`;
}

/** The medium key riddles: who drops each key, as `trail_checkmediumdrop` tests them. */
const keyDrops = new Map<string, { from: string; npcs: string[] }>();
{
  const proc = blocks.find((b) => b.trigger === "proc" && b.subject === "trail_checkmediumdrop");
  if (!proc) fail("no trail_checkmediumdrop");
  for (const line of proc?.lines ?? []) {
    const clue = line.match(/inv_total\(inv, (trail_clue_\w+)\) > 0/)?.[1];
    if (!clue) continue;
    const type = line.match(/npc_type = (\w+)/)?.[1];
    const category = line.match(/npc_category = (\w+)/)?.[1];
    const named = line.match(/compare\(npc_name, "([^"]+)"\) = 0/)?.[1];
    if (type) keyDrops.set(clue, { from: npcName(type), npcs: [type] });
    else if (category) {
      const all = [...npcs.values()].filter((n) => first(n, "category") === category).map((n) => n.name);
      keyDrops.set(clue, { from: `any ${category}`, npcs: all });
    } else if (named) {
      const all = [...npcs.values()].filter((n) => first(n, "name") === named).map((n) => n.name);
      keyDrops.set(clue, { from: `any ${named}`, npcs: all });
    } else fail(`cannot read the key drop for ${clue}`);
  }
}
/** Whether a key drop's monster has a death script that rolls it at all. */
const rollers = new Set<string>();
{
  const direct = blocks.filter((b) => b.trigger !== "proc" && b.lines.some((l) => /trail_checkmediumdrop/.test(l)));
  for (const b of direct) {
    if (b.trigger !== "label") rollers.add(b.subject);
    else for (const caller of blocks) if (caller.trigger !== "label" && caller.lines.some((l) => l.includes(`@${b.subject}`))) rollers.add(caller.subject);
  }
}

function nearestOf(ids: readonly string[], to: Spot): Spot | null {
  let best: Spot | null = null;
  for (const id of ids) for (const s of npcSpots.get(id) ?? []) if (!best || apart(s, to) < apart(best, to)) best = s;
  return best;
}

/** The wizards a dig can call up: their names and levels. */
function guardianOf(npc: string): { name: string; level: number } {
  return { name: npcName(npc), level: npcLevel(npc) };
}

function textOf(desc: string | undefined): string[] | null {
  return desc === undefined ? null : desc.split("|");
}
const plainText = (lines: readonly string[]) => lines.map((l) => l.replace(/@\w{3}@/g, "")).join(" ").replace(/\s+/g, " ").trim();

function typeOf(id: string, lines: string[] | null, sextant: boolean, map: boolean): Type {
  if (map) return "map";
  if (sextant) return "coordinate";
  if (lines && /This anagram reveals/.test(lines.join(" "))) return "anagram";
  if (id.startsWith("riddle")) return "riddle";
  return "direct";
}

const navigation = ["trail_sextant", "trail_watch", "trail_chart"].map(item);
const spade = item("spade");

function readClue(tier: Tier, name: string): Clue | null {
  const block = objs.get(name);
  if (!block) {
    fail(`${tier}: no obj ${name}`);
    return null;
  }
  const id = name.slice(`trail_clue_${tier}_`.length);
  const params = paramsOf(block);
  const desc = params.get("trail_desc");
  const coord = params.has("trail_coord") ? coordOf(params.get("trail_coord")!) : null;
  const casket = params.get("trail_casket");
  const guardian = params.get("trail_guardian");
  const iface = mapIface.get(name);
  const lines = iface ? null : textOf(desc);
  if (!iface && !lines) fail(`${name}: neither words nor a map`);
  const type = typeOf(id, lines, params.has("trail_sextant"), Boolean(iface));
  const text = lines ? plainText(lines) : "";

  const base = { tier, id, obj: objId(name), type, text: lines, ...(iface ? { marks: mapMarks(iface) } : {}) };
  const notes: string[] = [];

  // Whoever holds it in a handler of their own: an npc, or a loc at one square.
  const refs = mentions(name).filter(({ block: b }) => !b.file.startsWith(rel(path.join(TRAIL, "configs"))));
  const talks = refs.filter(({ block: b, at }) => /^opnpc\d$/.test(b.trigger) && new RegExp(`inv_total\\(inv, ${name}\\)`).test(b.lines[at]));
  const searches = refs.filter(({ block: b }) => /^oploc\d$/.test(b.trigger));
  // `riddle_loc_*` labels hold a clue for the loc scripts that call them at one square.
  for (const { block: label } of refs.filter(({ block: b }) => b.trigger === "label" && b.subject.startsWith("riddle_loc_"))) {
    for (const caller of mentions(`@${label.subject}`.slice(1))) {
      if (/^oploc\d$/.test(caller.block.trigger) && !searches.some((s) => s.block === caller.block)) searches.push(caller);
    }
  }

  if (talks.length) {
    const { block: b, at } = talks[0];
    const npc = npcOf(b, at, name, text);
    if (!npc) return null;
    if (!npc.at) notes.push(`The map places no ${npc.name}: they may appear only during a quest.`);
    else if (npc.count > 1 && (npcSpots.get(npc.id) ?? []).some((s) => apart(s, npc.at!) > 24)) notes.push(`${npc.count} of them stand in different places; the map shows the one ${npc.named ? "the clue names" : "the map lists first"}. Any of them may do.`);
    const file = blocks.filter((x) => x.file === b.file).flatMap((x) => x.lines).join("\n");
    const challengeObj = `${name}_challenge`;
    const puzzleObj = `${name}_puzzlebox`;
    const talk = talkLine(npc, b, text);
    const place = npc.at;
    const clue: Clue = { ...base, how: "talk", answer: sentence(talk, place), at: place, near: place ? placeNear([place[0], place[1]]) : null, npc, src: src(b, at) };
    if (word(challengeObj).test(file)) {
      const cp = paramsOf(objs.get(challengeObj));
      const question = textOf(cp.get("trail_desc"));
      const answer = Number(cp.get("trail_challenge_answer"));
      if (!question || !Number.isInteger(answer)) fail(`${challengeObj}: no question or answer`);
      else {
        clue.challenge = { question, answer };
        clue.answer = sentence(talk, place, `answer ${answer}`);
        clue.steps = [
          { text: `${talk}: you are given a challenge scroll.` },
          { text: `Its question: “${plainText(question)}” The answer is ${answer}.` },
          { text: `${talk} again and type ${answer}.` },
        ];
      }
    }
    if (word(puzzleObj).test(file)) {
      clue.puzzle = true;
      clue.answer = sentence(talk, place, "solve the puzzle box and talk again");
      clue.steps = [{ text: `${talk}: you are given a puzzle box.` }, { text: "Open the puzzle box and slide the pieces until the picture is whole." }, { text: `${talk} again with the finished box.` }];
      // The check a keeper makes of the finished box, against the box's own picture.
      const checked = file.match(/~trail_puzzle_complete\((\w+)\)/g)?.map((m) => m.slice("~trail_puzzle_complete(".length, -1)) ?? [];
      const own = paramsOf(objs.get(puzzleObj)).get("trail_puzzle");
      for (const other of checked) {
        if (other !== puzzleObj && paramsOf(objs.get(other)).get("trail_puzzle") !== own) {
          notes.push(`The script checks the finished box against another box’s picture (${other.replace(/^trail_clue_/, "")}), so it may never count as done.`);
        }
      }
    }
    return finish(clue, notes);
  }

  if (searches.length) {
    const { block: b, at } = searches[0];
    const before = b.lines.slice(0, at + 1);
    const sameLine = coordOf(b.lines[at]);
    const square = sameLine ?? [...before].reverse().map(coordOf).find((c) => c !== null) ?? coord;
    if (!square) {
      fail(`${name}: ${src(b, at)} holds it at no square`);
      return null;
    }
    const op = Number(b.trigger.replace("oploc", ""));
    const how = searchLine(square, new Map([[b.subject, op]]), name);
    if (!how) return null;
    const clue: Clue = { ...base, how: "search", answer: sentence(how.line, square, how.then), at: square, near: placeNear([square[0], square[1]]), loc: how.loc, src: src(b, at) };
    const key = keyDrops.get(name);
    if (key) {
      const holder = nearestOf(key.npcs, square);
      const unrolled = key.npcs.filter((n) => !rollers.has(n) && !rollers.has(`_${first(npcs.get(n), "category")}`));
      clue.key = { from: key.from, npcs: [...new Set(key.npcs.map(npcName))], at: holder };
      const one = key.npcs.length === 1 ? key.npcs[0] : null;
      const who = !one ? `any ${key.from.slice(4).replace(/_/g, " ").toLowerCase()}` : proper(npcName(one)) || (npcSpots.get(one)?.length ?? 0) === 1 ? npcName(one) : `a ${npcName(one).toLowerCase()}`;
      clue.answer = sentence(`Kill ${who} for a key, then ${how.line.charAt(0).toLowerCase()}${how.line.slice(1)}`, square, how.then);
      clue.steps = [
        { text: `Kill ${who} while you carry this clue: it drops a key.`, ...(holder ? { at: holder } : {}) },
        { text: `${full(how)} with the key in your pack.`, at: square },
      ];
      if (unrolled.length === key.npcs.length) notes.push("No death script the content has rolls this key, so it may not drop.");
    }
    return finish(clue, notes);
  }

  if (coord && casket) {
    const spot = beside(coord);
    const clue: Clue = {
      ...base,
      how: "dig",
      answer: sentence(spot ? `Dig beside the ${spot}` : "Dig at the marked square", coord),
      at: coord,
      near: placeNear([coord[0], coord[1]]),
      items: params.has("trail_sextant") ? [spade, ...navigation] : [spade],
      src: rel(path.join(SCRIPTS, "general_use/scripts/spade.rs2")),
    };
    if (guardian) {
      clue.guardian = guardianOf(guardian);
      clue.steps = [
        { text: `Dig at the square: a ${clue.guardian.name} (level ${clue.guardian.level}) appears and attacks you.`, at: coord },
        { text: `Kill it, then dig again for the casket.`, at: coord },
      ];
    }
    return finish(clue, notes);
  }

  if (coord && params.has("trail_loc")) {
    const how = searchLine(coord, genericSearch, name);
    if (!how) return null;
    return finish({ ...base, how: "search", answer: sentence(how.line, coord, how.then), at: coord, near: placeNear([coord[0], coord[1]]), loc: how.loc, src: rel(TRAIL) }, notes);
  }

  fail(`${name}: nothing in the scripts answers it`);
  return null;
}

function finish(clue: Clue, notes: string[]): Clue {
  const wild = clue.at ? wildLevel(clue.at) : 0;
  if (wild) clue.wild = wild;
  const note = notes.filter(Boolean).join(" ");
  if (note) clue.note = note;
  return clue;
}

/* --- teleports ---------------------------------------------------------------- */

type Teleport = { name: string; kind: "spell" | "jewellery"; to: Spot; item?: Item; level?: number; members?: boolean; runes?: (Item & { count: number })[]; needs?: string; wild: number };
const teleports: Teleport[] = [];
{
  const spellScript = blocks.filter((b) => b.file.endsWith("skill_magic/scripts/spells/teleport.rs2")).flatMap((b) => b.lines).join("\n");
  const maxWild = Number(spellScript.match(/wilderness_level\(coord\) > (\d+)/)?.[1] ?? 0);
  for (const row of dbrows.values()) {
    const data = row.keys.get("data") ?? [];
    const field = (key: string) => data.find((d) => d.startsWith(`${key},`))?.slice(key.length + 1);
    const to = field("tele_coord");
    const spell = field("spell");
    if (!to || !spell || first(row, "table") !== "magic_spell_table") continue;
    const constant = spell.replace(/^\^/, "");
    const name = constant.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
    const runes = (field("runesrequired") ?? "").split(",");
    const needed: (Item & { count: number })[] = [];
    for (let i = 0; i + 1 < runes.length; i += 2) if (runes[i] !== "null") needed.push({ ...item(runes[i]), count: Number(runes[i + 1]) });
    const needs = spellScript.match(new RegExp(`if\\(\\$spell = \\^${constant} & %\\w+ < \\^\\w+\\) \\{\\s*mes\\("([^"]+)"\\)`))?.[1];
    teleports.push({ name, kind: "spell", to: coordOf(to)!, level: Number(field("levelrequired")), members: field("members") === "true", runes: needed, ...(needs ? { needs } : {}), wild: maxWild });
  }
  if (teleports.length === 0) fail("no teleport spells");

  // Jewellery that teleports when rubbed: its places, in the order it offers them, and where each lands.
  const jewellery = path.join(SCRIPTS, "general/scripts/enchanted_jewellry");
  for (const file of walk(jewellery, ".rs2")) {
    const source = readFileSync(file, "utf8");
    const subject = source.match(/^\[opheld4,(\w+)\]/m)?.[1];
    const choice = source.match(/~p_choice\d(_header)?\(([^\n]*)\);/);
    const lands = [...source.matchAll(/~player_teleport_normal\(([^\n]*)\);/g)].map((m) => coordOf(m[1]));
    if (!subject || !choice || lands.length === 0) continue;
    const words = [...choice[2].matchAll(/"([^"]*)"/g)].map((m) => m[1]);
    if (choice[1]) words.pop();
    const places = words.filter((w) => w !== "Nowhere.");
    if (places.length !== lands.length || lands.some((l) => !l)) {
      fail(`${rel(file)}: ${places.length} places and ${lands.length} landings`);
      continue;
    }
    // The fullest of the jewellery the handler is for: a category's first item, or the item itself.
    const objName_ = subject.startsWith("_") ? [...objs.values()].find((o) => first(o, "category") === subject.slice(1))?.name : subject;
    if (!objName_) {
      fail(`${rel(file)}: no item for ${subject}`);
      continue;
    }
    const jewel = item(objName_);
    const wild = Number(source.match(/wilderness_level\(coord\) > (\d+)/)?.[1] ?? 0);
    places.forEach((place, i) => teleports.push({ name: `${jewel.name.replace(/\(\d\)$/, "")}: ${place.replace(/\.$/, "")}`, kind: "jewellery", to: lands[i]!, item: jewel, wild }));
  }
}
const SURFACE = (s: Spot) => s[0] >= 2048 && s[0] < 3648 && fold(s[1]) >= 2624 && fold(s[1]) < 4032;
/** A teleport near enough to a clue to count as the way there. */
const TELE_REACH = 64;
function nearestTeleport(at: Spot): { tele: Teleport; d: number } | null {
  if (!SURFACE(at)) return null;
  let best: { tele: Teleport; d: number } | null = null;
  for (const tele of teleports) {
    if (!SURFACE(tele.to)) continue;
    const d = apart(tele.to, at);
    if (!best || d < best.d) best = { tele, d };
  }
  return best && best.d <= TELE_REACH ? best : null;
}

/* --- rewards ------------------------------------------------------------------- */

/** One roll's choice: an item (or several at once), or a further table. */
type Reward = { n: number; d: number; items?: (Item & { lo: number; hi: number })[]; table?: string; of?: Reward[] };

function procBody(name: string): string[] {
  const b = blocks.find((x) => x.trigger === "proc" && x.subject === name);
  if (!b) {
    fail(`no proc ${name}`);
    return [];
  }
  return b.lines.slice(1);
}

/** `calc(50 + random(151))` is 50 to 200; a plain number is itself. */
function countOf(text: string): [number, number] | null {
  const range = text.match(/^calc\((\d+) \+ random\((\d+)\)\)$/);
  if (range) return [Number(range[1]), Number(range[1]) + Number(range[2]) - 1];
  return /^\d+$/.test(text) ? [Number(text), Number(text)] : null;
}

/** What one case of a reward switch gives. */
function caseOf(statements: string, where: string): Omit<Reward, "n" | "d"> {
  const items: (Item & { lo: number; hi: number })[] = [];
  let table: Reward[] | undefined;
  let label: string | undefined;
  for (const m of statements.matchAll(/inv_add\(trail_rewardinv, ([^;]+)\);|~(\w+);|return \((\w+), (\d+)\);/g)) {
    if (m[3]) {
      items.push({ ...item(m[3]), lo: Number(m[4]), hi: Number(m[4]) });
      continue;
    }
    const call = m[2] ?? m[1].match(/^~(\w+)$/)?.[1];
    if (call) {
      label = call;
      table = tableOf(procBody(call), call);
      continue;
    }
    const [obj, count] = m[1].split(/, (.+)/);
    const range = countOf(count ?? "");
    if (!range) fail(`${where}: cannot read "${m[1]}"`);
    else items.push({ ...item(obj), lo: range[0], hi: range[1] });
  }
  if (!items.length && !table) fail(`${where}: a case gives nothing: ${statements.trim()}`);
  return table ? { table: label, of: table } : { items };
}

/** A reward proc: a switch on `random(n)`, or an if on `random(n)` that switches again in each branch. */
function tableOf(lines: string[], where: string): Reward[] {
  const body = lines.join("\n");
  const pick = body.match(/random\((\d+)\)/);
  if (!pick) {
    fail(`${where}: no random()`);
    return [];
  }
  const d = Number(pick[1]);
  const branches = [...body.matchAll(/if ?\(\$rand = (\d+)\) \{([\s\S]*?)\n\}(?= else|\s*$)/g)];
  if (branches.length && !/switch_int \(\$random\)/.test(body.slice(0, branches[0].index))) {
    // A branch's comment names it: `// junk table`.
    return branches.map((b) => ({ n: 1, d, table: b[0].match(/\/\/ *([\w ]+)/)?.[1].trim() ?? where, of: tableOf(b[2].split("\n"), `${where} branch ${b[1]}`) }));
  }
  const cases = [...body.matchAll(/case (\d+) :([\s\S]*?)(?=\n\s*case \d+ :|\n\s*\}\s*$|\n\}\s*$)/g)];
  if (cases.length !== d) fail(`${where}: ${cases.length} cases for random(${d})`);
  return cases.map((c) => ({ n: 1, d, ...caseOf(c[2], where) }));
}

type Casket = { rolls: [number, number]; rare: [number, number]; common: Reward[]; rares: Reward[]; src: string };
function casketOf(tier: Tier): Casket | null {
  const proc = blocks.find((b) => b.trigger === "proc" && b.subject === `trail_clue_${tier}_reward`);
  if (!proc) {
    fail(`no trail_clue_${tier}_reward`);
    return null;
  }
  const body = proc.lines.join("\n");
  const rolls = body.match(/def_int \$rolls = calc\((\d+) \+ random\((\d+)\)\);/);
  const rare = body.match(/if\(random\((\d+)\) = 0\) \{\s*\$rare = calc\(\$rare \+ 1\);\s*gosub\((\w+)\);\s*\} else \{\s*gosub\((\w+)\);/);
  if (!rolls || !rare) {
    fail(`trail_clue_${tier}_reward: cannot read its rolls`);
    return null;
  }
  return {
    rolls: [Number(rolls[1]), Number(rolls[1]) + Number(rolls[2]) - 1],
    rare: [1, Number(rare[1])],
    common: tableOf(procBody(rare[3]), rare[3]),
    rares: tableOf(procBody(rare[2]), rare[2]),
    src: src(proc),
  };
}

/* --- who drops them -------------------------------------------------------------- */

type DropRaw = { content: string; monsters: { id: string; kinds: { rows: [string | number, number, number, number, number, string?][] }[] }[] };
const drops = JSON.parse(readFileSync("lib/drops/drops.json", "utf8")) as DropRaw;
const calcNpcs = new Map((JSON.parse(readFileSync("lib/calc/npcs.json", "utf8")) as { id: string; name: string; level: number }[]).map((n) => [n.id, n]));
function droppers(tier: Tier): { id: string; name: string; level: number; n: number; d: number }[] {
  const out: { id: string; name: string; level: number; n: number; d: number }[] = [];
  for (const m of drops.monsters) {
    const row = m.kinds[0]?.rows.find((r) => r[0] === `clue:${tier}`);
    const npc = calcNpcs.get(m.id);
    if (row && npc) out.push({ id: m.id, name: npc.name, level: npc.level, n: row[3], d: row[4] });
  }
  return out.sort((a, b) => b.n / b.d - a.n / a.d || a.name.localeCompare(b.name) || a.level - b.level);
}

/* --- the tiers ------------------------------------------------------------------- */

const sha = execFileSync("git", ["-C", CONTENT, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
if (drops.content !== sha) console.warn(`drops.json was read from Content ${drops.content.slice(0, 9)}, this is ${sha.slice(0, 9)}: run calculators:update too`);

const tiers = TIERS.map((tier) => {
  const list = enums.get(`trail_${tier}_enum`);
  if (!list) fail(`no trail_${tier}_enum`);
  const names = (list?.keys.get("val") ?? []).map((v) => v.split(",")[1]);
  const clues = names.flatMap((n) => readClue(tier, n) ?? []);
  for (const clue of clues) {
    const near = clue.at ? nearestTeleport(clue.at) : null;
    if (near) clue.tele = { name: near.tele.name, d: near.d };
  }
  // The scrolls of the tier the list never hands out.
  const unused = [...objs.keys()].filter((o) => new RegExp(`^trail_clue_${tier}_[a-z]+\\d+$`).test(o) && !names.includes(o)).map((o) => o.slice(`trail_clue_${tier}_`.length));
  // The teleports that are the nearest way to the most of its clues.
  const served = new Map<string, number>();
  for (const clue of clues) if (clue.tele) served.set(clue.tele.name, (served.get(clue.tele.name) ?? 0) + 1);
  const tele = [...served]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => {
      const t = teleports.find((x) => x.name === name)!;
      const rest: Partial<typeof t> = { ...t };
      delete rest.to;
      return { ...rest, clues: count };
    });
  const steps = Number(constants.get(`trail_${tier}_maxsteps`));
  if (!Number.isInteger(steps)) fail(`no ^trail_${tier}_maxsteps`);
  return {
    tier,
    scroll: objIds.get(names[0]) ?? null,
    casketIcon: (() => {
      const c = [...objs.values()].find((o) => first(o, "category") === `trail_casket_${tier}`);
      return c ? (objIds.get(c.name) ?? null) : null;
    })(),
    steps,
    clues,
    unused,
    droppers: droppers(tier),
    casket: casketOf(tier),
    teleports: tele,
    guardians: [...new Map(clues.flatMap((c) => (c.guardian ? [[c.guardian.name, c.guardian] as const] : []))).values()],
  };
});

/* --- the sextant, watch and chart ---------------------------------------------- */

/** Who hands out each of the three, in the order the professor sends you, from their scripts. */
const givers: { npc: NpcAt; gives: Item; src: string }[] = [];
for (const obj of ["trail_sextant", "trail_watch", "trail_chart"]) {
  const giving = blocks.find((b) => /^(opnpc1|label)$/.test(b.trigger) && b.lines.some((l) => new RegExp(`inv_add\\(inv, ${obj}, 1\\)`).test(l)) && !b.file.includes("_test"));
  if (!giving) {
    fail(`nobody gives ${obj}`);
    continue;
  }
  const opener = giving.trigger === "opnpc1" ? giving : blocks.find((b) => b.file === giving.file && b.trigger === "opnpc1");
  if (!opener) {
    fail(`${obj}: no npc for ${src(giving)}`);
    continue;
  }
  const id = opener.subject;
  const spots = npcSpots.get(id) ?? [];
  givers.push({ npc: { id, name: npcName(id), level: npcLevel(id), at: spots[0] ?? null, count: spots.length }, gives: item(obj), src: src(giving) });
}
const order = ["trail_sextant", "trail_watch", "trail_chart"].map((o) => objIds.get(o));
givers.sort((a, b) => order.indexOf(a.gives.id) - order.indexOf(b.gives.id));
const professorTopic = blocks.some((b) => b.lines.some((l) => l.includes('"Talk about Treasure Trails."'))) ? "Talk about Treasure Trails." : null;
if (!professorTopic) fail("the professor's Treasure Trails option is gone");

/* --- what the rules say ---------------------------------------------------------- */

const dropProc = blocks.find((b) => b.trigger === "proc" && b.subject === "trail_easycluedrop")?.lines.join("\n") ?? "";
const spadeScript = readFileSync(path.join(SCRIPTS, "general_use/scripts/spade.rs2"), "utf8");
const rules = {
  /** How far from a dig square the spade still finds the casket. */
  digReach: Number(spadeScript.match(/distance\(coord, \$trail_coord\) <= (\d+)/)?.[1] ?? NaN),
  members: /map_members = \^false/.test(dropProc),
  oneAtATime: /~trail_hasclue_all = true/.test(dropProc),
  emotes: mentions("emote").some(({ block: b }) => b.file.startsWith(rel(TRAIL))),
};
if (!Number.isInteger(rules.digReach)) fail("cannot read how near a dig must be");
if (!rules.members || !rules.oneAtATime) fail("the clue drop no longer reads as members-only, one at a time");

if (problems.length) {
  for (const p of problems) console.error(p);
  throw new Error(`${problems.length} problems reading the treasure trails`);
}

const out = { content: sha, rules, navigation: { topic: professorTopic, givers }, tiers };
writeFileSync("lib/clues/clues.json", `${JSON.stringify(out)}\n`);
for (const t of tiers) {
  const byType = new Map<string, number>();
  for (const c of t.clues) byType.set(c.type, (byType.get(c.type) ?? 0) + 1);
  console.log(`${t.tier}: ${t.clues.length} clues (${[...byType].map(([k, n]) => `${n} ${k}`).join(", ")}), ${t.droppers.length} droppers, ${t.teleports.length} teleports${t.unused.length ? `, unused: ${t.unused.join(" ")}` : ""}`);
}
