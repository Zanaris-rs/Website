import type { Statement } from "@/lib/account/register";

import { type EditInput, expiresAt, type OfferInput, type Presence, type Side, sideNumber, sideOf } from "./rules";

/**
 * Every call into migration 20's market functions, and the parsing of what
 * they answer. The discipline of `lib/outfits/queries.ts`: statements are
 * `{ text, values }` with nothing interpolated, a result nobody documented
 * throws instead of being guessed at, and the username is always the
 * verified session's.
 */

export type Offer = {
  id: number;
  side: Side;
  item: number;
  quantity: number;
  price: number;
  note: string;
  postedAt: string;
  bumpedAt: string;
  username: string;
  presence: Presence;
};

export type OfferState = "live" | "expired" | "removed";

export type MyOffer = Omit<Offer, "username" | "presence"> & {
  state: OfferState;
  staffReason: string | null;
  staffRemovedAt: string | null;
  expiresAt: string;
};

// --- statements -------------------------------------------------------------

export function postStatement(username: string, offer: OfferInput): Statement {
  return {
    text: "select * from accounts.market_post($1, $2, $3, $4, $5, $6)",
    values: [username, sideNumber(offer.side), offer.item, offer.quantity, offer.price, offer.note],
  };
}

export function bumpStatement(username: string, id: number): Statement {
  return { text: "select accounts.market_bump($1, $2) as result", values: [username, id] };
}

export function editStatement(username: string, id: number, edit: EditInput): Statement {
  return {
    text: "select accounts.market_edit($1, $2, $3, $4, $5) as result",
    values: [username, id, edit.quantity, edit.price, edit.note],
  };
}

export function deleteStatement(username: string, id: number): Statement {
  return { text: "select accounts.market_delete($1, $2) as result", values: [username, id] };
}

export function mineStatement(username: string): Statement {
  return { text: "select * from accounts.market_mine($1)", values: [username] };
}

/** How many offers one read returns unless asked: a page of the board. */
export const OFFERS_LIMIT = 50;

export type OffersQuery = { item?: number; side?: Side; items?: readonly number[]; limit?: number };

export function offersStatement({ item, side, items, limit }: OffersQuery): Statement {
  return {
    text: "select * from accounts.market_offers($1, $2, $3::int[], $4)",
    values: [item ?? null, side ? sideNumber(side) : null, items ? [...items] : null, limit ?? OFFERS_LIMIT],
  };
}

export function staffRemoveStatement(actor: string, id: number, reason: string): Statement {
  return { text: "select accounts.staff_market_remove($1, $2, $3) as result", values: [actor, id, reason] };
}

// --- parsing ----------------------------------------------------------------

function asRecord(row: unknown, where: string): Record<string, unknown> {
  if (typeof row === "object" && row !== null) return row as Record<string, unknown>;
  throw new Error(`${where}: not a row`);
}

function int(value: unknown, where: string): number {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  throw new Error(`${where}: not a whole number: ${JSON.stringify(value)}`);
}

function text(value: unknown, where: string): string {
  if (typeof value === "string") return value;
  throw new Error(`${where}: not text: ${JSON.stringify(value)}`);
}

function iso(value: unknown, where: string): string {
  const date = value instanceof Date ? value : typeof value === "string" ? new Date(value) : null;
  if (date === null || Number.isNaN(date.getTime())) throw new Error(`${where}: not a time: ${JSON.stringify(value)}`);
  return date.toISOString();
}

const isoOrNull = (value: unknown, where: string) => (value === null || value === undefined ? null : iso(value, where));

function parseTerms(row: Record<string, unknown>, where: string) {
  return {
    id: int(row.id, `${where} id`),
    side: sideOf(row.side),
    item: int(row.item, `${where} item`),
    quantity: int(row.quantity, `${where} quantity`),
    price: int(row.price, `${where} price`),
    note: text(row.note, `${where} note`),
    postedAt: iso(row.posted_at, `${where} posted_at`),
    bumpedAt: iso(row.bumped_at, `${where} bumped_at`),
  };
}

export function parseOffers(rows: readonly unknown[]): Offer[] {
  return rows.map((raw) => {
    const row = asRecord(raw, "market_offers");
    const world = int(row.logged_in, "market_offers logged_in");
    return {
      ...parseTerms(row, "market_offers"),
      username: text(row.username, "market_offers username"),
      presence: world > 0 ? { kind: "online", world } : { kind: "offline", since: isoOrNull(row.logout_time, "market_offers logout_time") },
    };
  });
}

const STATES: readonly OfferState[] = ["live", "expired", "removed"];

export function parseMine(rows: readonly unknown[]): MyOffer[] {
  return rows.map((raw) => {
    const row = asRecord(raw, "market_mine");
    const state = row.state;
    if (!(STATES as readonly unknown[]).includes(state)) throw new Error(`market_mine: state ${JSON.stringify(state)}`);
    const terms = parseTerms(row, "market_mine");
    return {
      ...terms,
      state: state as OfferState,
      staffReason: row.staff_reason === null || row.staff_reason === undefined ? null : text(row.staff_reason, "market_mine staff_reason"),
      staffRemovedAt: isoOrNull(row.staff_removed_at, "market_mine staff_removed_at"),
      expiresAt: expiresAt(terms.bumpedAt),
    };
  });
}

export type MarketResult =
  | "ok"
  | "not_found"
  | "banned"
  | "muted"
  | "forbidden"
  | "bad_side"
  | "bad_item"
  | "bad_quantity"
  | "bad_price"
  | "bad_note"
  | "bad_reason"
  | "limit"
  | "removed";

const RESULTS: readonly MarketResult[] = [
  "ok",
  "not_found",
  "banned",
  "muted",
  "forbidden",
  "bad_side",
  "bad_item",
  "bad_quantity",
  "bad_price",
  "bad_note",
  "bad_reason",
  "limit",
  "removed",
];

export function parseWrite(raw: unknown, where: string): MarketResult {
  if (typeof raw === "string" && (RESULTS as readonly string[]).includes(raw)) return raw as MarketResult;
  throw new Error(`${where} returned ${JSON.stringify(raw)}`);
}

/** `market_post` answers one row: the result, and the listing's id when it is 'ok'. */
export function parsePost(rows: readonly unknown[]): { result: MarketResult; id: number | null } {
  if (rows.length !== 1) throw new Error(`market_post returned ${rows.length} rows; always one`);
  const row = asRecord(rows[0], "market_post");
  const result = parseWrite(row.result, "market_post");
  if (result !== "ok") return { result, id: null };
  return { result, id: int(row.id, "market_post id") };
}

/**
 * What each answer means over HTTP. A refused shape is 400: the routes check
 * the same things first. A mute, a ban or a non-moderator is 403; a listing
 * that is not yours is 404; the limit and a removed listing are 409, the
 * state of your listings.
 */
const STATUS: Record<string, number> = {
  ok: 200,
  bad_request: 400,
  bad_side: 400,
  bad_item: 400,
  bad_quantity: 400,
  bad_price: 400,
  bad_note: 400,
  bad_reason: 400,
  bad_id: 400,
  banned: 403,
  muted: 403,
  forbidden: 403,
  not_found: 404,
  limit: 409,
  removed: 409,
};

export function marketStatusFor(result: string): number {
  return STATUS[result] ?? 500;
}
