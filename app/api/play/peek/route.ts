import type { NextRequest } from "next/server";

import { peekTarget, type PeekKind } from "@/lib/play/peek";
import { loadPeek } from "@/lib/play/peek-server";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * How long each card keeps. A monster's comes from the tables the site
 * ships, so it changes only with a deploy; an item's carries the market's
 * best prices, as fresh as the board; a player's levels, title and clan move
 * slowly, and the browser holds the card in memory anyway.
 */
const CACHE: Readonly<Record<PeekKind, Record<string, string>>> = {
  monster: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400" },
  item: { "Cache-Control": "public, s-maxage=30" },
  player: { "Cache-Control": "public, max-age=60, s-maxage=60" },
};

/**
 * `GET /api/play/peek?at=/drops/goblin-2`: the few facts a peek card shows
 * for a link to a player's log, an item's market page or a monster's drop
 * table, the same for whoever asks. 400 for an address with no card; 404
 * for a player, item or monster there is none of.
 */
export async function GET(request: NextRequest) {
  const target = peekTarget(request.nextUrl.searchParams.get("at") ?? "");
  if (target === null) return Response.json({ error: "no peek" }, { status: 400, headers: NO_STORE });
  try {
    const card = await loadPeek(target);
    if (card === null) return Response.json({ error: "no data" }, { status: 404, headers: NO_STORE });
    return Response.json(card, { headers: CACHE[target.kind] });
  } catch (error) {
    console.error("[peek] read failed", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  }
}
