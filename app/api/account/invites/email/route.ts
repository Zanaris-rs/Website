import type { NextRequest } from "next/server";

import { checkEmail } from "@/lib/account/email";
import { assertSameOrigin } from "@/lib/account/origin";
import { currentSessionSecret, requireLiveSession } from "@/lib/account/session-server";
import { isConfigured, query } from "@/lib/db";
import { newInviteCode } from "@/lib/invite/code-server";
import { recipientKey } from "@/lib/mail/keys";
import { inviteMessage } from "@/lib/mail/messages";
import { inviteMailStatement, inviteMailStatusFor, parseInviteMailed } from "@/lib/mail/queries";
import { mailSettings, sendMail } from "@/lib/mail/resend";
import { siteUrl } from "@/lib/site-url";

/**
 * `POST /api/account/invites/email` `{ email }` — make an invite link and
 * mail it.
 *
 * `accounts.invite_mail` makes the link and records the message in one
 * transaction, so a refused message leaves no unwanted link behind. It holds
 * invite_create's rules (the flag, twenty live links, a hundred a day) and the
 * mail ones: ten messages a day per maker, one a week per address, and the
 * site's share of Resend's free plan.
 *
 * The address goes through the register form's checks first, so a typo'd
 * domain costs nothing. Only an HMAC of it reaches the database.
 *
 * If Resend then refuses, the link exists and is in the maker's list; the
 * answer is `sent: false` and the page says to copy it instead.
 */

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" } as const;

function fail(error: string, status: number): Response {
  return Response.json({ error }, { status, headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  let body: { email?: unknown };
  try {
    body = (await request.json()) as { email?: unknown };
  } catch {
    return fail("bad_request", 400);
  }

  const live = await requireLiveSession();
  if (live.status !== "ok") return fail(live.refusal.error, live.refusal.status);

  if (!assertSameOrigin(request.headers)) {
    console.warn("[invite-mail] refused: cross-origin POST");
    return fail("origin", 403);
  }

  const settings = mailSettings();
  const secret = currentSessionSecret();
  if (!settings || !secret) return fail("mail_off", 503);
  if (!isConfigured()) return fail("unavailable", 503);

  const email = await checkEmail(typeof body.email === "string" ? body.email : "");
  if (!email.ok) return fail(email.error, 400);

  const username = live.profile.username;
  const key = recipientKey(email.value.normalized, secret);

  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const statement = inviteMailStatement(username, newInviteCode(), key);
      const rows = await query<Record<string, unknown>>(statement.text, statement.values);
      const mailed = parseInviteMailed(rows[0]);

      if (mailed.result === "retry") continue;
      if (mailed.result !== "ok" || !mailed.code || !mailed.expiresAt) {
        return fail(mailed.result, inviteMailStatusFor(mailed.result));
      }

      const built = inviteMessage({
        origin: siteUrl().origin,
        inviter: username,
        code: mailed.code,
        expiresAt: mailed.expiresAt,
      });
      const sent = await sendMail(
        { to: email.value.email, ...built, idempotencyKey: `invite-${mailed.code}` },
        settings,
      );
      console.log(`[invite-mail] link made, ${sent.ok ? "sent" : `not sent (${sent.reason})`}`);
      return Response.json(
        { ok: true, sent: sent.ok, code: mailed.code, expiresAt: mailed.expiresAt },
        { status: 200, headers: NO_STORE },
      );
    }

    console.error("[invite-mail] two code collisions in a row");
    return fail("unavailable", 503);
  } catch (error) {
    console.error("[invite-mail] failed", error);
    return fail("unavailable", 503);
  }
}
