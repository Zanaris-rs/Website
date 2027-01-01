import { itemName } from "@/lib/items/names";
import { baseIdOf } from "@/lib/items/objects";

import tradeable from "./tradeable.json";

/**
 * What may be listed on the market: every object the game lets players
 * trade, except coins, as the id the market stores. The list is generated
 * from the content repo by `scripts/update-market-items.mts` and committed.
 *
 * A bank note is not on the list: the market keeps one board per item, so
 * "noted lobsters" and "lobsters" are one market. `listableId` folds a note
 * to its item before checking.
 *
 * Pure, like `lib/items/*`: no database, no React.
 */

export const LISTABLE_IDS: readonly number[] = tradeable;

const LISTABLE: ReadonlySet<number> = new Set(LISTABLE_IDS);

/** Whether `id`, as it is (not folded), is an item a listing may name. */
export function isListable(id: number): boolean {
  return Number.isInteger(id) && LISTABLE.has(id);
}

/** The id a listing for `id` stores (a note folded to its item), or null when it cannot be listed. */
export function listableId(id: number): number | null {
  if (!Number.isInteger(id) || id < 0) return null;
  const base = baseIdOf(id);
  return isListable(base) ? base : null;
}

/** Each listable id with its name in lower case, for search. Built once. */
const SEARCHABLE: readonly (readonly [number, string])[] = LISTABLE_IDS.map((id) => [id, itemName(id).toLowerCase()] as const);

/**
 * Listable items whose name contains `query`, case-insensitive: names that
 * start with it first, then the rest, each in name order. Nothing for an
 * empty query.
 */
export function searchListable(query: string, limit = 50): number[] {
  const q = query.trim().toLowerCase();
  if (q === "") return [];
  const starts: (readonly [number, string])[] = [];
  const contains: (readonly [number, string])[] = [];
  for (const entry of SEARCHABLE) {
    const at = entry[1].indexOf(q);
    if (at === 0) starts.push(entry);
    else if (at > 0) contains.push(entry);
  }
  const byName = (a: readonly [number, string], b: readonly [number, string]) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[0] - b[0]);
  return [...starts.sort(byName), ...contains.sort(byName)].slice(0, limit).map(([id]) => id);
}
