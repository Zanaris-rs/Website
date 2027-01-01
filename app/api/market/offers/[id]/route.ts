import type { NextRequest } from "next/server";

import { isConfigured, query } from "@/lib/db";
import { deleteStatement, editStatement, marketStatusFor, parseWrite } from "@/lib/market/queries";
import { answerMine, authorise, fail, readMine } from "@/lib/market/route";
import { checkEdit } from "@/lib/market/rules";
import { parseId } from "@/lib/messages/queries";

/**
 * `PATCH /api/market/offers/<id>` `{ quantity, price, note }` — change your
 * listing, which bumps it. `DELETE` — take it down. Both answer `{ mine }`.
 * Someone else's id is `not_found`: the database checks the owner from the
 * session's username.
 */

export const runtime = "nodejs";

export async function PATCH(request: NextRequest, context: RouteContext<"/api/market/offers/[id]">) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return fail("bad_request", 400);
  }

  const who = await authorise(request, "edit");
  if ("response" in who) return who.response;

  const id = parseId((await context.params).id);
  if (id === null) return fail("not_found", 404);
  const checked = checkEdit(payload);
  if (!checked.ok) return fail(checked.error, marketStatusFor(checked.error));
  if (!isConfigured()) return fail("unavailable", 503);

  try {
    const statement = editStatement(who.username, id, checked.edit);
    const rows = await query<{ result: unknown }>(statement.text, statement.values);
    const result = parseWrite(rows[0]?.result, "market_edit");
    if (result !== "ok") return fail(result, marketStatusFor(result));
    return answerMine(await readMine(who.username));
  } catch (error) {
    console.error("[market] edit failed", error);
    return fail("unavailable", 503);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext<"/api/market/offers/[id]">) {
  const who = await authorise(request, "delete");
  if ("response" in who) return who.response;

  const id = parseId((await context.params).id);
  if (id === null) return fail("not_found", 404);
  if (!isConfigured()) return fail("unavailable", 503);

  try {
    const statement = deleteStatement(who.username, id);
    const rows = await query<{ result: unknown }>(statement.text, statement.values);
    const result = parseWrite(rows[0]?.result, "market_delete");
    if (result !== "ok") return fail(result, marketStatusFor(result));
    return answerMine(await readMine(who.username));
  } catch (error) {
    console.error("[market] delete failed", error);
    return fail("unavailable", 503);
  }
}
