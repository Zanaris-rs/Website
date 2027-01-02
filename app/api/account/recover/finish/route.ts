import type { NextRequest } from "next/server";

import { hashPassword } from "@/lib/account/hash";
import { assertSameOrigin } from "@/lib/account/origin";
import { isBcryptHash, saltOf, sessionVersion } from "@/lib/account/salt";
import { setSessionCookie } from "@/lib/account/session-server";
import { validatePassword } from "@/lib/account/validation";
import { isConfigured, query } from "@/lib/db";
import { hashRecoveryToken, isRecoveryToken } from "@/lib/mail/keys";
import { parseRecoveryAnswer, recoveryFinishStatement } from "@/lib/mail/queries";

/**
 * `POST /api/account/recover/finish` `{ token, newPassword }` — set the new
 * password with a recovery link, and sign in.
 *
 * The password has to meet the registration rules, because the 2004 login
 * screen has to be able to send it. `accounts.recovery_finish` spends the
 * link, kills any other, and clears the name's failed logins.
 *
 * Then this browser is signed in at the new salt. Every other device's
 * cookie carries the old salt's fingerprint and is bounced on its next page,
 * which is what a player who lost control of their password wants.
 */

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" } as const;

function fail(error: string, status: number): Response {
  return Response.json({ error }, { status, headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  let body: { token?: unknown; newPassword?: unknown };
  try {
    body = (await request.json()) as { token?: unknown; newPassword?: unknown };
  } catch {
    return fail("bad_request", 400);
  }

  if (!assertSameOrigin(request.headers)) {
    console.warn("[recover-finish] refused: cross-origin POST");
    return fail("origin", 403);
  }
  if (!isRecoveryToken(body.token)) return fail("invalid", 400);

  const next = validatePassword(typeof body.newPassword === "string" ? body.newPassword : "");
  if (!next.ok) return fail(next.error, 400);

  if (!isConfigured()) return fail("unavailable", 503);

  try {
    const newHash = await hashPassword(next.value);
    if (!isBcryptHash(newHash)) {
      console.error("[recover-finish] computed hash is not a bcrypt hash");
      return fail("unavailable", 503);
    }

    const statement = recoveryFinishStatement(hashRecoveryToken(body.token), newHash);
    const rows = await query<Record<string, unknown>>(statement.text, statement.values);
    const answer = parseRecoveryAnswer(rows[0], "accounts.recovery_finish");
    if (answer.result !== "ok" || !answer.username) return fail("invalid", 400);

    // The password has changed whatever happens next. A missing cookie only
    // means the player logs in by hand with the password they just chose.
    const salt = saltOf(newHash);
    const signedIn = salt ? await setSessionCookie(answer.username, sessionVersion(salt)) : false;

    console.log("[recover-finish] ok");
    return Response.json(
      { ok: true, username: answer.username, signedIn },
      { status: 200, headers: NO_STORE },
    );
  } catch (error) {
    console.error("[recover-finish] failed", error);
    return fail("unavailable", 503);
  }
}
