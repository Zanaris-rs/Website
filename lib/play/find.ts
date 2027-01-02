/**
 * What Go to finds beyond places and names: monsters (their drop tables),
 * items, quest guides, shops and where everyone stands, from the same data
 * the Drop tables, Shops, Market, Ground items, Quests and Map views read.
 *
 * Those tables weigh a megabyte between them, so this module is for the
 * server only (`app/api/play/find`): the browser gets a few rows per search.
 * The index is built once, on the first search, and kept.
 */

import "server-only";

import { CLUES, clueHref, kindName, TIER_NAMES } from "@/lib/clues/clues";
import { dropIcon, dropName, MONSTERS, monsterHref, monsterLabel, placeNear } from "@/lib/drops/drops";
import { ITEMS as GROUND_ITEMS, SPAWNS } from "@/lib/ground-items/spawns";
import { isNamed, itemHref } from "@/lib/items/href";
import { itemIconSrc } from "@/lib/items/icons";
import { itemName } from "@/lib/items/names";
import { baseIdOf } from "@/lib/items/objects";
import { LISTABLE_IDS } from "@/lib/market/items";
import { npcHref } from "@/lib/map/areas";
import { levelsText, NPC_NAMES } from "@/lib/npcs/npcs";
import { QUESTS, questHref } from "@/lib/quests/quests";
import { keepers, shopArea, shopHref, shopName, SHOPS } from "@/lib/shops/shops";

import type { Found, FoundRow } from "./goto";
import { normal, wordTier } from "./match";

/** The most rows of each kind a search answers. */
export const FIND_MAX = 5;

/** Fewer letters than this find nothing: two letters is every other name. */
export const FIND_MIN = 2;

/**
 * One thing to find: the names it answers to, best first (a shop's title,
 * then its place and keepers, which count as a weaker match), and its row.
 */
type Entry = {
  readonly names: readonly string[];
  readonly row: Omit<FoundRow, "tier">;
  /** Breaks a tie of names: a monster's level. */
  readonly order: number;
};

type Index = { readonly monsters: readonly Entry[]; readonly items: readonly Entry[]; readonly quests: readonly Entry[]; readonly shops: readonly Entry[]; readonly npcs: readonly Entry[] };

/** A clue, with its scroll's words and its answer's, `normal`, to find it by. */
type ClueEntry = { readonly scroll: string; readonly answer: string; readonly row: Omit<FoundRow, "tier"> };

let clueIndex: readonly ClueEntry[] | null = null;

let built: Index | null = null;

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

function monsters(): Entry[] {
  return MONSTERS.map((m) => {
    // Where most of them stand.
    const at = m.kinds.filter((k) => k.at).sort((a, b) => b.n - a.n)[0]?.at ?? null;
    const near = at ? placeNear(at) : null;
    return {
      names: [normal(m.name)],
      order: m.level,
      row: { key: m.id, label: monsterLabel(m), hint: near ? `drop table · ${near}` : "drop table", address: monsterHref(m) },
    };
  });
}

/** An item, gathered from everywhere it turns up, by what it is called. */
type Gathered = { id: number; name: string; listable: boolean; shops: Set<string>; droppers: Set<string>; ground: boolean };

/**
 * Every item that is somewhere to be had: on the market's list, in a shop,
 * in a drop table, on the ground. Items of one name are one row (a note is
 * its item), opening its place (`/items/<slug>`), which has every way to get
 * it; a row with no item of its own opens the shops that sell it, else who
 * drops it, else where it lies.
 */
function items(): Entry[] {
  const byName = new Map<string, Gathered>();
  const get = (id: number | null, name: string): Gathered => {
    const key = normal(name);
    let g = byName.get(key);
    if (!g) {
      g = { id: id ?? -1, name, listable: false, shops: new Set(), droppers: new Set(), ground: false };
      byName.set(key, g);
    } else if (g.id < 0 && id !== null) g.id = id;
    return g;
  };

  for (const id of LISTABLE_IDS) {
    const g = get(id, itemName(id));
    g.id = id;
    g.listable = true;
  }
  for (const shop of SHOPS) {
    for (const line of shop.stock) get(line.id === null ? null : baseIdOf(line.id), line.name).shops.add(shop.slug);
  }
  for (const m of MONSTERS) {
    for (const kind of m.kinds) {
      for (const drop of kind.drops) {
        // A clue scroll is a row of its tier, pictured by the first of them.
        const id = typeof drop.item === "number" ? baseIdOf(drop.item) : dropIcon(drop.item);
        const name = typeof drop.item === "number" ? itemName(id ?? drop.item) : dropName(drop.item);
        get(id, name).droppers.add(m.name);
      }
    }
  }
  for (const spawn of SPAWNS) {
    const item = GROUND_ITEMS.get(spawn.id);
    if (item) get(baseIdOf(spawn.id), item.name).ground = true;
  }

  return [...byName.values()]
    .filter((g) => !/^item \d+$/i.test(g.name))
    .map((g) => {
      const q = encodeURIComponent(g.name);
      // An item the game names is its own place; a row with no item of its
      // own (every clue scroll of a tier) opens the list that has it.
      const address = g.id >= 0 && isNamed(g.id) && normal(itemName(g.id)) === normal(g.name)
        ? itemHref(g.id)
        : g.shops.size
          ? `/shops/items?q=${q}`
          : g.droppers.size
            ? `/drops/items?q=${q}`
            : `/grounditems?q=${q}`;
      const where = [
        g.shops.size ? `in ${plural(g.shops.size, "shop")}` : null,
        g.droppers.size ? `dropped by ${plural(g.droppers.size, "monster")}` : null,
        g.ground ? "on the ground" : null,
      ].filter((w) => w !== null);
      const sprite = g.id >= 0 ? itemIconSrc(g.id) : null;
      return {
        names: [normal(g.name)],
        order: 0,
        row: {
          key: g.id >= 0 ? String(g.id) : normal(g.name),
          label: g.name,
          hint: where.length ? where.join(" · ") : g.listable ? "on the market" : "an item",
          address,
          ...(sprite ? { sprite } : {}),
        },
      };
    });
}

function quests(): Entry[] {
  return QUESTS.map((q) => ({
    names: [normal(q.name)],
    order: 0,
    row: { key: q.id, label: q.name, hint: `${q.members ? "members" : "free"} · ${plural(q.points, "quest point")}`, address: questHref(q) },
  }));
}

function shops(): Entry[] {
  return SHOPS.map((shop) => {
    const area = shopArea(shop);
    const who = keepers(shop);
    return {
      names: [normal(shopName(shop)), normal(area), ...who.map(normal)],
      order: 0,
      row: { key: shop.slug, label: shopName(shop), hint: [area, who[0]].filter(Boolean).join(" · "), address: shopHref(shop) },
    };
  });
}

/** Everyone of a name, opening the map with them all marked, at the one most are near. */
function npcs(): Entry[] {
  return NPC_NAMES.map((group) => {
    const [x, z] = group.at[0];
    const near = placeNear([x, z]);
    const levels = levelsText(group.npcs);
    return {
      names: [normal(group.name)],
      order: 0,
      row: {
        key: group.name.toLowerCase(),
        label: group.name,
        hint: [levels, plural(group.at.length, "place"), near].filter(Boolean).join(" · "),
        address: npcHref(group.name, group.at[0]),
      },
    };
  });
}

function clueEntries(): readonly ClueEntry[] {
  clueIndex ??= CLUES.map((c) => {
    const scroll = c.lines.join(" ").replace(/@\w{3}@/g, "").replace(/\s+/g, " ").trim();
    // An anagram's scroll is one sentence and the letters: the letters are what a player types and looks for.
    const shown = scroll.replace(/^This anagram reveals who to speak to next: /, "Anagram: ");
    const label = shown ? (shown.length > 70 ? `${shown.slice(0, 68)}…` : shown) : `A map (${TIER_NAMES[c.tier].toLowerCase()})`;
    const answer = c.answer ?? (c.who ? `Talk to ${c.who}` : "");
    const words = { scroll: normal(scroll), answer: normal([c.answer ?? "", c.who ?? "", c.thing ?? ""].join(" ")) };
    return {
      ...words,
      row: { key: c.id, label, hint: `${TIER_NAMES[c.tier]} ${kindName(c.kind).toLowerCase()} · ${answer || "see the clue"}`, address: clueHref(c), match: `${words.scroll} ${words.answer}` },
    };
  });
  return clueIndex;
}

/**
 * The clues whose scroll has what was typed: the words in a run (tier 1),
 * every word somewhere (tier 2), or every word in the answer (tier 3). A
 * word matches whole, so "05" in a coordinate is not "058". One word alone
 * is a weak answer (tier 5, after the people), since a single word is in
 * many scrolls.
 */
function findClues(q: string, max: number): FoundRow[] {
  const words = q.split(" ");
  const has = (text: string, w: string) => ` ${text} `.includes(` ${w} `);
  const hits: FoundRow[] = [];
  for (const e of clueEntries()) {
    let tier: number | null = null;
    if (has(e.scroll, q)) tier = 1;
    else if (words.every((w) => has(e.scroll, w))) tier = 2;
    else if (words.every((w) => has(e.answer, w))) tier = 3;
    if (tier === null) continue;
    hits.push({ ...e.row, tier: words.length === 1 ? 5 : tier });
  }
  return hits.sort((a, b) => a.tier - b.tier).slice(0, max);
}

function index(): Index {
  built ??= { monsters: monsters(), items: items(), quests: quests(), shops: shops(), npcs: npcs() };
  return built;
}

/**
 * The best `max` entries for `q` (already `normal`): the very name, then a
 * name it starts, then a word of one; among those the shorter name (the
 * plain "Lobster" before "Lobster pot"), then by name, then `order`. A match
 * on any name but the first counts as tier 3.
 */
function best(entries: readonly Entry[], q: string, max: number): FoundRow[] {
  const hits: { tier: number; entry: Entry }[] = [];
  for (const entry of entries) {
    let tier: number | null = null;
    entry.names.forEach((name, i) => {
      const t = wordTier(name, q);
      if (t !== null) tier = Math.min(tier ?? Infinity, i === 0 ? t : 3);
    });
    if (tier !== null) hits.push({ tier, entry });
  }
  return hits
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        a.entry.names[0].length - b.entry.names[0].length ||
        a.entry.names[0].localeCompare(b.entry.names[0], "en-GB") ||
        a.entry.order - b.entry.order,
    )
    .slice(0, max)
    .map(({ tier, entry }) => ({ ...entry.row, tier }));
}

/** The monsters, items, quests, clues, shops and people that answer what was typed, `max` of each at most. */
export function findThings(typed: string, max = FIND_MAX): Found {
  const q = normal(typed);
  if (q.length < FIND_MIN) return { monsters: [], items: [], quests: [], clues: [], shops: [], npcs: [] };
  const at = index();
  return { monsters: best(at.monsters, q, max), items: best(at.items, q, max), quests: best(at.quests, q, max), clues: findClues(q, max), shops: best(at.shops, q, max), npcs: best(at.npcs, q, max) };
}
