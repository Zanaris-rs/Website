import type { NextRequest } from "next/server";

import { isConfigured, query } from "@/lib/db";
import { bumpStatement, marketStatusFor, parseWrite } from "@/lib/market/queries";
import { answerMine, authorise, fail, readMine } from "@/lib/market/route";
import { parseId } from "@/lib/messages/queries";

/**
 * `POST /api/market/offers/<id>/bump` — another seven days for your listing;
 * on an expired one this renews it. Answers `{ mine }`.
 */

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: RouteContext<"/api/market/offers/[id]/bump">) {
  const who = await authorise(request, "bump");
  if ("response" in who) return who.response;

  const id = parseId((await context.params).id);
  if (id === null) return fail("not_found", 404);
  if (!isConfigured()) return fail("unavailable", 503);

  try {
    const statement = bumpStatement(who.username, id);
    const rows = await query<{ result: unknown }>(statement.text, statement.values);
    const result = parseWrite(rows[0]?.result, "market_bump");
    if (result !== "ok") return fail(result, marketStatusFor(result));
    return answerMine(await readMine(who.username));
  } catch (error) {
    console.error("[market] bump failed", error);
    return fail("unavailable", 503);
  }
}
