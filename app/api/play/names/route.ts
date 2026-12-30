import type { NextRequest } from "next/server";

import { loadClanDirectory } from "@/lib/clans/page-data";
import { isConfigured, query } from "@/lib/db";
import { matchClans, nameFragment, NO_NAMES, type Names, playersStatement, toPlayers } from "@/lib/play/names";

/** Names change slowly; a minute is plenty, and each keystroke is its own URL. */
const CACHE = { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" };

/**
 * `GET /api/play/names?q=fish`: the players on the hiscores and the clans
 * whose names hold `q`, for Go to anything. Either half failing is an empty
 * half, never an error: the list still offers the places and a log search.
 */
export async function GET(request: NextRequest) {
  const typed = (request.nextUrl.searchParams.get("q") ?? "").slice(0, 24);
  const fragment = nameFragment(typed);
  if (fragment === null || !isConfigured()) return Response.json(NO_NAMES, { headers: CACHE });

  const statement = playersStatement(fragment);
  const [players, clans] = await Promise.all([
    query<{ username: string; level: number }>(statement.text, statement.values).then(toPlayers, (error) => {
      console.error("[play] name search failed", error);
      return [];
    }),
    loadClanDirectory().then(
      (all) => matchClans(all, typed),
      (error) => {
        console.error("[play] clan search failed", error);
        return [];
      },
    ),
  ]);
  return Response.json({ players, clans } satisfies Names, { headers: CACHE });
}
