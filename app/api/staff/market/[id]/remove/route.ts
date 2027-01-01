import type { NextRequest } from "next/server";

import { assertSameOrigin } from "@/lib/account/origin";
import { readSession } from "@/lib/account/session-server";
import { isConfigured, query } from "@/lib/db";
import { marketStatusFor, parseWrite, staffRemoveStatement } from "@/lib/market/queries";
import { fail } from "@/lib/market/route";
import { checkReason } from "@/lib/market/rules";
import { parseId } from "@/lib/messages/queries";
import { loadStaff } from "@/lib/staff/staff-server";

/**
 * `POST /api/staff/market/<id>/remove` `{ reason }` — take a listing off the
 * board. Its owner sees the reason for seven days, and cannot post the same
 * offer again until then.
 */

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: RouteContext<"/api/staff/market/[id]/remove">) {
  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail("bad_request", 400);
  }

  const session = await readSession();
  if (!session) return fail("session_expired", 401);
  if (!assertSameOrigin(request.headers)) {
    console.warn("[staff] refused: cross-origin market remove");
    return fail("origin", 403);
  }

  const staff = await loadStaff(session);
  if (staff.status === "unavailable") return fail("unavailable", 503);
  if (staff.status === "signed_out") return fail("session_expired", 401);
  if (staff.status === "forbidden") return fail("forbidden", 403);

  const id = parseId((await context.params).id);
  if (id === null) return fail("not_found", 404);
  const reason = checkReason(payload?.reason);
  if (reason === null) return fail("bad_reason", 400);
  if (!isConfigured()) return fail("unavailable", 503);

  try {
    const statement = staffRemoveStatement(staff.profile.username, id, reason);
    const rows = await query<{ result: unknown }>(statement.text, statement.values);
    const result = parseWrite(rows[0]?.result, "staff_market_remove");
    if (result !== "ok") return fail(result, marketStatusFor(result));
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[staff] market remove failed", error);
    return fail("unavailable", 503);
  }
}
