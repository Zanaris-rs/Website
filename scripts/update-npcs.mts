/**
 * `npm run npcs:update` — rebuild `lib/npcs/npcs.json`: everyone the map
 * files stand in the world when the server starts, and where.
 *
 *   CONTENT_DIR=../Content npm run npcs:update
 *
 * A spawn is a line in the `==== NPC ====` section of a map file
 * (`maps/m<X>_<Z>.jm2`, read by `scripts/worldnav/configs.ts`'s `placed`),
 * the npc being the line in `pack/npc.pack`. Its name, combat level and
 * options come from its `[debugname]` block in a `*.npc` config. The level is
 * `vislevel`, read as the combat calculator and the drop tables read it
 * (`scripts/calculators.ts`), so a monster's drop table id is its name and
 * level, the same slug. An npc with no name is left out: the game shows
 * nothing for it either.
 *
 * Only where they start: an npc that wanders goes where its script takes it.
 * One no map file places is found in the scripts instead (`lib/npcs/spawned`):
 * where a script spawns it, or where the npc stands that changes into it. A
 * quest's npc found in neither (spawned beside the player, wherever they
 * are) stands where its guide step says, marked `how: "guide"`.
 *
 * Each npc also carries what the site has on them, so the map can link there
 * without loading those tables: their drop table (`lib/calc/npcs.json`, whose
 * ids the drop tables share), the shops they keep (`lib/shops/shops.json`)
 * and the quests whose guides name them (`lib/quests/quests.json`), with each
 * quest's start. Run it after `quests:update`, `shops:update` and
 * `calculators:update`. Re-run after a content bump and commit the result; it
 * holds no timestamp.
 */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { scriptSpawns, type How } from "../lib/npcs/spawned";
import { first, paramsOf, placed, readBlocks, walk } from "./worldnav/configs";

const CONTENT = path.resolve(process.env.CONTENT_DIR ?? "../Content");
const OUT = process.env.OUT ?? "lib/npcs/npcs.json";

const npcs = readBlocks(path.join(CONTENT, "scripts"), ".npc");
const json = <T,>(file: string) => JSON.parse(readFileSync(file, "utf8")) as T;

type Spot = [number, number, number];
type Guide = { id: string; name: string; members: boolean; start?: { at: Spot | null; npc?: string }; steps?: { title: string; at?: Spot; npc?: string }[] };
const guides = json<{ quests: Guide[] }>("lib/quests/quests.json").quests;
const calc = new Set(json<{ id: string }[]>("lib/calc/npcs.json").map((n) => n.id));
type Shop = { slug: string; title: string; openers: { npc: string | null }[] };
const shops = json<{ shops: Shop[] }>("lib/shops/shops.json").shops;

/** The drop tables' id for a monster: its name and level (scripts/calculators.ts). */
const slug = (name: string, level: number) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${level}`;

type Npc = {
  id: string;
  name: string;
  level: number;
  ops: string[];
  at: Spot[];
  /** Its drop table's id, when it has one. */
  drop?: string;
  shops?: { slug: string; title: string }[];
  /** The quests whose guides name it; `start` when it starts one. */
  quests?: { id: string; start?: true }[];
  /** For one no map file places: how it comes to be there, and who changes into it. */
  how?: How | "guide";
  from?: string;
};
const found = new Map<string, Npc>();
let spawns = 0;
let nameless = 0;

for (const p of placed(CONTENT)) {
  if (p.kind !== "npc") continue;
  const block = npcs.get(p.name);
  const name = first(block, "name");
  if (!name) {
    nameless++;
    continue;
  }
  let npc = found.get(p.name);
  if (!npc) {
    const ops = [1, 2, 3, 4, 5].map((n) => first(block, `op${n}`)).filter((op): op is string => !!op && op !== "hide");
    npc = { id: p.name, name, level: Number(first(block, "vislevel")) || 0, ops, at: [] };
    found.set(p.name, npc);
  }
  npc.at.push([p.x, p.z, p.level]);
  spawns++;
}

const npcOf = (id: string): Npc | null => {
  const block = npcs.get(id);
  const name = first(block, "name");
  if (!name) return null;
  const ops = [1, 2, 3, 4, 5].map((n) => first(block, `op${n}`)).filter((op): op is string => !!op && op !== "hide");
  return { id, name, level: Number(first(block, "vislevel")) || 0, ops, at: [] };
};

// Those the scripts bring: where they spawn them, or where who changes into them stands.
const locs = new Map<string, [number, number, number][]>();
for (const p of placed(CONTENT)) if (p.kind === "loc") locs.set(p.name, [...(locs.get(p.name) ?? []), [p.x, p.z, p.level]]);
const next: [string, string][] = [];
for (const [id, block] of npcs) {
  const to = paramsOf(block).get("next_npc_type");
  if (to) next.push([id, to]);
}
const rs2 = [...walk(path.join(CONTENT, "scripts"), ".rs2")].filter((f) => !f.includes("/_test/")).map((f) => readFileSync(f, "utf8"));
const turned = scriptSpawns(
  rs2,
  (kind, id) => (kind === "npc" ? (found.get(id)?.at ?? []) : (locs.get(id) ?? [])),
  next,
  (id) => !found.has(id) && !!first(npcs.get(id), "name"),
  (id) => first(npcs.get(id), "name"),
);
let scripted = 0;
for (const [id, t] of turned) {
  const npc = npcOf(id)!;
  found.set(id, { ...npc, at: t.at.map((s) => [...s] as Spot), how: t.how, ...(t.from && t.from !== npc.name ? { from: t.from } : {}) });
  scripted++;
}

// A quest's npc still nowhere: where its guide says to find it.
let guided = 0;
for (const q of guides) {
  for (const [id, at] of [[q.start?.npc, q.start?.at] as const, ...(q.steps ?? []).map((s) => [s.npc, s.at] as const)]) {
    if (!id || !at) continue;
    let npc = found.get(id);
    if (npc && npc.how !== "guide") continue;
    if (!npc) {
      const made = npcOf(id);
      if (!made) continue;
      npc = { ...made, how: "guide" };
      found.set(id, npc);
      guided++;
    }
    if (!npc.at.some((s) => s[0] === at[0] && s[1] === at[1] && s[2] === at[2])) npc.at.push([...at] as Spot);
  }
}

for (const npc of found.values()) {
  const drop = slug(npc.name, npc.level);
  if (npc.ops.includes("Attack") && calc.has(drop)) npc.drop = drop;
  const kept = shops.filter((shop) => shop.openers.some((o) => o.npc === npc.id)).map((shop) => ({ slug: shop.slug, title: shop.title }));
  if (kept.length) npc.shops = kept;
  const named = guides.flatMap((q) => {
    const starts = q.start?.npc === npc.id;
    return starts || q.steps?.some((step) => step.npc === npc.id) ? [{ id: q.id, ...(starts ? { start: true as const } : {}) }] : [];
  });
  if (named.length) npc.quests = named;
}
const unknown = guides.flatMap((q) => [q.start?.npc, ...(q.steps ?? []).map((s) => s.npc)].filter((id): id is string => !!id && !found.has(id)).map((id) => `${q.id}: ${id}`));
if (unknown.length) console.warn(`named by a guide but found nowhere: ${[...new Set(unknown)].join(", ")}`);

/** Each quest's start, for the map's quest marks, and where each of its steps happens, by number. */
const quests = guides.map((q) => ({
  id: q.id,
  name: q.name,
  members: q.members,
  at: q.start?.at ?? null,
  ...(q.start?.npc ? { npc: q.start.npc } : {}),
  steps: (q.steps ?? []).flatMap((step, i) => (step.at ? [{ n: i + 1, title: step.title, at: step.at }] : [])),
}));

const list = [...found.values()].sort((a, b) => a.name.localeCompare(b.name) || a.level - b.level || a.id.localeCompare(b.id));
for (const npc of list) npc.at.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);

const sha = execFileSync("git", ["-C", CONTENT, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
// One npc to a line: a content change shows as a readable diff.
writeFileSync(OUT, `{"content":${JSON.stringify(sha)},"quests":[\n${quests.map((q) => JSON.stringify(q)).join(",\n")}\n],"npcs":[\n${list.map((n) => JSON.stringify(n)).join(",\n")}\n]}\n`);
console.log(`wrote    ${OUT}: ${list.length} npcs, ${spawns} spawns (${nameless} nameless left out), ${scripted} from scripts, ${guided} from guides`);
