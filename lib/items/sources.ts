import "server-only";

import { isConfigured } from "@/lib/db";
import { listableId, LISTABLE_IDS } from "@/lib/market/items";
import { readOffers } from "@/lib/market/route";
import { itemSlug } from "@/lib/market/rules";
import { normal, wordTier } from "@/lib/play/match";
import { QUESTS, questHref } from "@/lib/quests/quests";

import { itemHref, itemOfSlug, isNamed } from "./href";
import { itemIconSrc } from "./icons";
import { itemName } from "./names";
import { idsWithWays, waysCount, waysOf, type ItemWays } from "./ways";

/**
 * One item and every way to get it, as `/items/<slug>` and the Items pane
 * show it: the ways the game's tables give (`ways.ts`), the market's live
 * offers, and the quests whose guides list it. The tables stay here on the
 * server; the browser is sent one item's answer.
 */

/** The best offer on one side of the market, and how many there are. */
export type MarketBest = { readonly price: number; readonly quantity: number; readonly player: string; readonly offers: number };

export type ItemMarket = {
  /** The item's market page and its offer form; null when the market won't take it. */
  readonly href: string | null;
  readonly post: string | null;
  /** The cheapest seller and the highest buyer; null when the market could not be read. */
  readonly sides: { readonly sell: MarketBest | null; readonly buy: MarketBest | null } | null;
};

export type QuestNeed = { readonly id: string; readonly name: string; readonly href: string; readonly count: number; readonly note?: string };

export type ItemReading = ItemWays & {
  readonly slug: string;
  readonly icon: string | null;
  readonly market: ItemMarket;
  readonly quests: readonly QuestNeed[];
};

/** One row of the item search. */
export type ItemHit = { readonly id: number; readonly href: string; readonly name: string; readonly icon: string | null; readonly hint: string };

/** The most rows a search answers. */
export const ITEM_HITS = 40;

/** The quests whose guides list an item (a base id), in the quest tab's order. */
function questsNeeding(id: number): QuestNeed[] {
  return QUESTS.flatMap((q) => {
    const item = q.items?.find((i) => i.id === id);
    return item ? [{ id: q.id, name: q.name, href: questHref(q), count: item.count, ...(item.note ? { note: item.note } : {}) }] : [];
  });
}

async function marketOf(id: number): Promise<ItemMarket> {
  const listed = listableId(id);
  if (listed === null) return { href: null, post: null, sides: null };
  const href = `/market/${itemSlug(listed)}`;
  const post = `/market/post?item=${listed}&side=buy`;
  if (!isConfigured()) return { href, post, sides: null };
  try {
    const offers = await readOffers({ item: listed, limit: 200 });
    const side = (which: "sell" | "buy"): MarketBest | null => {
      const mine = offers.filter((o) => o.side === which);
      if (mine.length === 0) return null;
      const best = mine.reduce((a, b) => (which === "sell" ? (b.price < a.price ? b : a) : b.price > a.price ? b : a));
      return { price: best.price, quantity: best.quantity, player: best.username, offers: mine.length };
    };
    return { href, post, sides: { sell: side("sell"), buy: side("buy") } };
  } catch (error) {
    console.error("[items] market read failed", error);
    return { href, post, sides: null };
  }
}

/** The item a slug names and every way to get it, with the slug it should have; null for no such item. */
export async function loadItem(slug: string): Promise<ItemReading | null> {
  const found = itemOfSlug(slug);
  if (found === null) return null;
  const ways = waysOf(found.id);
  return { ...ways, slug: found.slug, icon: itemIconSrc(found.id), market: await marketOf(found.id), quests: questsNeeding(found.id) };
}

/* --- the search ------------------------------------------------------------ */

type Entry = { readonly id: number; readonly name: string; readonly key: string };

let entries: readonly Entry[] | null = null;

/**
 * Every item worth finding: one the market takes, one a shop, a monster or
 * the ground has, or one a quest guide asks for. Items of one name are one
 * row, the lowest id (the game's first) standing for them.
 */
function allEntries(): readonly Entry[] {
  if (entries) return entries;
  const ids = new Set<number>([...LISTABLE_IDS, ...idsWithWays()]);
  for (const q of QUESTS) for (const item of q.items ?? []) if (item.id >= 0) ids.add(item.id);
  const byName = new Map<string, Entry>();
  for (const id of [...ids].sort((a, b) => a - b)) {
    if (!isNamed(id)) continue;
    const name = itemName(id);
    const key = normal(name);
    if (!byName.has(key)) byName.set(key, { id, name, key });
  }
  entries = [...byName.values()];
  return entries;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

function hintOf(id: number): string {
  const { shops, droppers, spots } = waysCount(id);
  const parts = [shops ? `in ${plural(shops, "shop")}` : null, droppers ? `dropped by ${plural(droppers, "monster")}` : null, spots ? "on the ground" : null].filter(Boolean);
  if (parts.length) return parts.join(" · ");
  return listableId(id) !== null ? "on the market" : "not sold, dropped or lying about";
}

/**
 * The items whose name answers what was typed, as Go to ranks names: the very
 * name, then a name it starts, then a word of one; the shorter name first.
 * An item's id finds it too. Nothing for under two letters.
 */
export function searchItems(typed: string, max = ITEM_HITS): ItemHit[] {
  const text = typed.trim();
  const hit = (e: Entry): ItemHit => ({ id: e.id, href: itemHref(e.id), name: e.name, icon: itemIconSrc(e.id), hint: hintOf(e.id) });
  if (/^\d{1,5}$/.test(text)) {
    const found = itemOfSlug(text);
    return found ? [hit({ id: found.id, name: itemName(found.id), key: "" })] : [];
  }
  const q = normal(text);
  if (q.length < 2) return [];
  return allEntries()
    .flatMap((e) => {
      const tier = wordTier(e.key, q);
      return tier === null ? [] : [{ tier, e }];
    })
    .sort((a, b) => a.tier - b.tier || a.e.key.length - b.e.key.length || a.e.key.localeCompare(b.e.key, "en-GB"))
    .slice(0, max)
    .map(({ e }) => hit(e));
}
