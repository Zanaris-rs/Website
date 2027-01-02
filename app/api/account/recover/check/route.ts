import type { NextRequest } from "next/server";

import { assertSameOrigin } from "@/lib/account/origin";
import { isConfigured, query } from "@/lib/db";
import { hashRecoveryToken, isRecoveryToken } from "@/lib/mail/keys";
import { parseRecoveryAnswer, recoveryCheckStatement } from "@/lib/mail/queries";

/**
 * `POST /api/account/recover/check` `{ token }` — is this link still good,
 * and whose is it? The page asks before showing the form, so a player whose
 * link has run out is told so before typing a password.
 *
 * A POST, not a GET with the token in the URL: the token stays out of every
 * log. 256 random bits need no rate limit.
 */

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" } as const;

function fail(error: string, status: number): Response {
  return Response.json({ error }, { status, headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  let body: { token?: unknown };
  try {
    body = (await request.json()) as { token?: unknown };
  } catch {
    return fail("bad_request", 400);
  }

  if (!assertSameOrigin(request.headers)) return fail("origin", 403);
  if (!isRecoveryToken(body.token)) return fail("invalid", 400);
  if (!isConfigured()) return fail("unavailable", 503);

  try {
    const statement = recoveryCheckStatement(hashRecoveryToken(body.token));
    const rows = await query<Record<string, unknown>>(statement.text, statement.values);
    const answer = parseRecoveryAnswer(rows[0], "accounts.recovery_check");
    if (answer.result !== "ok") return fail("invalid", 400);
    return Response.json({ ok: true, username: answer.username }, { status: 200, headers: NO_STORE });
  } catch (error) {
    console.error("[recover-check] failed", error);
    return fail("unavailable", 503);
  }
}
