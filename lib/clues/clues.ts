import { mapHref } from "@/lib/map/areas";
import { normal } from "@/lib/play/match";

import table from "./clues.json";

/**
 * The treasure trails, behind `/clues` and the Clue scrolls tool.
 *
 * `clues.json` is written by `npm run clues:update` (`scripts/clues.ts`)
 * from the game's own scripts: each tier's list of clues, each scroll's
 * words, and the handler that answers it (the spade at a square, a search at
 * a loc, an npc who holds it), with where that is from the map files. The
 * rewards are read from each tier's reward procs, and who drops each tier
 * from the drop tables.
 *
 * Pure: no database, no React.
 */

export const CLUE_TIERS = ["easy", "medium", "hard"] as const;
export type ClueTier = (typeof CLUE_TIERS)[number];

export type Spot = readonly [number, number, number];

/** An item; `base` is the item itself when this is its banknote. */
export type ClueItem = { readonly id: number; readonly name: string; readonly base?: number };

export type ClueType = "direct" | "riddle" | "anagram" | "coordinate" | "map";

export type Clue = {
  readonly tier: ClueTier;
  /** The scroll's debugname without its tier: `simple001`, `sextant014`. */
  readonly id: string;
  /** The scroll's object id. */
  readonly obj: number;
  readonly type: ClueType;
  /** The scroll's lines as the game breaks them, colour tags (`@or2@`) and all; null for a map. */
  readonly text: readonly string[] | null;
  /** The steps written on a map clue (`2W`, `4S`). */
  readonly marks?: readonly string[];
  readonly how: "dig" | "search" | "talk";
  /** What to do, in one line. */
  readonly answer: string;
  /** The answer step by step, when it takes more than one. */
  readonly steps?: readonly { readonly text: string; readonly at?: Spot }[];
  readonly at: Spot | null;
  /** The nearest place the world map names ("near Lumbridge"), or null. */
  readonly near: string | null;
  /** Its wilderness level, when it is in the wilderness. */
  readonly wild?: number;
  readonly npc?: { readonly id: string; readonly name: string; readonly level: number; readonly at: Spot | null; readonly count: number };
  readonly loc?: string;
  readonly challenge?: { readonly question: readonly string[]; readonly answer: number };
  readonly puzzle?: boolean;
  readonly key?: { readonly from: string; readonly npcs: readonly string[]; readonly at: Spot | null };
  readonly guardian?: { readonly name: string; readonly level: number };
  /** What the answer needs with you: a spade, and the sextant, watch and chart for a coordinate. */
  readonly items?: readonly ClueItem[];
  readonly tele?: { readonly name: string; readonly d: number };
  /** The script that answers it, as `scripts/…rs2:line`. */
  readonly src: string;
  /** What the scripts leave uncertain. */
  readonly note?: string;
};

/** One choice of a roll, `n` in `d`: items given together, or a further table to roll on. */
export type Reward = {
  readonly n: number;
  readonly d: number;
  readonly items?: readonly (ClueItem & { readonly lo: number; readonly hi: number })[];
  readonly table?: string;
  readonly of?: readonly Reward[];
};

export type Teleport = {
  readonly name: string;
  readonly kind: "spell" | "jewellery";
  readonly item?: ClueItem;
  readonly level?: number;
  readonly members?: boolean;
  readonly runes?: readonly (ClueItem & { readonly count: number })[];
  /** What the spell asks before it works: the script's own words. */
  readonly needs?: string;
  /** The deepest wilderness level it works from. */
  readonly wild: number;
  /** How many of the tier's clues it is the nearest teleport to. */
  readonly clues: number;
};

export type Dropper = { readonly id: string; readonly name: string; readonly level: number; readonly n: number; readonly d: number };

export type Tier = {
  readonly tier: ClueTier;
  /** A scroll of the tier and its casket, for pictures. */
  readonly scroll: number | null;
  readonly casketIcon: number | null;
  /** The most clues a trail of the tier runs to. */
  readonly steps: number;
  readonly clues: readonly Clue[];
  /** Scrolls of the tier the game never hands out. */
  readonly unused: readonly string[];
  readonly droppers: readonly Dropper[];
  readonly casket: {
    readonly rolls: readonly [number, number];
    /** The chance of each roll being on the rare table. */
    readonly rare: readonly [number, number];
    readonly common: readonly Reward[];
    readonly rares: readonly Reward[];
    readonly src: string;
  };
  readonly teleports: readonly Teleport[];
  readonly guardians: readonly { readonly name: string; readonly level: number }[];
};

type Giver = { readonly npc: { readonly id: string; readonly name: string; readonly at: Spot | null }; readonly gives: ClueItem; readonly src: string };
type Raw = {
  content: string;
  rules: { digReach: number; members: boolean; oneAtATime: boolean; emotes: boolean };
  navigation: { topic: string; givers: Giver[] };
  tiers: Tier[];
};
const RAW = table as unknown as Raw;

/** The content commit the trails were read from. */
export const CONTENT_SHA: string = RAW.content;
export const TIERS: readonly Tier[] = RAW.tiers;
export const RULES = RAW.rules;
/** Who hands out the sextant, the watch and the chart, in the order the professor sends you. */
export const NAVIGATION = RAW.navigation;
export const ALL_CLUES: readonly Clue[] = TIERS.flatMap((t) => t.clues);

export const tierByName = (tier: string): Tier | null => TIERS.find((t) => t.tier === tier) ?? null;
export function clueById(tier: string, id: string): Clue | null {
  return tierByName(tier)?.clues.find((c) => c.id === id) ?? null;
}

export const TIER_NAMES: Readonly<Record<ClueTier, string>> = { easy: "Easy", medium: "Medium", hard: "Hard" };

export const TYPE_NAMES: Readonly<Record<ClueType, { readonly one: string; readonly many: string; readonly about: string }>> = {
  direct: { one: "Plain", many: "Plain clues", about: "Say where to go, in so many words." },
  riddle: { one: "Riddle", many: "Riddles", about: "Hint at a place or a person." },
  anagram: { one: "Anagram", many: "Anagrams", about: "The letters of someone’s name, jumbled." },
  coordinate: { one: "Coordinates", many: "Coordinates", about: "Degrees and minutes from the Observatory: a sextant, watch and chart find the square." },
  map: { one: "Map", many: "Maps", about: "A drawn piece of the world, with an X to find." },
};
export const TYPE_ORDER: readonly ClueType[] = ["direct", "riddle", "anagram", "map", "coordinate"];

/* --- addresses ------------------------------------------------------------- */

export const cluesHref = (q = "") => (q.trim() ? `/clues?q=${encodeURIComponent(q.trim())}` : "/clues");
export const tierHref = (tier: ClueTier) => `/clues/${tier}`;
export const clueHref = (c: Pick<Clue, "tier" | "id">) => `/clues/${c.tier}/${c.id}`;

/** The map at a square, the square marked as a route's one stop. */
export function clueMapHref([x, z, level]: Spot): string {
  return mapHref({ at: { x, z, zoom: 8 }, stops: [{ x, z, level }] });
}

/** The script on GitHub at the commit the trails were read from. */
export function scriptLink(src: string): string {
  const [, file, line] = /^(.*?)(?::(\d+))?$/.exec(src)!;
  return `https://github.com/Zanaris-rs/Content/blob/${CONTENT_SHA}/${encodeURI(file)}${line ? `#L${line}` : ""}`;
}

/* --- words ----------------------------------------------------------------- */

/** The client's colour tags a scroll's words use, as the game draws them. */
const COLOURS: Readonly<Record<string, string>> = {
  red: "#ff0000",
  gre: "#00ff00",
  blu: "#0000ff",
  yel: "#ffff00",
  cya: "#00ffff",
  mag: "#ff00ff",
  whi: "#ffffff",
  bla: "#000000",
  lre: "#ff9040",
  dre: "#800000",
  dbl: "#000080",
  or1: "#ffb000",
  or2: "#ff7000",
  or3: "#ff3000",
  gr1: "#c0ff00",
  gr2: "#80ff00",
  gr3: "#40ff00",
};

/**
 * A line of a scroll as runs of one colour: `@or2@` starts orange, `@bla@`
 * goes back to black. A tag the client has no colour for is left out, the
 * colour carrying on.
 */
export function scrollRuns(line: string): { text: string; colour: string | null }[] {
  const runs: { text: string; colour: string | null }[] = [];
  let colour: string | null = null;
  for (const part of line.split(/(@\w{3}@)/)) {
    const tag = part.match(/^@(\w{3})@$/);
    if (tag) {
      colour = COLOURS[tag[1]] ?? colour;
      continue;
    }
    if (part) runs.push({ text: part, colour: colour === "#000000" ? null : colour });
  }
  return runs;
}

/** A scroll's words as one line, without its tags. */
export function plainText(lines: readonly string[]): string {
  return lines
    .map((l) => l.replace(/@\w{3}@/g, ""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** What to call a clue in a list: its first words, or where a map leads. */
export function clueLabel(c: Clue, max = 64): string {
  if (!c.text) return `A map${c.near ? `, ${c.near}` : ""}`;
  const text = plainText(c.text.filter((l) => l.trim() !== ""));
  const anagram = text.match(/who to speak to next: (.*)$/);
  const words = anagram ? `Anagram: ${anagram[1]}` : text;
  return words.length > max ? `${words.slice(0, max - 1).replace(/\s+\S*$/, "")}…` : words;
}

const FLOORS = ["", "first floor", "second floor", "top floor"];

/** "Near Lumbridge, first floor", or the square's numbers when nothing is named near. */
export function spotText([x, z, level]: Spot, near: string | null): string {
  const place = near ? near[0].toUpperCase() + near.slice(1) : `At ${x}, ${z}`;
  return level > 0 ? `${place}, ${FLOORS[level]}` : place;
}

/** A chance as "1/84", or "Always". */
export function chanceText(n: number, d: number): string {
  if (n >= d) return "Always";
  if (n === 1 || Number.isInteger(d / n)) return `1/${(d / n).toLocaleString("en-GB")}`;
  // 255/16,384 reads better as about 1/64.
  return `about 1/${Math.round(d / n).toLocaleString("en-GB")}`;
}

/** Each monster once, at its best chance: the drop tables list a monster per level. */
export function droppersByName(tier: Tier): Dropper[] {
  const seen = new Set<string>();
  return tier.droppers.filter((d) => !seen.has(d.name) && seen.add(d.name));
}

export function countText(lo: number, hi: number): string {
  const n = (v: number) => v.toLocaleString("en-GB");
  return lo === hi ? n(lo) : `${n(lo)}–${n(hi)}`;
}

/** The item a link should name: the item itself for a banknote. */
export const itemOf = (i: ClueItem) => i.base ?? i.id;

/* --- what to bring ----------------------------------------------------------- */

export type Bring = {
  /** Items to carry, each with why, most clues first. */
  readonly items: readonly { readonly item: ClueItem; readonly why: string; readonly clues: number }[];
  /** Teleports that are the nearest way to the most clues. */
  readonly teleports: readonly Teleport[];
  /** What you may have to fight. */
  readonly fights: readonly string[];
  /** How many clues are in the wilderness, and the deepest. */
  readonly wild: { readonly count: number; readonly deepest: number };
};

/** A tier's load-out, worked out from what its clues ask for. */
export function bringFor(tier: Tier): Bring {
  const carried = new Map<number, { item: ClueItem; clues: number; coordinate: number }>();
  for (const clue of tier.clues) {
    for (const item of clue.items ?? []) {
      const had = carried.get(item.id) ?? { item, clues: 0, coordinate: 0 };
      had.clues += 1;
      if (clue.type === "coordinate") had.coordinate += 1;
      carried.set(item.id, had);
    }
  }
  const items = [...carried.values()]
    .sort((a, b) => b.clues - a.clues)
    .map(({ item, clues, coordinate }) => ({
      item,
      clues,
      why: coordinate === clues ? `for the ${clues} coordinate clues` : `${clues} of the ${tier.clues.length} clues are dug up`,
    }));
  const fights: string[] = [];
  for (const g of tier.guardians) {
    const count = tier.clues.filter((c) => c.guardian?.name === g.name).length;
    fights.push(`A ${g.name} (level ${g.level}) at ${count} dig ${count === 1 ? "spot" : "spots"}`);
  }
  const keys = tier.clues.filter((c) => c.key);
  if (keys.length) fights.push(`${keys.length} riddles need a key killed for: ${[...new Set(keys.map((c) => c.key!.from.replace(/^any /, "").replace(/_/g, " ").toLowerCase()))].join(", ")}`);
  const wild = tier.clues.filter((c) => c.wild);
  return { items, teleports: tier.teleports, fights, wild: { count: wild.length, deepest: Math.max(0, ...wild.map((c) => c.wild!)) } };
}

/* --- finding a clue ---------------------------------------------------------- */

/** Numbers match without their leading zeros: "05" and "5". */
const number = (word: string) => (/^\d+$/.test(word) ? String(Number(word)) : word);

type Indexed = { clue: Clue; words: string[]; phrase: string };
let index: Indexed[] | null = null;

function indexed(): Indexed[] {
  index ??= ALL_CLUES.map((clue) => {
    const text = clue.text ? plainText(clue.text) : "";
    const parts = [
      text,
      clue.challenge ? plainText(clue.challenge.question) : "",
      clue.npc?.name ?? "",
      clue.loc ?? "",
      clue.near ?? "",
      clue.answer,
      clue.type === "map" ? "map" : "",
      clue.key?.npcs.join(" ") ?? "",
    ];
    // An anagram's letters run together too, as someone might type them.
    const anagram = text.match(/who to speak to next: (.*)$/)?.[1];
    if (anagram) parts.push(anagram.replace(/\s+/g, ""));
    const phrase = normal(text).split(" ").map(number).join(" ");
    const words = [...new Set(normal(parts.join(" ")).split(" ").map(number))];
    return { clue, words, phrase };
  });
  return index;
}

/**
 * The clues whose words answer `typed`: every word typed starts a word of the
 * clue, and every number typed is one of its numbers (its scroll, its challenge, who or what answers it, where). Clues that
 * hold the words as typed, in order, come first, then those with more whole
 * words.
 */
export function searchClues(typed: string, max = 20): Clue[] {
  const q = normal(typed).split(" ").filter(Boolean).map(number);
  if (q.length === 0 || q.join("").length < 2) return [];
  const phrase = q.join(" ");
  const hits: { clue: Clue; score: number }[] = [];
  for (const { clue, words, phrase: text } of indexed()) {
    let whole = 0;
    const all = q.every((w) => {
      if (words.includes(w)) return (whole += 1);
      // A number is whole: "5" minutes is not "58".
      return !/^\d+$/.test(w) && words.some((x) => x.startsWith(w));
    });
    if (!all) continue;
    hits.push({ clue, score: (text.includes(phrase) ? 100 : 0) + whole });
  }
  return hits
    .sort((a, b) => b.score - a.score || CLUE_TIERS.indexOf(a.clue.tier) - CLUE_TIERS.indexOf(b.clue.tier))
    .slice(0, max)
    .map((h) => h.clue);
}

/** A tier's clues by type, in the order the pages list them. */
export function byType(tier: Tier): { type: ClueType; clues: Clue[] }[] {
  return TYPE_ORDER.flatMap((type) => {
    const clues = tier.clues.filter((c) => c.type === type);
    return clues.length ? [{ type, clues }] : [];
  });
}
