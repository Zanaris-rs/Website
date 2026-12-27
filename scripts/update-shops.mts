/**
 * `npm run shops:update` — rebuild `lib/shops/shops.json`, the table behind
 * /shops: every shop the game can open, who keeps it, where they stand, its
 * multipliers and every line of its stock.
 *
 *   npm run shops:update
 *   CONTENT_DIR=../Content ENGINE_DIR=../Engine-TS npm run shops:update
 *
 * Both default to the sibling checkouts (`../Content`, `../Engine-TS`), which
 * is where a workspace puts them. Re-run after a content bump and commit the
 * result; a page render never reads the content repo.
 *
 * --- where each fact comes from ------------------------------------------
 *
 * - **Stock** is the shop's `.inv` config: `stockN=obj,count,rate`, plus
 *   `size`, `scope`, `restock`, `allstock` (a general store: buys anything)
 *   and `stackall`. A line without a rate packs as rate 0
 *   (`tools/pack/config/codecs/inv.ts`), which never restocks.
 * - **Who opens it, and on what terms**: an NPC whose config carries
 *   `param=owned_shop,<inv>` opens it through `~openshop_activenpc`, reading
 *   `shop_buy_multiplier`, `shop_sell_multiplier`, `shop_delta` and
 *   `shop_title` from the same config (defaults in
 *   `shop/configs/shopkeeper.param`). A handful of scripts call
 *   `~openshop(inv, buy, sell, delta, "title")` directly instead; the NPC
 *   behind each call is found by walking back from the call to the `[opnpcN]`
 *   trigger that reaches it. A shop can have both, with different numbers —
 *   the page lists every opener and says when they disagree.
 * - **Where** is the shopkeeper's static spawn: the `==== NPC ====` section of
 *   each `maps/mX_Z.jm2`, lines of `level localX localZ: npcId`, with the id
 *   resolved through `pack/npc.pack`. Free or members is whether that tile is
 *   in `maps/free2play.csv` (8x8 zones, as `GameMap.loadCsvMap` reads them).
 *   The area name is the folder the NPC's config lives in.
 * - **Items** are the `.obj` configs: `name`, `cost` (the engine defaults a
 *   missing cost to 1, `ObjType.cost`, so that is what a shop charges from —
 *   the file records whether the line was there) and `members`. Ids come from
 *   `pack/obj.pack`, for the item icons.
 *
 * Every `*.inv`, `*.npc` and `*.obj` under `scripts/` is read, `_unpack/`
 * included: the packer reads those folders too (`tools/pack/config/Configs.ts`
 * only exempts them from its folder-name check), and two of Mort'ton's stores
 * live there.
 *
 * --- the formula is checked, not copied ----------------------------------
 *
 * `lib/shops/price.ts` reimplements `calc_shop_value`. Rather than trust that
 * the two still agree, this script finds the lines it depends on in the
 * content and engine sources and stops if any has changed. Their line numbers
 * go into the JSON, so /shops/about can point at them.
 */

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const CONTENT = path.resolve(process.env.CONTENT_DIR ?? "../Content");
const ENGINE = path.resolve(process.env.ENGINE_DIR ?? "../Engine-TS");
const OUT = path.resolve(process.env.OUT ?? "lib/shops/shops.json");
const SCRIPTS = path.join(CONTENT, "scripts");

/* --- small helpers --- */

function walk(dir: string, ext: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, ext, found);
    else if (entry.name.endsWith(ext)) found.push(full);
  }
  return found.sort();
}

/** A path inside the content repo, from its root: never an absolute one. */
const rel = (file: string) => path.relative(CONTENT, file).split(path.sep).join("/");

type Block = { file: string; line: number; kv: [string, string][] };

/** Every `[name]` block of every config with this extension. Comments are `//`. */
function configs(ext: string): Map<string, Block> {
  const out = new Map<string, Block>();
  for (const file of walk(SCRIPTS, ext)) {
    let current: Block | null = null;
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((raw, index) => {
        const cut = raw.indexOf("//");
        const line = (cut < 0 ? raw : raw.slice(0, cut)).trim();
        if (!line) return;
        if (line.startsWith("[")) {
          current = { file: rel(file), line: index + 1, kv: [] };
          out.set(line.slice(1, line.indexOf("]")), current);
        } else if (current && line.includes("=")) {
          const at = line.indexOf("=");
          current.kv.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
        }
      });
  }
  return out;
}

const first = (block: Block | undefined, key: string): string | undefined =>
  block?.kv.find(([k]) => k === key)?.[1];

function params(block: Block): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of block.kv) {
    if (k !== "param") continue;
    const at = v.indexOf(",");
    out.set(v.slice(0, at).trim(), v.slice(at + 1).trim());
  }
  return out;
}

function packIds(file: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const line of readFileSync(path.join(CONTENT, "pack", file), "utf8").split("\n")) {
    const match = /^(\d+)=(\S+)$/.exec(line.trim());
    if (match) out.set(match[2], Number(match[1]));
  }
  return out;
}

function gitHead(dir: string): string {
  return execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
}

/* --- the formula guard --- */

type Ref = { repo: "Content" | "Engine-TS"; path: string; line: number; text: string };

function findLine(repo: Ref["repo"], file: string, needle: string): Ref {
  const root = repo === "Content" ? CONTENT : ENGINE;
  const lines = readFileSync(path.join(root, file), "utf8").split("\n");
  const index = lines.findIndex((line) => line.includes(needle));
  if (index < 0) {
    console.error(`error: ${repo}/${file} no longer contains:\n  ${needle}`);
    console.error("The shop arithmetic changed upstream; update lib/shops/price.ts to match, then this check.");
    process.exit(1);
  }
  return { repo, path: file, line: index + 1, text: lines[index].trim() };
}

const SHOP = "scripts/shop/scripts/shop.rs2";
const WORLD = "src/engine/World.ts";
const refs = {
  shift: findLine("Content", SHOP, "min(1000, max(-5000, calc($int3 * $shophaggle)))"),
  floor: findLine("Content", SHOP, "max(100, calc($shopbuy - $int5))"),
  scale: findLine("Content", SHOP, "scale($int5, 1000, $base_cost)"),
  overflow: findLine("Content", SHOP, "$int4 = 2000000000;"),
  priceMod: findLine("Content", SHOP, "[proc,price_mod]"),
  buying: findLine("Content", SHOP, "[proc,adjusted_item_cost_buying]"),
  buyFloor: findLine("Content", SHOP, "if($value < 1)"),
  selling: findLine("Content", SHOP, "[proc,adjusted_item_cost_selling]"),
  buyLoop: findLine("Content", SHOP, "[label,buy_item]"),
  sellLoop: findLine("Content", SHOP, "[label,sell_item]"),
  canSell: findLine("Content", SHOP, "[proc,can_sell_obj]"),
  openNpc: findLine("Content", SHOP, "[proc,openshop_activenpc]"),
  openScript: findLine("Content", SHOP, "[proc,openshop]"),
  trade: findLine("Content", SHOP, "[opnpc3,_shop_keeper]"),
  scaleOp: findLine("Engine-TS", "src/engine/script/handlers/NumberOps.ts", "state.pushInt((a * c) / b);"),
  stockrate: findLine("Engine-TS", WORLD, "private static readonly INV_STOCKRATE: number = 100;"),
  restockUp: findLine("Engine-TS", WORLD, "if (item.count < invType.stockcount[index] && tick % invType.stockrate[index] === 0) {"),
  restockDown: findLine("Engine-TS", WORLD, "if (item.count > invType.stockcount[index] && tick % invType.stockrate[index] === 0) {"),
  restockOther: findLine("Engine-TS", WORLD, "if (invType.allstock && !invType.stockcount[index] && tick % World.INV_STOCKRATE === 0) {"),
  keepSlot: findLine("Engine-TS", "src/engine/Inventory.ts", "if (curItem.count == 0 && !stockObj) {"),
  rateDefault: findLine("Engine-TS", "tools/pack/config/codecs/inv.ts", "server.p4(typeof rate !== 'undefined' ? rate : 0);"),
};

/* --- read the content --- */

const objs = configs(".obj");
const npcs = configs(".npc");
const invs = configs(".inv");
const objIds = packIds("obj.pack");
const npcNames = new Map([...packIds("npc.pack")].map(([name, id]) => [id, name]));

type Spawn = { x: number; z: number; level: number; f2p: boolean };
const spawns = new Map<string, Spawn[]>();

const f2p = new Set<string>();
for (const line of readFileSync(path.join(CONTENT, "maps", "free2play.csv"), "utf8").split("\n")) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("//")) continue;
  const [level, mx, mz, lx, lz] = trimmed.split("_").map(Number);
  f2p.add(`${level}_${(mx * 64 + lx) >> 3}_${(mz * 64 + lz) >> 3}`);
}

for (const file of readdirSync(path.join(CONTENT, "maps"))) {
  const square = /^m(\d+)_(\d+)\.jm2$/.exec(file);
  if (!square) continue;
  const mx = Number(square[1]);
  const mz = Number(square[2]);
  let section = "";
  for (const line of readFileSync(path.join(CONTENT, "maps", file), "utf8").split("\n")) {
    if (line.startsWith("====")) {
      section = line.replace(/=/g, "").trim();
      continue;
    }
    if (section !== "NPC") continue;
    const match = /^(\d+) (\d+) (\d+): (\d+)/.exec(line);
    if (!match) continue;
    const [level, lx, lz, id] = match.slice(1).map(Number);
    const name = npcNames.get(id);
    if (!name) continue;
    const x = mx * 64 + lx;
    const z = mz * 64 + lz;
    if (!spawns.has(name)) spawns.set(name, []);
    spawns.get(name)!.push({ x, z, level, f2p: f2p.has(`${level}_${x >> 3}_${z >> 3}`) });
  }
}
for (const list of spawns.values()) list.sort((a, b) => a.x - b.x || a.z - b.z);

/** The folder a config sits in, as a place: `areas/area_varrock` -> "varrock". */
function folderOf(file: string): string {
  const parts = file.split("/");
  const group = parts[1];
  const folder = parts[2] ?? "";
  const name = folder.replace(/^(area|areas|quest|game|skill)_/, "").replace(/_/g, " ");
  if (group === "areas") return name;
  if (group === "quests") return `quest: ${name}`;
  if (group === "minigames") return `minigame: ${name}`;
  return `${group}: ${name}`;
}

/* --- scripts: explicit ~openshop calls, and which NPC reaches each --- */

const rs2 = walk(SCRIPTS, ".rs2");
const callers = new Map<string, Set<string>>();
type Call = { inv: string; buy: number; sell: number; delta: number; title: string; trigger: string | null; src: string };
const calls: Call[] = [];
const gates = new Map<string, "members" | "free">();

for (const file of rs2) {
  const text = readFileSync(file, "utf8");
  let trigger: string | null = null;
  text.split("\n").forEach((raw, index) => {
    const header = /^\[([a-z0-9_]+),([a-z0-9_]+)\]/.exec(raw);
    if (header) {
      trigger = `${header[1]},${header[2]}`;
      return;
    }
    for (const match of raw.matchAll(/[@~]([a-z0-9_]+)/g)) {
      if (!trigger) continue;
      if (!callers.has(match[1])) callers.set(match[1], new Set());
      callers.get(match[1])!.add(trigger);
    }
    const call = /~openshop\((\w+),\s*(\d+),\s*(\d+),\s*(\d+),\s*"([^"]*)"\)/.exec(raw);
    if (call) {
      calls.push({
        inv: call[1],
        buy: Number(call[2]),
        sell: Number(call[3]),
        delta: Number(call[4]),
        title: call[5],
        trigger,
        src: `${rel(file)}:${index + 1}`,
      });
    }
  });
  // Zaff, Rommik and Dommik pick their stock by world type.
  for (const gate of text.matchAll(/if\s*\(map_members\s*=\s*\^true\)\s*\{\s*~openshop\((\w+)[^}]*\}\s*else\s*\{\s*~openshop\((\w+)/g)) {
    gates.set(gate[1], "members");
    gates.set(gate[2], "free");
  }
}

/** The NPCs (or `loc:` objects) whose op triggers reach a label or proc. */
function reachers(trigger: string | null, depth = 0): Set<string> {
  const out = new Set<string>();
  if (!trigger || depth > 4) return out;
  const [kind, name] = trigger.split(",");
  if (kind.startsWith("opnpc")) return out.add(name);
  if (kind.startsWith("oploc")) return out.add(`loc:${name}`);
  for (const caller of callers.get(name) ?? []) for (const who of reachers(caller, depth + 1)) out.add(who);
  return out;
}

/* --- build the shops --- */

type Opener = {
  npc: string | null;
  name: string | null;
  loc: string | null;
  how: "npc" | "script";
  buy: number;
  sell: number;
  delta: number;
  title: string;
  src: string;
  area: string | null;
  spawns: Spawn[];
};

type StockLine = {
  obj: string;
  id: number | null;
  name: string;
  cost: number;
  costDeclared: boolean;
  members: boolean;
  count: number;
  rate: number;
};

type Shop = {
  slug: string;
  inv: string;
  title: string;
  general: boolean;
  members: boolean | null;
  membersInferred: boolean;
  worldGate: "members" | "free" | null;
  buy: number;
  sell: number;
  delta: number;
  size: number;
  scope: string;
  restock: boolean;
  stackall: boolean;
  src: string;
  openers: Opener[];
  stock: StockLine[];
};

const DEFAULTS = { buy: 60, sell: 100, delta: 10, title: "Shop." };
const openers = new Map<string, Opener[]>();
const add = (inv: string, opener: Opener) => {
  if (!openers.has(inv)) openers.set(inv, []);
  openers.get(inv)!.push(opener);
};

const npcName = (npc: string) => first(npcs.get(npc), "name") ?? npc;
const npcArea = (npc: string) => (npcs.has(npc) ? folderOf(npcs.get(npc)!.file) : null);

for (const [npc, block] of npcs) {
  const p = params(block);
  const inv = p.get("owned_shop");
  if (!inv) continue;
  add(inv, {
    npc,
    name: npcName(npc),
    loc: null,
    how: "npc",
    buy: Number(p.get("shop_buy_multiplier") ?? DEFAULTS.buy),
    sell: Number(p.get("shop_sell_multiplier") ?? DEFAULTS.sell),
    delta: Number(p.get("shop_delta") ?? DEFAULTS.delta),
    title: p.get("shop_title") ?? DEFAULTS.title,
    src: `${block.file}:${block.line}`,
    area: npcArea(npc),
    spawns: spawns.get(npc) ?? [],
  });
}

for (const call of calls) {
  const who = [...reachers(call.trigger)].sort();
  for (const one of who.length ? who : [null]) {
    const loc = one?.startsWith("loc:") ? one.slice(4) : null;
    const npc = one && !loc ? one : null;
    add(call.inv, {
      npc,
      name: npc ? npcName(npc) : null,
      loc,
      how: "script",
      buy: call.buy,
      sell: call.sell,
      delta: call.delta,
      title: call.title,
      src: call.src,
      area: npc ? npcArea(npc) : null,
      spawns: npc ? spawns.get(npc) ?? [] : [],
    });
  }
}

const shops: Shop[] = [];
for (const [inv, list] of openers) {
  const block = invs.get(inv);
  if (!block) {
    console.error(`error: ${list[0].src} opens "${inv}", which no .inv defines`);
    process.exit(1);
  }
  // An NPC's own params first: that is the Trade option and most dialogues.
  list.sort((a, b) => (a.how === b.how ? 0 : a.how === "npc" ? -1 : 1));
  const lead = list[0];

  const stock: StockLine[] = block.kv
    .filter(([k]) => /^stock\d+$/.test(k))
    .map(([k, v]) => ({ slot: Number(k.slice(5)), parts: v.split(",").map((s) => s.trim()) }))
    .sort((a, b) => a.slot - b.slot)
    .map(({ parts }) => {
      const obj = objs.get(parts[0]);
      if (!obj) {
        console.error(`error: ${block.file}:${block.line} stocks "${parts[0]}", which no .obj defines`);
        process.exit(1);
      }
      const cost = first(obj, "cost");
      return {
        obj: parts[0],
        id: objIds.get(parts[0]) ?? null,
        name: first(obj, "name") ?? parts[0],
        cost: cost === undefined ? 1 : Number(cost),
        costDeclared: cost !== undefined,
        members: first(obj, "members") === "yes",
        count: Number(parts[1]),
        rate: parts.length > 2 ? Number(parts[2]) : 0,
      };
    });

  const tiles = list.flatMap((o) => o.spawns);
  const gate = gates.get(inv) ?? null;
  let members: boolean | null = gate ? gate === "members" : tiles.length ? !tiles.some((t) => t.f2p) : null;
  let membersInferred = false;
  // Razmire has no static spawn (his stores are reached mid-quest); quest
  // content is members content.
  if (members === null && list.some((o) => o.area?.startsWith("quest:"))) {
    members = true;
    membersInferred = true;
  }

  shops.push({
    slug: inv.replace(/_/g, "-"),
    inv,
    title: lead.title,
    general: first(block, "allstock") === "yes",
    members,
    membersInferred,
    worldGate: gate,
    buy: lead.buy,
    sell: lead.sell,
    delta: lead.delta,
    size: Number(first(block, "size") ?? 1),
    scope: first(block, "scope") ?? "temp",
    restock: first(block, "restock") === "yes",
    stackall: first(block, "stackall") === "yes",
    src: `${block.file}:${block.line}`,
    openers: list,
    stock,
  });
}
shops.sort((a, b) => a.title.localeCompare(b.title) || a.inv.localeCompare(b.inv));

const slugs = new Set(shops.map((shop) => shop.slug));
if (slugs.size !== shops.length) {
  console.error("error: two shops share a slug");
  process.exit(1);
}

/** Stocked, restocking inventories nobody opens: listed, not counted. */
const orphans = [...invs]
  .filter(([name, block]) => !openers.has(name) && first(block, "restock") === "yes" && block.kv.some(([k]) => /^stock\d+$/.test(k)))
  .map(([inv, block]) => ({ inv, src: `${block.file}:${block.line}` }));

/* --- write --- */

const data = {
  sources: {
    content: gitHead(CONTENT),
    engine: gitHead(ENGINE),
  },
  stockrate: Number(/= (\d+);/.exec(refs.stockrate.text)![1]),
  refs: Object.fromEntries(Object.entries(refs).map(([key, ref]) => [key, { repo: ref.repo, path: ref.path, line: ref.line }])),
  shops,
  orphans,
};

/**
 * Two-space JSON with every stock line and spawn on one line of its own: a
 * content bump then reads as a diff of the lines that moved, rather than as
 * eight lines of braces per item.
 */
function serialise(value: unknown, indent = ""): string {
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    const inner = indent + "  ";
    const flat = value.every((item) => typeof item !== "object" || item === null || !Object.values(item).some((v) => typeof v === "object" && v !== null));
    return `[\n${value.map((item) => inner + (flat ? JSON.stringify(item) : serialise(item, inner))).join(",\n")}\n${indent}]`;
  }
  if (value && typeof value === "object") {
    const inner = indent + "  ";
    const entries = Object.entries(value).map(([k, v]) => `${inner}${JSON.stringify(k)}: ${serialise(v, inner)}`);
    return `{\n${entries.join(",\n")}\n${indent}}`;
  }
  return JSON.stringify(value);
}

writeFileSync(OUT, serialise(data) + "\n");

const lines = shops.reduce((sum, shop) => sum + shop.stock.length, 0);
const items = new Set(shops.flatMap((shop) => shop.stock.map((line) => line.obj))).size;
console.log(`content:          ${data.sources.content}`);
console.log(`engine:           ${data.sources.engine}`);
console.log(`shops:            ${shops.length} (${shops.filter((s) => s.general).length} general)`);
console.log(`stock lines:      ${lines}`);
console.log(`distinct items:   ${items}`);
console.log(`no static spawn:  ${shops.filter((s) => !s.openers.some((o) => o.spawns.length)).map((s) => s.inv).join(", ") || "none"}`);
console.log(`openers disagree: ${shops.filter((s) => new Set(s.openers.map((o) => `${o.buy}/${o.sell}/${o.delta}`)).size > 1).map((s) => s.inv).join(", ") || "none"}`);
console.log(`unopened invs:    ${orphans.map((o) => o.inv).join(", ") || "none"}`);
console.log(`wrote ${path.relative(process.cwd(), OUT)}`);
