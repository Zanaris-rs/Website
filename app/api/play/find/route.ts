import type { NextRequest } from "next/server";

import { findThings } from "@/lib/play/find";

/**
 * The tables ship with the site, so an answer only changes with a deploy:
 * an hour in the browser, a day at the edge.
 */
const CACHE = { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400" };

/**
 * `GET /api/play/find?q=goblin`: the monsters (their drop tables), items,
 * quest guides and shops whose names answer `q`, a few of each, for Go to
 * anything. Read from the data the site ships; no database.
 */
export function GET(request: NextRequest) {
  const typed = (request.nextUrl.searchParams.get("q") ?? "").slice(0, 40);
  return Response.json(findThings(typed), { headers: CACHE });
}
