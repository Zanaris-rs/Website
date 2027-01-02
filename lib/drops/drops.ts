import npcData from "@/lib/calc/npcs.json";
import { itemName } from "@/lib/items/names";
import { MAP_LABELS } from "@/lib/map/labels";

import table from "./drops.json";

/**
 * Every monster's drop table, behind `/drops` and the Drops tool.
 *
 * `drops.json` is written by `npm run calculators:update`
 * (`scripts/calculators.ts`, with the interpreter in `scripts/loot.ts`). It
 * follows each monster's own death script through every roll, so each chance
 * is exact: the fractions are the script's own, not counted from kills. The
 * monsters are the combat calculator's (`lib/calc/npcs.json`), by the same
 * ids, so each tool can link to the other.
 *
 * Pure: no database, no React.
 */

/** The shared tables a drop can come through, by their short names in the data. */
export type Via = "herb" | "gem" | "rare" | "megarare" | "junk" | "tertiary";

/**
 * `n` in `d` of kills drop `lo` to `hi` of the item. A clue scroll is
 * `clue:easy` and so on. `again` counts the piles just like it the same kill
 * has already left: an imp always leaves ashes, and now and then a second pile.
 */
export type Drop = {
  readonly item: number | `clue:${string}`;
  readonly lo: number;
  readonly hi: number;
  readonly n: number;
  readonly d: number;
  readonly via: Via | null;
  readonly again: number;
};

/** One way a monster drops. Faces that look alike can drop apart: a quest's copy, a second form. */
export type Kind = {
  /** How many of it the map places. */
  readonly n: number;
  /** One in the thick of them, when the map places any. */
  readonly at: readonly [number, number] | null;
  /** Its death script, as `scripts/…rs2:line`, or null for none. */
  readonly src: string | null;
  /** The chance of a kill rolling on each shared table at all. */
  readonly tables: Partial<Record<Via, readonly [number, number]>>;
  /** An item's chance of dropping at all, by `String(item)`, where that is not its rows added up. */
  readonly any: Readonly<Record<string, readonly [number, number]>>;
  readonly drops: readonly Drop[];
};

/** What the combat calculator knows of a monster, and how it drops. */
export type Monster = {
  readonly id: string;
  readonly name: string;
  readonly level: number;
  readonly hp: number;
  /** Coins a kill is worth on average, at each item's value; 0 when under one. */
  readonly worth: number;
  /** How many the map places, across every kind. */
  readonly count: number;
  readonly kinds: readonly Kind[];
};

type Row = [number | string, number, number, number, number, (Via | null)?, number?];
type Raw = {
  content: string;
  clues: Record<string, number>;
  monsters: { id: string; kinds: { n: number; at?: [number, number]; src: string | null; tables?: Record<string, [number, number]>; any?: Record<string, [number, number]>; rows: Row[] }[] }[];
};
type NpcRow = { id: string; name: string; level: number; hp: number; loot?: number };

const RAW = table as unknown as Raw;
const NPCS = new Map((npcData as unknown as NpcRow[]).map((n) => [n.id, n]));

/** The content commit the table was read from. */
export const CONTENT_SHA: string = RAW.content;

export const MONSTERS: readonly Monster[] = RAW.monsters.flatMap((m) => {
  const npc = NPCS.get(m.id);
  if (!npc) return [];
  const kinds: Kind[] = m.kinds.map((k) => ({
    n: k.n,
    at: k.at ?? null,
    src: k.src,
    tables: (k.tables ?? {}) as Kind["tables"],
    any: k.any ?? {},
    drops: k.rows.map(([item, lo, hi, n, d, via, again]) => ({ item: item as Drop["item"], lo, hi, n, d, via: via ?? null, again: again ?? 0 })),
  }));
  return [{ id: m.id, name: npc.name, level: npc.level, hp: npc.hp, worth: npc.loot ?? 0, count: kinds.reduce((sum, k) => sum + k.n, 0), kinds }];
});

const BY_ID = new Map(MONSTERS.map((m) => [m.id, m]));

export function monsterById(id: string): Monster | null {
  return BY_ID.get(id) ?? null;
}

/** Names look alike across levels: "Goblin (level 5)". */
export function monsterLabel(m: Pick<Monster, "name" | "level">): string {
  return m.level > 0 ? `${m.name} (level ${m.level})` : m.name;
}

const CLUE_TIERS: Readonly<Record<string, string>> = { easy: "easy", medium: "medium", hard: "hard" };

/** What to call a drop. Every clue scroll of a tier is one row: which one is its own roll again. */
export function dropName(item: Drop["item"]): string {
  if (typeof item === "number") return itemName(item);
  const tier = CLUE_TIERS[item.slice(5)];
  return tier ? `Clue scroll (${tier})` : "Clue scroll";
}

/** The icon's object id: a clue scroll shows the first of its tier. */
export function dropIcon(item: Drop["item"]): number | null {
  return typeof item === "number" ? item : (RAW.clues[item.slice(5)] ?? null);
}

export function countText(drop: Pick<Drop, "lo" | "hi">): string {
  const n = (v: number) => v.toLocaleString("en-GB");
  return drop.lo === drop.hi ? n(drop.lo) : `${n(drop.lo)}–${n(drop.hi)}`;
}

/**
 * A chance as players read it: "Always", a fraction of 128 or less as the
 * script has it ("3/128"), anything finer as one in so many ("1/2,341").
 */
export function rateText(n: number, d: number): string {
  if (n >= d) return "Always";
  if (n === 1 || d <= 128) return `${n}/${d.toLocaleString("en-GB")}`;
  const one = d / n;
  return `1/${one < 10 ? one.toFixed(1).replace(/\.0$/, "") : Math.round(one).toLocaleString("en-GB")}`;
}

/** The exact fraction and a percentage, for a title. */
export function rateTitle(n: number, d: number): string {
  const pct = (100 * n) / d;
  const digits = pct >= 1 ? 2 : Math.min(6, 1 - Math.floor(Math.log10(pct)));
  return `${n.toLocaleString("en-GB")} in ${d.toLocaleString("en-GB")} kills (${Number(pct.toFixed(digits))}%)`;
}

/** What each shared table is called, and what it is. */
export const TABLES: Readonly<Record<Via, { readonly name: string; readonly about: string }>> = {
  herb: { name: "Herbs", about: "The shared herb table: one unidentified herb, the common ones most often." },
  gem: { name: "Gems", about: "The shared gem table: an uncut gem most often; rarely rune javelins, a half of the crystal key or a talisman." },
  rare: { name: "Rare drop table", about: "The shared rare table: runes, rune gear, key halves, coins, and a roll on the gem table or rarer still." },
  megarare: { name: "Rarer still", about: "The rarest table: a rune spear, a shield left half or a dragon spear." },
  junk: { name: "Junk", about: "Bits and pieces." },
  tertiary: { name: "Also rolled", about: "Rolled on its own, beside the rest: a clue scroll needs a members world, and none drops while you hold one." },
};

/** The order the pages show sections in: the monster's own table first. */
export const SECTION_ORDER: readonly (Via | null)[] = [null, "tertiary", "herb", "gem", "rare", "megarare", "junk"];

/** A kind's drops, by section, each section rarest last. */
export function sections(kind: Kind): { via: Via | null; drops: Drop[]; chance: readonly [number, number] | null }[] {
  return SECTION_ORDER.flatMap((via) => {
    const drops = kind.drops.filter((d) => d.via === via);
    return drops.length ? [{ via, drops, chance: via && via !== "tertiary" ? (kind.tables[via] ?? null) : null }] : [];
  });
}

/**
 * Where a kind stands, in words: the nearest town or landmark the world map
 * letters, within 120 tiles ("near Lumbridge"), or the one above a dungeon
 * ("under Varrock"). Null when the map names nothing that close.
 */
export function placeNear([x, z]: readonly [number, number]): string | null {
  const under = z >= 6400;
  const surface = under ? z - 6400 : z;
  let best: { name: string; d: number } | null = null;
  for (const label of MAP_LABELS) {
    if (label.size > 1) continue;
    const d = Math.max(Math.abs(label.x - x), Math.abs(label.z - surface));
    if (!best || d < best.d) best = { name: label.name, d };
  }
  if (!best || best.d > 120) return null;
  return `${under ? "under" : "near"} ${best.name}`;
}

/* --- the lists ------------------------------------------------------------ */

export const MONSTER_SORTS = ["name", "level", "worth", "count"] as const;
export const ITEM_SORTS = ["rate", "item", "monster", "level"] as const;

export type DropFilter = {
  readonly query: string;
  readonly sort: string;
  readonly dir: 1 | -1;
  readonly page: number;
};

const compare = (a: string | number, b: string | number) => (typeof a === "string" ? a.localeCompare(b as string, "en-GB") : a - (b as number));

/** The way each sort runs when first picked: most first for numbers worth having. */
export function firstDir(sort: string): 1 | -1 {
  return sort === "worth" || sort === "count" || sort === "rate" ? -1 : 1;
}

/** Monsters whose name holds the query, or whose level is it. */
export function searchMonsters(filter: DropFilter): Monster[] {
  const q = filter.query.trim().toLowerCase();
  const key = (m: Monster) => (filter.sort === "level" ? m.level : filter.sort === "worth" ? m.worth : filter.sort === "count" ? m.count : m.name);
  return MONSTERS.filter((m) => !q || m.name.toLowerCase().includes(q) || String(m.level) === q).sort(
    (a, b) => filter.dir * compare(key(a), key(b)) || compare(a.name, b.name) || a.level - b.level,
  );
}

/** One row of the item finder: a monster and its chance of dropping any of the item, at any count. */
export type Source = { readonly monster: Monster; readonly item: Drop["item"]; readonly name: string; readonly n: number; readonly d: number; readonly lo: number; readonly hi: number; readonly via: Via | null };

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** Two chances that rule each other out, added, in lowest terms. */
export function addChances(a: readonly [number, number], b: readonly [number, number]): [number, number] {
  const d = (a[1] / gcd(a[1], b[1])) * b[1];
  const n = a[0] * (d / a[1]) + b[0] * (d / b[1]);
  const g = gcd(n, d);
  return [n / g, d / g];
}

/**
 * Who drops an item whose name (or id) matches, from each monster's first
 * kind: its chance of dropping any of it, whatever the count or the pile.
 * Nothing is listed for a query under two letters, which would be every monster.
 */
export function searchSources(filter: DropFilter): Source[] {
  const q = filter.query.trim().toLowerCase();
  if (q.length < 2 && !/^\d+$/.test(q)) return [];
  const rows: Source[] = [];
  for (const monster of MONSTERS) {
    const kind = monster.kinds[0];
    const byItem = new Map<string, Drop[]>();
    for (const drop of kind.drops) {
      if (!dropName(drop.item).toLowerCase().includes(q) && String(drop.item) !== q) continue;
      byItem.set(String(drop.item), [...(byItem.get(String(drop.item)) ?? []), drop]);
    }
    for (const [key, drops] of byItem) {
      // Without an `any`, an item's rows rule each other out and add up.
      const [n, d] = kind.any[key] ?? drops.reduce<[number, number]>((total, x) => addChances(total, [x.n, x.d]), [0, 1]);
      const vias = new Set(drops.map((x) => x.via));
      rows.push({
        monster,
        item: drops[0].item,
        name: dropName(drops[0].item),
        n,
        d,
        lo: Math.min(...drops.map((x) => x.lo)),
        hi: Math.max(...drops.map((x) => x.hi)),
        via: vias.size === 1 ? drops[0].via : null,
      });
    }
  }
  const key = (row: Source) => (filter.sort === "item" ? row.name : filter.sort === "monster" ? row.monster.name : filter.sort === "level" ? row.monster.level : row.n / row.d);
  return rows.sort((a, b) => filter.dir * compare(key(a), key(b)) || b.n / b.d - a.n / a.d || compare(a.monster.name, b.monster.name) || a.monster.level - b.monster.level);
}

/** The query-string values the lists accept, anything else read as not set. */
export function parseDropFilter(params: Record<string, string | string[] | undefined>, sorts: readonly string[] = MONSTER_SORTS): DropFilter {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const sort = sorts.includes(one(params.sort)) ? one(params.sort) : sorts[0];
  const page = Number(one(params.page));
  const dir = one(params.dir);
  return {
    query: one(params.q).trim().slice(0, 64),
    sort,
    dir: dir === "desc" ? -1 : dir === "asc" ? 1 : firstDir(sort),
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

export type DropList = "/drops" | "/drops/items";

/** The address of a list with a filter, dropping whatever is at its default. */
export function dropsHref(filter: DropFilter, path: DropList = "/drops"): string {
  const sorts = path === "/drops" ? MONSTER_SORTS : ITEM_SORTS;
  const params = new URLSearchParams();
  if (filter.query) params.set("q", filter.query);
  if (filter.sort !== sorts[0]) params.set("sort", filter.sort);
  if (filter.dir !== firstDir(filter.sort)) params.set("dir", filter.dir === -1 ? "desc" : "asc");
  if (filter.page > 1) params.set("page", String(filter.page));
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

export const monsterHref = (m: Pick<Monster, "id">) => `/drops/${m.id}`;

/** A line of a death script, at the commit the table was read from. */
export function scriptLink(src: string): string {
  const at = src.lastIndexOf(":");
  return `https://github.com/Zanaris-rs/Content/blob/${CONTENT_SHA}/${encodeURI(src.slice(0, at))}#L${src.slice(at + 1)}`;
}
