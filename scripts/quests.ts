/**
 * The quest guides, read together with the content they describe:
 *
 *   content/quests/<id>.json   each guide, written by hand from the quest's
 *                              scripts: its steps, items, requirements, rewards
 *   content/quests/stories/    each quest told as a story, in Markdown, from
 *     <id>.md                  the same dialogue
 *   lib/quests/quests.json     what the site shows: the guides, with each
 *                              quest's name, quest points, members flag and
 *                              order taken from the game, every npc, loc and
 *                              item named in a guide checked against the
 *                              content and turned into a map spot or an icon
 *
 * Beside each item a guide lists goes its address (`slug`) and the quickest
 * way to get it (`get`), from the shop, drop and spawn tables the site
 * already ships (`lib/items/ways.ts`), so a guide can say "3 gp · Rising Sun
 * Inn, Falador" without the browser loading those tables. Re-run this after
 * any of them is regenerated.
 *
 * A guide names things by their content debugnames (`"npc": "cook"`,
 * `"obj": "bucket_milk"`), so a renamed or missing one fails here rather than
 * showing a wrong place on the site.
 *
 * Every line of a step's `dialogue` and every `options` pick must be a line
 * the scripts really say (`quests-sayings.ts`), so a guide cannot put words in
 * a character's mouth. The dialogue and the stories are big, so they are
 * written apart, one file a quest, to `public/quest-text/<id>.json`, and
 * fetched when someone opens them.
 *
 *   npm run quests:update      CONTENT_DIR defaults to ../Content
 *   bun scripts/quests.ts --check   checks the guides and writes nothing
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { marked } from "marked";

import { bestWay, waysOf } from "../lib/items/ways";
import { itemSlug } from "../lib/market/rules";

import { readSayings } from "./quests-sayings";

import { first, placed, readBlocks, readConstants, readPack } from "./worldnav/configs";

const CONTENT = path.resolve(process.env.CONTENT_DIR ?? "../Content");
const SCRIPTS = path.join(CONTENT, "scripts");
const GUIDES = "content/quests";
const STORIES = "content/quests/stories";
const TEXT = "public/quest-text";
const CHECK = process.argv.includes("--check");
/** `--check cook desertrescue`: only those guides' problems. */
const ONLY = CHECK ? process.argv.slice(process.argv.indexOf("--check") + 1) : [];
const sayings = readSayings(SCRIPTS);

const npcs = readBlocks(SCRIPTS, ".npc");
const objs = readBlocks(SCRIPTS, ".obj");
const constants = readConstants(SCRIPTS);
const objIds = new Map(readPack(CONTENT, "obj").map((name, id) => [name, id]));
const npcNames = new Set(readPack(CONTENT, "npc").filter(Boolean));
const locNames = new Set(readPack(CONTENT, "loc").filter(Boolean));
const calcNpcs = JSON.parse(readFileSync("lib/calc/npcs.json", "utf8")) as { id: string; name: string; level: number }[];

const SKILLS = ["attack", "defence", "strength", "hitpoints", "ranged", "prayer", "magic", "cooking", "woodcutting", "fletching", "fishing", "firemaking", "crafting", "smithing", "mining", "herblore", "agility", "thieving", "runecraft"];

/* --- the quest list ------------------------------------------------------- */

/** The quest tab, top to bottom: each line's component, its words and its height. */
type Line = { id: string; name: string; y: number };
const lines: Line[] = [];
{
  let current: Partial<Line> = {};
  const flush = () => {
    if (current.id && current.name !== undefined && current.y !== undefined) lines.push(current as Line);
  };
  for (const raw of readFileSync(path.join(SCRIPTS, "player/interfaces/questlist.if"), "utf8").split("\n")) {
    const head = raw.match(/^\[(\w+)\]/);
    if (head) {
      flush();
      current = { id: head[1] };
    }
    const y = raw.match(/^y=(\d+)/);
    if (y) current.y = Number(y[1]);
    const text = raw.match(/^text=(.*)$/);
    if (text) current.name = text[1].trim();
  }
  flush();
}
lines.sort((a, b) => a.y - b.y);
const membersFrom = lines.find((l) => l.name === "MEMBERS QUESTS:")!.y;

/** Each quest's varp, the value that means done, and its quest points, from `count_questpoints`. */
const counted = new Map<string, { varp: string; done: number; points: number }>();
{
  const source = readFileSync(path.join(SCRIPTS, "general/scripts/quests.rs2"), "utf8");
  const body = source.slice(source.indexOf("[proc,count_questpoints]"));
  const constant = (name: string) => {
    const value = constants.get(name);
    if (value === undefined || !/^\d+$/.test(value)) throw new Error(`no number for ^${name}`);
    return Number(value);
  };
  // `if (%varp = ^x_complete) { $questpoints = add($questpoints, ^x_questpoints); }`. Shield of
  // Arrav tests two gangs' varps; Clock Tower asks a proc and Elemental Workshop a bit, so
  // those two have no plain varp.
  for (const m of body.matchAll(/if \((.+?)\) *\{[^\n]*\n\s*\$questpoints = add\(\$questpoints, *\^(\w+)_questpoints\)/g)) {
    const [, test, key] = m;
    const plain = test.match(/%(\w+) *(?:=|>=) *\^(\w+)/);
    counted.set(key, { varp: plain?.[1] ?? "", done: plain ? constant(plain[2]) : 0, points: constant(`${key}_questpoints`) });
  }
}
/** The questlist component and the constant prefix differ for one quest. */
const KEY_OF: Record<string, string> = { fortress: "blackknight" };

/* --- where things stand --------------------------------------------------- */

const spots = new Map<string, [number, number, number][]>();
for (const p of placed(CONTENT)) {
  const key = `${p.kind}:${p.name}`;
  if (!spots.has(key)) spots.set(key, []);
  spots.get(key)!.push([p.x, p.z, p.level]);
}

/* --- reading a guide ------------------------------------------------------ */

type Place = { npc?: string; loc?: string; at?: [number, number, number] };
/**
 * A step happens at one place (`npc`, `loc` or `at`), at several (`places`:
 * where each thing it needs is found), or `anywhere`: something done from the
 * pack, like joining map pieces. A step with none of these is warned about.
 */
/** One chat box: `by` is the speaker's name, `you` for the player, and missing for a message box. */
type ChatBox = { by?: string; say: string };
/**
 * `warn` is what must not be done, or must be done first, or the step goes wrong: the site shows it
 * in red, before the step's text.
 */
/**
 * `prep` marks a step done before the quest asks for it: fetching what a later step needs, so the
 * walk there is never made twice. Prep steps lead the walkthrough, and each says what it `saves`.
 */
type GuideStep = Place & { title: string; text: string; prep?: boolean; saves?: string; only?: string; warn?: string; options?: string[]; after?: string; dialogue?: ChatBox[]; list?: string[]; stage?: string; shot?: string; shotAlt?: string; places?: (Place & { label: string })[]; anywhere?: boolean };
type Guide = {
  id: string;
  summary: string;
  start: Place & { text: string };
  requirements?: { skills?: { skill: string; level: number; note?: string }[]; quests?: string[]; other?: string[] };
  items?: { obj: string; count?: number; note?: string }[];
  recommended?: string[];
  enemies?: { npc: string; note?: string }[];
  steps: GuideStep[];
  /** Why nothing can be fetched ahead, for a guide with no `prep` step. */
  noPrep?: string;
  rewards: string[];
  notes?: string[];
  sources?: string[];
};

const problems: string[] = [];
/** Each quest's dialogue, step by step (`null` for a step with none), and its story: written apart. */
const dialogues = new Map<string, (ChatBox[] | null)[]>();
const stories = new Map<string, Story>();
const warnings: string[] = [];

/** One spot for a place in a guide, or none; a thing standing in many places gets none unless the guide says which. */
/** The last place a guide named, for choosing between things that stand in several. */
let lastSpot: [number, number, number] | null = null;

type BuiltStep = { title: string; at?: number[]; who?: string; places?: { label: string; at: number[] }[]; shot?: string; shotAlt?: string };

/**
 * Every placed step shows its place from the game. A step at the quest's start reuses the start's
 * picture; any other is found by its spot, `public/img/quests/at/<x>_<z>_<level>.webp`, so steps at
 * the same spot share one. A picture named in the guide (`shot`) wins.
 */
function pictured<S extends BuiltStep>(step: S, start: { at: number[] | null; shot?: string }): S {
  if (step.shot) return step;
  const at = step.at ?? step.places?.[0]?.at;
  if (!at) return step;
  const key = at.join("_");
  const shot = start.shot && start.at?.join("_") === key ? start.shot : existsSync(`public/img/quests/at/${key}.webp`) ? `at/${key}.webp` : null;
  if (!shot) return step;
  const what = step.who ?? (step.at ? null : step.places?.[0]?.label);
  return { ...step, shot, shotAlt: what ? `${what}, seen in the game` : `The place for "${step.title}", seen in the game` };
}

function spotOf(quest: string, place: Place): [number, number, number] | null {
  const spot = spotOfPlace(quest, place);
  if (spot) lastSpot = spot;
  return spot;
}

function spotOfPlace(quest: string, place: Place): [number, number, number] | null {
  if (place.at) {
    const [x, z, level] = place.at;
    if (![x, z, level].every(Number.isInteger) || level < 0 || level > 3) problems.push(`${quest}: bad at ${JSON.stringify(place.at)}`);
    return [x, z, level];
  }
  const kind = place.npc ? "npc" : place.loc ? "loc" : null;
  if (!kind) return null;
  const name = (place.npc ?? place.loc)!;
  if (!(kind === "npc" ? npcNames : locNames).has(name)) {
    problems.push(`${quest}: no ${kind} called ${name}`);
    return null;
  }
  const found = spots.get(`${kind}:${name}`) ?? [];
  if (found.length === 0) {
    warnings.push(`${quest}: the map places no ${kind} ${name}; give "at"`);
    return null;
  }
  if (found.length === 1) return found[0];
  // Several: fine when they stand together (a guard pair, a chest's two halves).
  const [x0, z0] = found[0];
  if (found.every(([x, z]) => Math.abs(x - x0) <= 24 && Math.abs(z - z0) <= 24)) return found[0];
  // Apart: the one nearest the guide's last place, when that is close enough to be the same trip.
  if (lastSpot) {
    const [lx, lz] = lastSpot;
    const fold = (z: number) => (z >= 6400 ? z - 6400 : z);
    const far = ([x, z]: [number, number, number]) => Math.max(Math.abs(x - lx), Math.abs(fold(z) - fold(lz)));
    const best = found.reduce((a, b) => (far(b) < far(a) ? b : a));
    if (far(best) <= 160) return best;
  }
  warnings.push(`${quest}: ${found.length} of ${kind} ${name} stand apart; give "at"`);
  return null;
}

const displayNpc = (name: string) => first(npcs.get(name), "name") ?? name;
const npcLevel = (name: string) => Number(first(npcs.get(name), "vislevel")) || 0;
const slug = (name: string, level: number) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${level}`;
const calcIds = new Set(calcNpcs.map((n) => n.id));

function text(quest: string, where: string, value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    problems.push(`${quest}: ${where} is not text`);
    return "";
  }
  if (/<[a-z/]|\*\*|`/.test(value)) problems.push(`${quest}: ${where} has markup`);
  return value.trim();
}
/** The picks and the dialogue of a step, each line checked against what the scripts say. */
function talk(quest: string, i: number, step: GuideStep): { options?: string[]; after?: string; lines: ChatBox[] | null } {
  const where = `step ${i + 1}`;
  const options = step.options === undefined ? undefined : texts(quest, `${where} options`, step.options);
  for (const o of options ?? []) if (!sayings.has(o)) problems.push(`${quest}: ${where} option is not in the scripts: "${o}"`);
  if (/[“"]/.test(step.text) && /\bpick\b/i.test(step.text)) problems.push(`${quest}: ${where} text still quotes its picks; list them in "options"`);
  const after = step.after === undefined ? undefined : text(quest, `${where} after`, step.after);
  if (step.dialogue === undefined) return { options, after, lines: null };
  if (!Array.isArray(step.dialogue) || step.dialogue.length === 0) {
    problems.push(`${quest}: ${where} dialogue is not a list of lines`);
    return { options, after, lines: null };
  }
  const lines = step.dialogue.map((line, j) => {
    // A chat box is the game's words as they are, asterisks and all; only tags are refused.
    const raw = typeof line?.say === "string" ? line.say.trim() : "";
    if (!raw) problems.push(`${quest}: ${where} dialogue ${j + 1} is not text`);
    if (/<[a-z/]/i.test(raw)) problems.push(`${quest}: ${where} dialogue ${j + 1} has a tag in it`);
    const say = raw;
    if (say && !sayings.has(say)) problems.push(`${quest}: ${where} dialogue ${j + 1} is not in the scripts: "${say}"`);
    if (line?.by !== undefined && (typeof line.by !== "string" || !line.by.trim())) problems.push(`${quest}: ${where} dialogue ${j + 1} has an empty "by"`);
    return line?.by ? { by: line.by.trim(), say } : { say };
  });
  const loose = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const said = new Set(lines.filter((l) => l.by === "you").map((l) => loose(l.say)));
  for (const o of options ?? []) if (!said.has(loose(o))) warnings.push(`${quest}: ${where} pick "${o}" is never said in its dialogue`);
  return { options, after, lines };
}

/** A quest's story: `# Title`, then `## Chapter` sections of Markdown. */
type Story = { title: string; words: number; chapters: { title: string; html: string }[] };
function readStory(quest: string): Story | null {
  const file = path.join(STORIES, `${quest}.md`);
  if (!existsSync(file)) return null;
  const source = readFileSync(file, "utf8").replace(/\r/g, "");
  const title = source.match(/^# (.+)$/m)?.[1].trim();
  if (!title) problems.push(`${quest}: the story has no "# Title"`);
  const parts = source.split(/^## (.+)$/m);
  const chapters: Story["chapters"] = [];
  for (let k = 1; k < parts.length; k += 2) {
    const body = parts[k + 1].trim();
    if (!body) problems.push(`${quest}: story chapter "${parts[k]}" is empty`);
    if (/<[a-z/!]/i.test(body)) problems.push(`${quest}: story chapter "${parts[k]}" has HTML in it`);
    chapters.push({ title: parts[k].trim(), html: (marked.parse(body, { gfm: true, async: false }) as string).trim() });
  }
  if (chapters.length === 0) problems.push(`${quest}: the story has no "## Chapter"`);
  const words = source.split(/\s+/).filter(Boolean).length;
  return { title: title ?? quest, words, chapters };
}

const texts = (quest: string, where: string, value: unknown): string[] => (Array.isArray(value) ? value.map((v, i) => text(quest, `${where}[${i}]`, v)) : value === undefined ? [] : (problems.push(`${quest}: ${where} is not a list`), []));

/* --- the quests ----------------------------------------------------------- */

const files = existsSync(GUIDES) ? readdirSync(GUIDES).filter((f) => f.endsWith(".json")) : [];
const guides = new Map<string, Guide>();
for (const file of files) {
  const id = file.replace(/\.json$/, "");
  try {
    const guide = JSON.parse(readFileSync(path.join(GUIDES, file), "utf8")) as Guide;
    if (guide.id !== id) problems.push(`${file}: id is ${guide.id}`);
    guides.set(id, guide);
  } catch (e) {
    problems.push(`${file}: ${(e as Error).message}`);
  }
}

const questIds = new Set(lines.filter((l) => l.y > 0 && counted.has(KEY_OF[l.id] ?? l.id)).map((l) => l.id));
for (const id of guides.keys()) if (!questIds.has(id)) problems.push(`${id}.json: no such quest in the quest list`);

const quests = lines
  .filter((l) => questIds.has(l.id))
  .map((line) => {
    const facts = counted.get(KEY_OF[line.id] ?? line.id)!;
    const g = guides.get(line.id);
    const base = { id: line.id, name: line.name, members: line.y > membersFrom, points: facts.points, varp: facts.varp, done: facts.done };
    if (!g) {
      warnings.push(`${line.id}: no guide yet`);
      return base;
    }
    const q = line.id;
    lastSpot = null;
    const req = g.requirements ?? {};
    for (const s of req.skills ?? []) if (!SKILLS.includes(s.skill) || !Number.isInteger(s.level) || s.level < 1 || s.level > 99) problems.push(`${q}: bad skill ${JSON.stringify(s)}`);
    for (const other of req.quests ?? []) if (!questIds.has(other)) problems.push(`${q}: needs unknown quest ${other}`);
    if (!Array.isArray(g.steps) || g.steps.length === 0) problems.push(`${q}: no steps`);
    {
      // The walkthrough is the fast route: everything worth fetching ahead comes first.
      const steps = g.steps ?? [];
      const firstQuestStep = steps.findIndex((s) => !s.prep);
      steps.forEach((s, i) => {
        if (s.prep && firstQuestStep !== -1 && i > firstQuestStep) problems.push(`${q}: step ${i + 1} is prep but comes after a quest step; prep steps lead`);
        if (s.prep && !s.saves) problems.push(`${q}: prep step ${i + 1} does not say what it saves`);
        if (!s.prep && s.saves) problems.push(`${q}: step ${i + 1} says what it saves but is not prep`);
      });
      if (firstQuestStep === 0 && !g.noPrep) problems.push(`${q}: no prep step and no "noPrep" saying why nothing is fetched ahead`);
      if (firstQuestStep === -1) problems.push(`${q}: every step is prep`);
      if (g.noPrep && firstQuestStep !== 0) problems.push(`${q}: has prep steps and "noPrep" both`);
    }
    // The start's picture is found by name: `public/img/quests/<id>.webp`.
    // `npc` is the debugname, so the map can find everywhere they stand (lib/npcs).
    const start = { text: text(q, "start.text", g.start?.text), at: spotOf(q, g.start ?? {}), ...(g.start?.npc ? { npc: g.start.npc } : {}), ...(existsSync(`public/img/quests/${q}.webp`) ? { shot: `${q}.webp` } : {}) };
    return {
      ...base,
      summary: text(q, "summary", g.summary),
      start,
      skills: (req.skills ?? []).map((s) => ({ skill: s.skill, level: s.level, ...(s.note ? { note: text(q, "skill note", s.note) } : {}) })),
      quests: req.quests ?? [],
      other: texts(q, "requirements.other", req.other),
      items: (g.items ?? []).map((item) => {
        const id = objIds.get(item.obj);
        if (id === undefined) problems.push(`${q}: no obj called ${item.obj}`);
        // Everyone has coins: they need no way to get them.
        const get = id === undefined || item.obj === "coins" ? null : bestWay(waysOf(id), !base.members);
        return {
          id: id ?? -1,
          name: first(objs.get(item.obj), "name") ?? item.obj,
          ...(id === undefined ? {} : { slug: itemSlug(id) }),
          count: item.count ?? 1,
          ...(item.note ? { note: text(q, `item ${item.obj}`, item.note) } : {}),
          ...(get ? { get } : {}),
        };
      }),
      recommended: texts(q, "recommended", g.recommended),
      enemies: (g.enemies ?? []).map((e) => {
        if (!npcNames.has(e.npc)) problems.push(`${q}: no npc called ${e.npc}`);
        const [name, level] = [displayNpc(e.npc), npcLevel(e.npc)];
        const id = slug(name, level);
        return { name, level, ...(calcIds.has(id) ? { calc: id } : {}), ...(e.note ? { note: text(q, `enemy ${e.npc}`, e.note) } : {}) };
      }),
      steps: (g.steps ?? []).map((step, i) => ({
        title: text(q, `step ${i + 1} title`, step.title),
        text: text(q, `step ${i + 1} text`, step.text),
        ...(step.prep ? { prep: true } : {}),
        ...(step.saves !== undefined ? { saves: text(q, `step ${i + 1} saves`, step.saves) } : {}),
        ...(step.only !== undefined ? { only: text(q, `step ${i + 1} only`, step.only) } : {}),
        ...(step.warn !== undefined ? { warn: text(q, `step ${i + 1} warn`, step.warn) } : {}),
        ...(() => {
          const { options, after, lines } = talk(q, i, step);
          dialogues.set(q, [...(dialogues.get(q) ?? []), lines]);
          return { ...(options?.length ? { options } : {}), ...(after ? { after } : {}), ...(lines ? { talk: lines.length } : {}) };
        })(),
        ...(step.list?.length ? { list: texts(q, `step ${i + 1} list`, step.list) } : {}),
        ...(() => {
          const at = spotOf(q, step);
          return at ? { at, ...(step.npc ? { who: displayNpc(step.npc), npc: step.npc } : {}) } : {};
        })(),
        ...(step.places?.length
          ? {
              places: step.places.flatMap((p, j) => {
                const at = spotOf(q, p);
                if (!at) problems.push(`${q}: step ${i + 1} place ${j + 1} has no spot`);
                return at ? [{ label: text(q, `step ${i + 1} place ${j + 1} label`, p.label), at }] : [];
              }),
            }
          : {}),
        ...(step.anywhere ? { anywhere: true } : {}),
        ...(() => {
          const placed = step.at || step.npc || step.loc || step.places?.length;
          if (step.anywhere && placed) problems.push(`${q}: step ${i + 1} is both anywhere and placed`);
          if (!step.anywhere && !placed) warnings.push(`${q}: step ${i + 1} has no place; give "at", "places" or "anywhere"`);
          return {};
        })(),
        ...(step.stage !== undefined ? { stage: String(step.stage) } : {}),
        // A picture from the game, `public/img/quests/<file>`, taken with 04bot watching the real client.
        ...(step.shot
          ? existsSync(path.join("public/img/quests", step.shot))
            ? { shot: step.shot, shotAlt: text(q, `step ${i + 1} shotAlt`, step.shotAlt) }
            : (problems.push(`${q}: no picture ${step.shot}`), {})
          : {}),
      })).map((step) => pictured(step, start)),
      ...(() => {
        const story = readStory(q);
        if (!story) return {};
        stories.set(q, story);
        return { story: { chapters: story.chapters.length, words: story.words } };
      })(),
      ...(g.noPrep !== undefined ? { noPrep: text(q, "noPrep", g.noPrep) } : {}),
      rewards: texts(q, "rewards", g.rewards),
      notes: texts(q, "notes", g.notes),
      sources: (g.sources ?? []).filter((src) => {
        const ok = existsSync(path.join(CONTENT, src.replace(/:\d+$/, "")));
        if (!ok) warnings.push(`${q}: no source file ${src}`);
        return ok;
      }),
    };
  });

// A placed step shows its place from the game; say which have no picture yet (the test refuses them).
for (const q of quests) {
  ("steps" in q ? q.steps : []).forEach((step, i) => {
    const s = step as BuiltStep;
    const at = s.at ?? s.places?.[0]?.at;
    if (at && !s.shot) warnings.push(`${q.id}: step ${i + 1} "${s.title}" has no picture at ${at.join("_")}`);
  });
}

for (const file of existsSync(STORIES) ? readdirSync(STORIES) : []) {
  if (!file.endsWith(".md") || !guides.has(file.replace(/\.md$/, ""))) problems.push(`stories/${file}: no guide called that`);
}
if (ONLY.length) {
  const mine = (line: string) => ONLY.some((id) => line.startsWith(`${id}:`) || line.startsWith(`${id}.json`) || line.startsWith(`stories/${id}.md`));
  problems.splice(0, problems.length, ...problems.filter(mine));
  warnings.splice(0, warnings.length, ...warnings.filter(mine));
}
for (const w of warnings) console.warn(`warning: ${w}`);
if (problems.length) {
  for (const p of problems) console.error(`error: ${p}`);
  throw new Error(`${problems.length} problems in the quest guides`);
}
if (CHECK) {
  console.log(`checked ${guides.size} guides, ${[...dialogues.values()].flat().filter(Boolean).length} dialogues, ${stories.size} stories; warnings ${warnings.length}`);
  process.exit(0);
}

rmSync(TEXT, { recursive: true, force: true });
mkdirSync(TEXT, { recursive: true });
for (const id of guides.keys()) {
  const steps = dialogues.get(id) ?? [];
  const story = stories.get(id) ?? null;
  if (!story && steps.every((s) => !s)) continue;
  writeFileSync(path.join(TEXT, `${id}.json`), `${JSON.stringify({ steps, story })}\n`);
}

const sha = execFileSync("git", ["-C", CONTENT, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
mkdirSync("lib/quests", { recursive: true });
writeFileSync("lib/quests/quests.json", `{"content":${JSON.stringify(sha)},"quests":[\n${quests.map((q) => JSON.stringify(q)).join(",\n")}\n]}\n`);
console.log(`quests ${quests.length}, with guides ${guides.size}, warnings ${warnings.length}`);
