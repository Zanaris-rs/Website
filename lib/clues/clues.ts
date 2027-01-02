import { mapHref, pinHref } from "@/lib/map/areas";
import { spotText, type Spot } from "@/lib/map/spots";

import table from "./clues.json";

/**
 * Treasure trails, behind `/clues` and the Clues tool.
 *
 * `clues.json` is written by `npm run clues:update` (`scripts/clues.ts`) from
 * the game's own trail scripts (every clue, where it is, what it needs, what
 * drops it, what the casket holds) and from `content/clues/guide.json`, the
 * hand-written answers and load-outs. The map pictures under
 * `public/img/clues/maps/` are drawn by `npm run clues:maps`.
 *
 * Pure: no database, no React.
 */

export type { Spot } from "@/lib/map/spots";

export type TierId = "easy" | "medium" | "hard";

export type ClueKind = "map" | "search" | "dig" | "talk" | "coords" | "locked" | "anagram" | "riddle";

export type Teleport = {
  readonly id: string;
  readonly name: string;
  readonly kind: "spell" | "jewellery" | "tree" | "glider";
  readonly at: Spot;
  readonly needs?: string;
  readonly level?: number;
  readonly obj?: number;
};

export type Clue = {
  readonly id: string;
  readonly tier: TierId;
  readonly kind: ClueKind;
  /** What finishes it: dig at the spot, search the thing there, or talk to someone. */
  readonly how: "dig" | "search" | "talk";
  /** The scroll's own words, a line each. Empty for a map. */
  readonly lines: readonly string[];
  /** The map picture's name under `/img/clues/maps/`. */
  readonly map?: string;
  readonly answer?: string;
  readonly tip?: string;
  readonly at?: Spot;
  readonly who?: string;
  readonly thing?: string;
  readonly sextant?: boolean;
  readonly guardian?: { readonly name: string; readonly level: number; readonly npc: string };
  readonly key?: { readonly who: string; readonly calc?: string; readonly at?: Spot };
  readonly quest?: { readonly id: string; readonly name: string };
  readonly challenge?: { readonly question: string; readonly answer: number | string };
  readonly puzzle?: boolean;
  readonly wilderness?: number;
  /** The nearest ways there, by teleport id, with the squares left to walk. */
  readonly teleports?: readonly { readonly id: string; readonly d: number }[];
  readonly src: string;
};

export type LoadoutItem = { readonly id: number; readonly name: string; readonly count: number; readonly note?: string };

export type Tier = {
  readonly tier: TierId;
  readonly count: number;
  /** The fewest and most clues a trail of this tier can run to. */
  readonly length: readonly [number, number];
  /** The fewest and most items a casket rolls. */
  readonly rolls: readonly [number, number];
  /** One roll in this many is on the rare table. */
  readonly rare: number;
  readonly rareItems: readonly { readonly id: number; readonly name: string }[];
  /** The monsters that drop this tier's clue, with the chance, by drop-table id. */
  readonly droppers: readonly { readonly id: string; readonly name: string; readonly level: number; readonly n: number; readonly d: number }[];
  /** How many of this tier's clues each teleport is the nearest way to. */
  readonly bestTeleports: readonly { readonly id: string; readonly n: number }[];
  readonly summary: string;
  readonly groups: readonly { readonly title: string; readonly note?: string; readonly items: readonly LoadoutItem[] }[];
  readonly tips: readonly string[];
};

export type SextantStep = { readonly who: string; readonly text: string; readonly at: Spot };

type Raw = {
  content: string;
  teleports: Teleport[];
  sextant: SextantStep[];
  tiers: Tier[];
  clues: Clue[];
};

const RAW = table as unknown as Raw;

export const CONTENT_SHA: string = RAW.content;
export const CLUES: readonly Clue[] = RAW.clues;
export const TIERS: readonly Tier[] = RAW.tiers;
export const SEXTANT_STEPS: readonly SextantStep[] = RAW.sextant;
export const TELEPORTS: ReadonlyMap<string, Teleport> = new Map(RAW.teleports.map((t) => [t.id, t]));
export const TIER_IDS: readonly TierId[] = ["easy", "medium", "hard"];

export const TIER_NAMES: Record<TierId, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };

/** The kinds in the order a tier's page lists them, with what each is called there. */
export const KINDS: readonly { readonly kind: ClueKind; readonly name: string; readonly plural: string }[] = [
  { kind: "map", name: "Map", plural: "Maps" },
  { kind: "coords", name: "Coordinates", plural: "Coordinates" },
  { kind: "riddle", name: "Riddle", plural: "Riddles" },
  { kind: "locked", name: "Locked chest", plural: "Locked chests" },
  { kind: "anagram", name: "Anagram", plural: "Anagrams" },
  { kind: "talk", name: "Speak to", plural: "Speak to" },
  { kind: "search", name: "Search", plural: "Searches" },
  { kind: "dig", name: "Dig", plural: "Digs" },
];

export function kindName(kind: ClueKind): string {
  return KINDS.find((k) => k.kind === kind)!.name;
}

export function isTier(id: string): id is TierId {
  return (TIER_IDS as readonly string[]).includes(id);
}

export function tierById(id: string): Tier | null {
  return TIERS.find((t) => t.tier === id) ?? null;
}

export function clueById(id: string): Clue | null {
  return CLUES.find((c) => c.id === id) ?? null;
}

export function cluesOf(tier: TierId): Clue[] {
  return CLUES.filter((c) => c.tier === tier);
}

/** The kinds a tier has, in `KINDS` order, with how many of each. */
export function kindsOf(tier: TierId): { kind: ClueKind; plural: string; n: number }[] {
  const clues = cluesOf(tier);
  return KINDS.map((k) => ({ kind: k.kind, plural: k.plural, n: clues.filter((c) => c.kind === k.kind).length })).filter((k) => k.n > 0);
}

export type ClueFilter = { readonly query: string; readonly kind: ClueKind | "" };

export function parseClueFilter(params: Record<string, string | string[] | undefined>): ClueFilter {
  const one = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };
  const kind = one("kind");
  return {
    query: one("q").trim().slice(0, 64),
    kind: KINDS.some((k) => k.kind === kind) ? (kind as ClueKind) : "",
  };
}

/** `/clues`, or one tier's page, with the filter in the address. */
export function cluesHref(tier: TierId | null, f: Partial<ClueFilter> = {}): string {
  const params = new URLSearchParams();
  if (f.query) params.set("q", f.query);
  if (f.kind) params.set("kind", f.kind);
  const text = params.toString();
  return `${tier ? `/clues/${tier}` : "/clues"}${text ? `?${text}` : ""}`;
}

/** One clue's own page. */
export function clueHref(c: Pick<Clue, "id" | "tier">): string {
  return `/clues/${c.tier}/${c.id}`;
}

const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function haystack(c: Clue): string {
  return fold([c.lines.join(" "), c.answer ?? "", c.tip ?? "", c.who ?? "", c.thing ?? "", c.key?.who ?? "", c.quest?.name ?? "", kindName(c.kind), c.at ? spotText(c.at) : ""].join(" "));
}

const HAY = new Map(CLUES.map((c) => [c.id, haystack(c)]));

/**
 * The clues whose scroll, answer, person or place has every word of the
 * query, in the game's own order; a tier narrows it, and so does a kind.
 * Type a line of the scroll ("fountain", "22 degrees") or a place.
 */
export function searchClues(tier: TierId | null, f: ClueFilter): Clue[] {
  const words = fold(f.query).split(" ").filter(Boolean);
  return CLUES.filter((c) => (!tier || c.tier === tier) && (!f.kind || c.kind === f.kind) && words.every((w) => HAY.get(c.id)!.includes(w)));
}

/** The map with a pin on the spot. */
export function clueMapHref(at: Spot): string {
  return pinHref(at[0], at[1], at[2]);
}

/** The map with the walk from a teleport to the spot worked out. */
export function routeHref(from: Spot, to: Spot): string {
  return mapHref({ stops: [{ x: from[0], z: from[1], level: from[2] }, { x: to[0], z: to[1], level: to[2] }] });
}

/** Whether a teleport still works where a clue is: spells and most jewellery stop past level 20, a glory past 30. */
export function worksAt(t: Teleport, wilderness: number | undefined): boolean {
  if (!wilderness) return true;
  return wilderness <= (t.id.startsWith("glory") ? 30 : 20);
}

/** What the Wilderness level means for getting out again once the clue is done. */
export function wildText(level: number): string {
  const lose = "Players can attack you here; die and you keep only your three most valuable items, none if you are skulled.";
  if (level <= 20) return `Level ${level}. ${lose} Teleports still work this shallow.`;
  if (level <= 30) return `Level ${level}. ${lose} Only an amulet of glory teleports out from here; spells, the games necklace and the ring of dueling need you back at level 20.`;
  return `Level ${level}. ${lose} No teleport works this deep: walk south to level 30 for a glory, or 20 for anything else.`;
}

/** "1/128", or "3/128" when the numerator does not divide out. */
export function chanceText(n: number, d: number): string {
  return d % n === 0 ? `1/${d / n}` : `${n}/${d}`;
}

/** "5", or "5–7". */
export function rangeText([lo, hi]: readonly [number, number]): string {
  return lo === hi ? String(lo) : `${lo}–${hi}`;
}

/**
 * How long a full run lasts, in seconds, carrying `kg`. The engine takes
 * 67 + 67 × kg ÷ 64 from 10,000 every tick you run, counting weight from
 * nothing to 64 kg, so weight below nothing is no help: boots of lightness
 * only matter while you carry something. A tick is 0.6 seconds.
 */
export function runSeconds(kg: number): number {
  const w = Math.min(64, Math.max(0, kg));
  return Math.floor(10_000 / (67 + (67 * w) / 64)) * 0.6;
}

/** What the scroll's reader should look for at the spot, in a few words. */
export function doText(c: Clue): string {
  if (c.how === "dig") return c.sextant ? "Dig with the sextant, watch and chart" : "Dig here";
  if (c.how === "search") return c.thing ? `Search the ${c.thing.toLowerCase()}` : "Search here";
  return c.who ? `Talk to ${c.who}` : "Talk to them";
}

/** The trail script on GitHub at the checked commit. */
export function sourceHref(src: string): string {
  return `https://github.com/Zanaris-rs/Content/blob/${CONTENT_SHA}/${encodeURI(src)}`;
}
