import type { NextRequest } from "next/server";

import { isConfigured, query } from "@/lib/db";
import { marketStatusFor, parsePost, postStatement } from "@/lib/market/queries";
import { answerMine, authorise, BOARD_CACHE, fail, readMine, readOffers } from "@/lib/market/route";
import { boardQuery, checkOffer, readBoard } from "@/lib/market/rules";

/**
 * `GET /api/market/offers?q=&side=&item=` — the live listings anyone may
 * see: the newest, narrowed by a name search and a side, or one item's whole
 * market (sellers cheapest first, then buyers highest first).
 *
 * `POST /api/market/offers` `{ side, item, quantity, price, note }` — post a
 * listing, or update and bump yours for the same item and side. A bank note
 * is folded to its item first. Answers `{ id, mine }`.
 */

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const board = readBoard(request.nextUrl.searchParams);
  const wanted = boardQuery(board);
  if (wanted === null) return Response.json({ offers: [] }, { headers: BOARD_CACHE });
  if (!isConfigured()) return fail("unavailable", 503);
  try {
    return Response.json({ offers: await readOffers(wanted) }, { headers: BOARD_CACHE });
  } catch (error) {
    console.error("[market] offers read failed", error);
    return fail("unavailable", 503);
  }
}

export async function POST(request: NextRequest) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return fail("bad_request", 400);
  }

  const who = await authorise(request, "post");
  if ("response" in who) return who.response;

  const checked = checkOffer(payload);
  if (!checked.ok) return fail(checked.error, marketStatusFor(checked.error));

  if (!isConfigured()) return fail("unavailable", 503);

  try {
    const statement = postStatement(who.username, checked.offer);
    const posted = parsePost(await query<Record<string, unknown>>(statement.text, statement.values));
    if (posted.result !== "ok") return fail(posted.result, marketStatusFor(posted.result));
    return answerMine(await readMine(who.username), { id: posted.id });
  } catch (error) {
    console.error("[market] post failed", error);
    return fail("unavailable", 503);
  }
}
