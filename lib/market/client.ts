/**
 * The market as the app's pane reads it: the API's answers, checked row by
 * row, and what an address in the pane asks for. Pure, so the pane and the
 * tests agree on both.
 */

import type { MyOffer, Offer, OfferState } from "./queries";
import { itemFromSlug, readBoard, type Board, type Presence, type Side } from "./rules";

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x);
const isSide = (x: unknown): x is Side => x === "sell" || x === "buy";
const isState = (x: unknown): x is OfferState => x === "live" || x === "expired" || x === "removed";
const isText = (x: unknown): x is string => typeof x === "string";
const isTextOrNull = (x: unknown): x is string | null => x === null || typeof x === "string";

function isPresence(x: unknown): x is Presence {
  if (!isObject(x)) return false;
  if (x.kind === "online") return isInt(x.world);
  return x.kind === "offline" && isTextOrNull(x.since);
}

/** The fields an offer and one of yours share. */
function isBase(x: Record<string, unknown>): boolean {
  return isInt(x.id) && isSide(x.side) && isInt(x.item) && isInt(x.quantity) && isInt(x.price) && isText(x.note) && isText(x.postedAt) && isText(x.bumpedAt);
}

function list(body: unknown, key: string): unknown[] {
  if (!isObject(body) || !Array.isArray(body[key])) throw new Error(`market: answer without ${key}`);
  return body[key] as unknown[];
}

/** `GET /api/market/offers`: the rows. A row that does not read is left out rather than drawn wrong. */
export function parseOffersBody(body: unknown): Offer[] {
  return list(body, "offers").filter((row): row is Offer => isObject(row) && isBase(row) && isText(row.username) && isPresence(row.presence));
}

/** Any answer carrying `mine`: your offers. */
export function parseMineBody(body: unknown): MyOffer[] {
  return list(body, "mine").filter(
    (row): row is MyOffer =>
      isObject(row) && isBase(row) && isState(row.state) && isTextOrNull(row.staffReason) && isTextOrNull(row.staffRemovedAt) && isText(row.expiresAt),
  );
}

/** What the market pane shows at an address. */
export type MarketPane =
  | { section: "board"; board: Board; item: null; side: Side }
  | { section: "item"; item: number; canonical: string }
  | { section: "post"; item: number | null; side: Side }
  | { section: "mine" }
  | { section: "about" }
  | { section: "missing" };

export function marketPane(address: string): MarketPane {
  const url = new URL(address, "http://x");
  const path = url.pathname.replace(/\/+$/, "");
  const board = readBoard(url.searchParams);
  if (path === "/market") return { section: "board", board, item: null, side: "sell" };
  if (path === "/market/mine") return { section: "mine" };
  if (path === "/market/about") return { section: "about" };
  if (path === "/market/post") return { section: "post", item: board.item, side: board.side === "buy" ? "buy" : "sell" };
  const found = itemFromSlug(path.slice("/market/".length));
  return found ? { section: "item", item: found.id, canonical: `/market/${found.slug}` } : { section: "missing" };
}

/** How long after a write a read asks past the shared cache: the board's `s-maxage` with room to spare. */
const FRESH_MS = 60_000;

/**
 * The board's answers are cached by the edge for a little while. For a
 * minute after this browser wrote to the market, its reads carry the time of
 * that write, a new address the edge has not cached, so a player sees their
 * own change at once.
 */
export function withFreshness(url: string, lastWrite: number | null, now: number): string {
  if (lastWrite === null || now - lastWrite > FRESH_MS) return url;
  return `${url}${url.includes("?") ? "&" : "?"}fresh=${lastWrite}`;
}

/** Your own offer on one side of an item's market, if the board shows one. */
export function ownOffer(offers: readonly Offer[], username: string, side: Side): Offer | undefined {
  const me = username.toLowerCase();
  return offers.find((offer) => offer.side === side && offer.username.toLowerCase() === me);
}
