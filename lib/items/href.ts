import { itemSlug } from "@/lib/market/rules";

import { itemName } from "./names";
import { baseIdOf } from "./objects";

/**
 * An item's place in the app, `/items/<slug>`: one item and every way to get
 * it. The slug is the market's (`lobster-379`: words, then the id), so an
 * item's two addresses read alike, but any item with a name has one, not
 * only those the market will take. A bank note is its item.
 *
 * Pure and light enough for the views that link items: it needs the names
 * and the note table, not the shops, drops and spawns behind the page.
 */

/** `/items/lobster-379`, for an item or its note. */
export function itemHref(id: number): string {
  return `/items/${itemSlug(baseIdOf(id))}`;
}

/** The item search, with what was typed. */
export function itemsHref(q = ""): string {
  const text = q.trim();
  return text ? `/items?q=${encodeURIComponent(text)}` : "/items";
}

/** Whether the game names this id: the placeholders and unknown ids read `Item <id>`. */
export function isNamed(id: number): boolean {
  return Number.isInteger(id) && id >= 0 && !/^Item \d+$/.test(itemName(id)) && itemName(id) !== "Unknown item";
}

/**
 * The item a slug names, by the id at its end, with the slug it should have.
 * The words are only for people, as on the market; a note's id finds its
 * item. Null for an id the game does not name.
 */
export function itemOfSlug(slug: string): { id: number; slug: string } | null {
  const match = /(?:^|-)([1-9]\d{0,4}|0)$/.exec(slug);
  if (!match) return null;
  const id = baseIdOf(Number(match[1]));
  if (!isNamed(id)) return null;
  return { id, slug: itemSlug(id) };
}
