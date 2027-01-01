import { type NextRequest, after } from "next/server";

import { normalizeEmail } from "@/lib/account/email";
import { clientIp } from "@/lib/account/ip";
import { assertSameOrigin } from "@/lib/account/origin";
import {
  TURNSTILE_RECOVER_ACTION,
  allowedHostnames,
  verifyTurnstile,
} from "@/lib/account/turnstile";
import { canonicalizeUsername } from "@/lib/account/validation";
import { isConfigured, query } from "@/lib/db";
import { newRecoveryToken } from "@/lib/mail/keys";
import { recoveryMessage } from "@/lib/mail/messages";
import { parseRecoveryBegun, recoveryBeginStatement, recoveryReply } from "@/lib/mail/queries";
import { mailSettings, sendMail } from "@/lib/mail/resend";
import { siteUrl } from "@/lib/site-url";

/**
 * `POST /api/account/recover` `{ username, email, turnstileToken }` — ask for
 * a password-reset link.
 *
 * **Not an address oracle.** A name with no account, an address that does
 * not match, a staff account and an account that has had its three links
 * today all answer `200 { ok: true }`, exactly as a match does. The message
 * itself is sent in `after()`, once the response has gone, so neither the
 * answer nor the time it took says whether a message was sent. The only other
 * answers are the two the database decides before it looks the account up:
 * `rate_limited` and `mail_busy` (the day's allowance is spent).
 *
 * The link is built from `SITE_URL`, never from this request's Host header.
 */

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" } as const;

function fail(error: string, status: number): Response {
  return Response.json({ error }, { status, headers: NO_STORE });
}

type Body = { username?: unknown; email?: unknown; turnstileToken?: unknown };

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export async function POST(request: NextRequest) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return fail("bad_request", 400);
  }

  if (!assertSameOrigin(request.headers)) {
    console.warn("[recover] refused: cross-origin POST");
    return fail("origin", 403);
  }

  const settings = mailSettings();
  if (!settings) return fail("mail_off", 503);

  const ip = clientIp(request.headers);
  const passed = await verifyTurnstile({
    token: asString(body.turnstileToken),
    secret: process.env.TURNSTILE_SECRET_KEY,
    remoteIp: ip,
    expectedAction: TURNSTILE_RECOVER_ACTION,
    allowedHostnames: allowedHostnames(process.env.ALLOWED_TURNSTILE_HOSTNAMES),
  });
  if (!passed) {
    console.warn("[recover] refused: turnstile");
    return fail("turnstile", 400);
  }

  const username = canonicalizeUsername(asString(body.username));
  if (!username.ok) return fail(username.error, 400);

  const email = normalizeEmail(asString(body.email));
  if (!email) return fail("email_format", 400);

  if (!isConfigured()) return fail("unavailable", 503);

  const { token, hash } = newRecoveryToken();

  try {
    const statement = recoveryBeginStatement(username.value, email.normalized, hash, ip ?? "");
    const rows = await query<Record<string, unknown>>(statement.text, statement.values);
    const begun = parseRecoveryBegun(rows[0]);
    const reply = recoveryReply(begun.result);

    if (reply === "rate_limited") return fail("rate_limited", 429);
    if (reply === "quota") return fail("mail_busy", 503);

    if (begun.result === "ok" && begun.email) {
      const to = begun.email;
      const built = recoveryMessage({ origin: siteUrl().origin, username: username.value, token });
      after(async () => {
        const sent = await sendMail({ to, ...built, idempotencyKey: `recover-${hash}` }, settings);
        console.log(`[recover] link ${sent.ok ? "sent" : `not sent (${sent.reason})`}`);
      });
    } else {
      console.log(`[recover] ${begun.result}`);
    }

    return Response.json({ ok: true }, { status: 200, headers: NO_STORE });
  } catch (error) {
    console.error("[recover] failed", error);
    return fail("unavailable", 503);
  }
}
