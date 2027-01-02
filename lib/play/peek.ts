/**
 * Peek cards: hold the pointer on a link to a player, an item or a monster
 * in a view, and a small card says a few things about it, as the game's own
 * mouse-over does, without opening anything.
 *
 * This module is what both sides share: which addresses have a card, and
 * the card's shape, with the pure parts of making one. It is light on
 * purpose, since every view's links ask it: the tables a card is read from
 * (drops, shops, the market) stay on the server, in `peek-server.ts`.
 */

import { viewOf } from "./views";

export type PeekKind = "player" | "item" | "monster";

/** What a link names: a log's name, an item's slug (its place's or its market's), or a monster's id. */
export type PeekTarget = { readonly kind: PeekKind; readonly key: string; readonly address: string };

/** The market's own pages, which are not items. */
const MARKET_PAGES = new Set(["mine", "about", "post"]);

/**
 * The thing an address names, for a card, or null when it names none: a log
 * (`/adventurer/<name>`, and the hiscores' player pages, which are the log),
 * an item's place (`/items/<slug>`) or its market page (`/market/<slug>`),
 * a monster's drop table
 * (`/drops/<id>`). The key is only its shape here; the server says whether
 * there is such a player, item or monster.
 */
export function peekTarget(address: string): PeekTarget | null {
  const view = viewOf(address);
  if (view === null || view.key === null) return null;
  // A card is about the place itself, not a search or a filter on it.
  if (view.address.includes("?") && view.kind !== "log") return null;
  switch (view.kind) {
    case "log":
      return { kind: "player", key: view.key, address: view.address.split("?")[0] };
    case "market":
      return MARKET_PAGES.has(view.key) || !/\d$/.test(view.key) ? null : { kind: "item", key: view.key, address: view.address };
    case "item":
      return { kind: "item", key: view.key, address: view.address };
    case "drops":
      return view.key === "items" ? null : { kind: "monster", key: view.key, address: view.address };
    default:
      return null;
  }
}

// --- the cards ------------------------------------------------------------

export type PlayerPeek = {
  readonly kind: "player";
  readonly name: string;
  /** "42", or "40–45" while some combat skill is still off the hiscores, as the log's Skills box says. */
  readonly combat: string;
  /** Overall on the hiscores; null before it gets there. */
  readonly total: number | null;
  readonly title: string | null;
  readonly clan: { readonly name: string; readonly rank: string } | null;
};

/** A side of an item's market: the best price and how many offers there are. */
export type MarketSide = { readonly price: number; readonly offers: number };

export type ItemPeek = {
  readonly kind: "item";
  readonly name: string;
  readonly icon: string | null;
  /** Null when the market could not be read; both sides null when nobody has an offer up. */
  readonly market: { readonly sell: MarketSide | null; readonly buy: MarketSide | null } | null;
  readonly shops: number;
  readonly droppers: number;
};

export type PeekDrop = { readonly name: string; readonly icon: string | null; readonly rate: string };

export type MonsterPeek = {
  readonly kind: "monster";
  readonly name: string;
  readonly level: number;
  readonly hp: number;
  readonly near: string | null;
  readonly drops: readonly PeekDrop[];
};

export type PeekCard = PlayerPeek | ItemPeek | MonsterPeek;

/** The most drops a monster's card names. */
export const PEEK_DROPS = 3;

/** A combat level as a range, one number once it is exact. */
export function combatText({ min, max }: { min: number; max: number }): string {
  return min === max ? String(min) : `${min}–${max}`;
}

/**
 * Both sides of an item's market from its live offers: the cheapest seller
 * and the highest buyer, each with how many offers that side has.
 */
export function marketSides(offers: readonly { side: "sell" | "buy"; price: number }[]): { sell: MarketSide | null; buy: MarketSide | null } {
  const side = (which: "sell" | "buy", best: (...prices: number[]) => number): MarketSide | null => {
    const prices = offers.filter((o) => o.side === which).map((o) => o.price);
    return prices.length ? { price: best(...prices), offers: prices.length } : null;
  };
  return { sell: side("sell", Math.min), buy: side("buy", Math.max) };
}

/** One of a monster's drops, as a card weighs it. */
export type DropCandidate = {
  /** Whether it is the monster's own roll (or rolled beside it), not a shared table's. */
  readonly own: boolean;
  /** A chance of dropping it at all, `n` in `d`. */
  readonly n: number;
  readonly d: number;
  /** What one pile is worth in coins, at the most it drops; 0 when the game prices it at nothing. */
  readonly worth: number;
  readonly drop: PeekDrop;
};

/**
 * The drops worth a mention: the monster's own, those that don't always
 * drop first (everyone knows a goblin leaves bones), the most valuable
 * first, then the rarer. What always drops fills in when little else does.
 */
export function notableDrops(candidates: readonly DropCandidate[], max = PEEK_DROPS): PeekDrop[] {
  return candidates
    .filter((c) => c.own)
    .sort((a, b) => Number(a.n >= a.d) - Number(b.n >= b.d) || b.worth - a.worth || a.n / a.d - b.n / b.d || a.drop.name.localeCompare(b.drop.name, "en-GB"))
    .slice(0, max)
    .map((c) => c.drop);
}
