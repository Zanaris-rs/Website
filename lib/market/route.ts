import "server-only";

import type { NextRequest } from "next/server";

import { assertSameOrigin } from "@/lib/account/origin";
import { requireLiveSession } from "@/lib/account/session-server";
import { query } from "@/lib/db";

import { type MyOffer, mineStatement, type Offer, offersStatement, type OffersQuery, parseMine, parseOffers } from "./queries";

/**
 * What the market routes (`app/api/market/…`) share. Every write answers with
 * the player's listings as they now are, so a page never keeps its own idea
 * of what is live.
 */

export const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * The public board: short, because it carries who is in the game now, and
 * "Online" a few minutes stale is a wasted walk to the bank.
 */
export const BOARD_CACHE = { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=30" } as const;

export function fail(error: string, status: number): Response {
  return Response.json({ error }, { status, headers: NO_STORE });
}

export async function readMine(username: string): Promise<MyOffer[]> {
  const statement = mineStatement(username);
  return parseMine(await query<Record<string, unknown>>(statement.text, statement.values));
}

export async function readOffers(wanted: OffersQuery): Promise<Offer[]> {
  const statement = offersStatement(wanted);
  return parseOffers(await query<Record<string, unknown>>(statement.text, statement.values));
}

/** The signed-in player writing, from a live session and a same-origin request, or the refusal. */
export async function authorise(request: NextRequest, where: string): Promise<{ username: string } | { response: Response }> {
  const live = await requireLiveSession();
  if (live.status !== "ok") return { response: fail(live.refusal.error, live.refusal.status) };
  if (!assertSameOrigin(request.headers)) {
    console.warn(`[market] refused: cross-origin ${where}`);
    return { response: fail("origin", 403) };
  }
  return { username: live.profile.username };
}

export function answerMine(mine: MyOffer[], extra: Record<string, unknown> = {}): Response {
  return Response.json({ ...extra, mine }, { status: 200, headers: NO_STORE });
}

/**
 * The render's clock, read once per request so a whole table says "2 days
 * ago" against the same moment. Outside the page so the page itself stays
 * pure.
 */
export function requestClock(): number {
  return Date.now();
}
