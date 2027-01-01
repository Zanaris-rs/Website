import { itemName } from "@/lib/items/names";

import { LISTABLE_IDS, listableId, searchListable } from "./items";

/**
 * The market's rules as the website keeps them: what a listing may say, how
 * long it lasts, and how an item, a side and a presence are written. The
 * database checks the same limits again (migration 20); this is what lets a
 * form say what is wrong before it gets there.
 *
 * Pure: no database, no React.
 */

export type Side = "sell" | "buy";

export type Presence = { kind: "online"; world: number } | { kind: "offline"; since: string | null };

/** The largest quantity or price: a Postgres `int`, and the game's own stack limit. */
export const MAX_INT = 2147483647;
export const NOTE_MAX = 80;
export const REASON_MAX = 200;
/** A listing is live this long after its last bump. */
export const LISTING_DAYS = 7;
/** An expired listing stays in its owner's list this long, to renew. */
export const KEEP_EXPIRED_DAYS = 30;
/** A listing staff removed holds its slot, and shows its owner why, this long. */
export const KEEP_REMOVED_DAYS = 7;
/** Live listings an account may have at once. */
export const MAX_LIVE = 20;

const DAY_MS = 86_400_000;

export function sideNumber(side: Side): 0 | 1 {
  return side === "sell" ? 0 : 1;
}

export function sideOf(n: unknown): Side {
  if (n === 0) return "sell";
  if (n === 1) return "buy";
  throw new Error(`market: side ${JSON.stringify(n)}`);
}

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= MAX_INT;

/**
 * No control characters, and none of the invisible format characters (bidi
 * overrides and isolates, zero-width spaces) that would let a note reorder
 * or hide the names shown beside it on the board.
 */
function isPlain(text: string): boolean {
  return !/[\u0000-\u001f\u007f]|\p{Cf}/u.test(text);
}

/** The note as it will be stored, or null when it cannot be one. */
function cleanNote(raw: unknown): string | null {
  if (raw === undefined || raw === null) return "";
  if (typeof raw !== "string") return null;
  const note = raw.trim();
  if (note.length > NOTE_MAX || !isPlain(note)) return null;
  return note;
}

export type OfferInput = { side: Side; item: number; quantity: number; price: number; note: string };
export type EditInput = { quantity: number; price: number; note: string };

type Checked<K extends string, T> = ({ ok: true } & Record<K, T>) | { ok: false; error: string };

function checkTerms(body: Record<string, unknown>): Checked<"edit", EditInput> {
  if (!isCount(body.quantity)) return { ok: false, error: "bad_quantity" };
  if (!isCount(body.price)) return { ok: false, error: "bad_price" };
  const note = cleanNote(body.note);
  if (note === null) return { ok: false, error: "bad_note" };
  return { ok: true, edit: { quantity: body.quantity, price: body.price, note } };
}

/** A new listing from a request body, with a bank note folded to its item. */
export function checkOffer(body: unknown): Checked<"offer", OfferInput> {
  if (typeof body !== "object" || body === null) return { ok: false, error: "bad_request" };
  const b = body as Record<string, unknown>;
  if (b.side !== "sell" && b.side !== "buy") return { ok: false, error: "bad_side" };
  const item = typeof b.item === "number" ? listableId(b.item) : null;
  if (item === null) return { ok: false, error: "bad_item" };
  const terms = checkTerms(b);
  if (!terms.ok) return terms;
  return { ok: true, offer: { side: b.side, item, ...terms.edit } };
}

/** A change to a listing's quantity, price and note, from a request body. */
export function checkEdit(body: unknown): Checked<"edit", EditInput> {
  if (typeof body !== "object" || body === null) return { ok: false, error: "bad_request" };
  return checkTerms(body as Record<string, unknown>);
}

/** A staff member's reason for removing a listing, trimmed, or null. */
export function checkReason(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const reason = raw.trim();
  if (reason.length < 1 || reason.length > REASON_MAX || !isPlain(reason)) return null;
  return reason;
}

export function expiresAt(bumpedAt: string): string {
  return new Date(Date.parse(bumpedAt) + LISTING_DAYS * DAY_MS).toISOString();
}

/** When a listing staff removed stops holding its slot. */
export function freedAt(removedAt: string): string {
  return new Date(Date.parse(removedAt) + KEEP_REMOVED_DAYS * DAY_MS).toISOString();
}

/** When an expired listing is deleted. */
export function deletedAt(bumpedAt: string): string {
  return new Date(Date.parse(bumpedAt) + (LISTING_DAYS + KEEP_EXPIRED_DAYS) * DAY_MS).toISOString();
}

/** `lobster-379`: the item's name for people, its id for the site. */
export function itemSlug(id: number): string {
  const words = itemName(id)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return words === "" ? String(id) : `${words}-${id}`;
}

/**
 * The item a slug names, by the id at its end, and the slug it should have.
 * The words are only for people: a slug with other words still finds the
 * item, and the page can send the reader to its proper address.
 */
export function itemFromSlug(slug: string): { id: number; slug: string } | null {
  const match = /(?:^|-)([1-9]\d{0,4}|0)$/.exec(slug);
  if (!match) return null;
  // A bank note's id finds its item: the same market.
  const id = listableId(Number(match[1]));
  if (id === null) return null;
  return { id, slug: itemSlug(id) };
}

export type MarketQuery = { q?: string; side?: Side | "all"; item?: number };

/** The address of a market list: an item's page, or the board with a search and a side. */
export function marketHref({ q, side, item }: MarketQuery): string {
  if (item !== undefined) return `/market/${itemSlug(item)}`;
  const parts: string[] = [];
  if (q && q.trim() !== "") parts.push(`q=${encodeURIComponent(q.trim())}`);
  if (side === "sell" || side === "buy") parts.push(`side=${side}`);
  return parts.length === 0 ? "/market" : `/market?${parts.join("&")}`;
}

const NUMBER = new Intl.NumberFormat("en-US");

export function formatGp(n: number): string {
  return `${NUMBER.format(n)} gp`;
}

export function agoText(iso: string, now: number): string {
  const ms = now - Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const m = Math.round(ms / 60000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} days ago`;
}

export function presenceText(presence: Presence, now: number): string {
  if (presence.kind === "online") return `Online · World ${presence.world}`;
  return presence.since === null ? "Offline" : `Offline · ${agoText(presence.since, now)}`;
}

export type Board = { q: string; side: Side | "all"; item: number | null };

/** What a board's address asks for: a search, a side, one item. What cannot be used is dropped. */
export function readBoard(params: URLSearchParams): Board {
  const rawSide = params.get("side");
  const rawItem = params.get("item");
  const itemNumber = rawItem !== null && /^\d{1,5}$/.test(rawItem) ? Number(rawItem) : null;
  return {
    q: (params.get("q") ?? "").trim().slice(0, 64),
    side: rawSide === "sell" || rawSide === "buy" ? rawSide : "all",
    item: itemNumber === null ? null : listableId(itemNumber),
  };
}

/**
 * How many items a name search narrows the board to: every listable one, so
 * a broad search ("a") drops no offers. At most some fifteen hundred ids, a
 * small array for Postgres.
 */
export const SEARCH_ITEMS = LISTABLE_IDS.length;

/**
 * The read a board needs, or null when its search names no item (so there is
 * nothing to ask). One item's market comes whole, both sides.
 */
export function boardQuery(board: Board): { item?: number; side?: Side; items?: number[]; limit?: number } | null {
  if (board.item !== null) return { item: board.item, limit: 200 };
  const query: { side?: Side; items?: number[] } = {};
  if (board.side !== "all") query.side = board.side;
  if (board.q !== "") {
    const items = searchListable(board.q, SEARCH_ITEMS);
    if (items.length === 0) return null;
    query.items = items;
  }
  return query;
}

/**
 * What `/staff/market` reads: the two hundred newest live offers, or, with
 * `q`, those for the items a name matches, so staff can reach any offer a
 * player points at however old it is. Null when the name matches nothing.
 */
export function staffQuery(params: URLSearchParams): { items?: number[]; item?: number; limit: number } | null {
  const board = readBoard(params);
  if (board.q === "" && board.item === null) return { limit: 200 };
  const query = boardQuery({ ...board, side: "all" });
  return query === null ? null : { item: query.item, items: query.items, limit: 200 };
}

const SUFFIX: Record<string, number> = { "": 1, k: 1_000, m: 1_000_000, b: 1_000_000_000 };

/**
 * A quantity or price as a player types it: `250`, `1,000`, `250k`, `1.5m`,
 * `2b`. Null unless it comes to a whole number from 1 to the max.
 */
export function parseAmount(raw: string): number | null {
  const match = /^(\d+(?:\.\d+)?)([kmb]?)$/.exec(raw.trim().toLowerCase().replace(/,/g, ""));
  if (!match) return null;
  const value = Math.round(Number(match[1]) * SUFFIX[match[2]] * 1000) / 1000;
  return Number.isInteger(value) && value >= 1 && value <= MAX_INT ? value : null;
}
