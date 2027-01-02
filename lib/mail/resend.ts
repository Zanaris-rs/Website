/**
 * Sending one message through Resend's HTTP API.
 *
 * No SDK: it is one POST, and a dependency would be the largest thing here.
 * Whether a message *may* be sent is never decided in this file. Every send is
 * first recorded by a database function (`accounts.invite_mail`,
 * `accounts.recovery_begin`), which is where the rate limits and the free
 * plan's allowance live. This only delivers what those allowed.
 *
 * Mail is off unless `RESEND_API_KEY` is set. Off is a normal state, not an
 * error: the pages say so and point at staff, as they did before there was a
 * mailer.
 */

export const RESEND_URL = "https://api.resend.com/emails";

/** The sender when `MAIL_FROM` is unset. Its domain has to be verified in Resend. */
export const DEFAULT_FROM = "Zanaris <no-reply@zanaris.rs>";

/** Resend answers in well under a second; a slow one should not hold a request. */
const TIMEOUT_MS = 10_000;

export type MailSettings = { readonly apiKey: string; readonly from: string };

type Env = Record<string, string | undefined>;

/** The settings, or null when mail is off. */
export function mailSettings(env: Env = process.env): MailSettings | null {
  const apiKey = env.RESEND_API_KEY?.trim();
  if (!apiKey) return null;
  const from = env.MAIL_FROM?.trim() || DEFAULT_FROM;
  return { apiKey, from };
}

export function mailConfigured(env: Env = process.env): boolean {
  return mailSettings(env) !== null;
}

export type Message = {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
  /**
   * Resend keeps a key for a day and sends a repeated request once. The
   * callers pass something unique to the message (the invite code, the
   * recovery token's hash), so a retried request cannot mail twice.
   */
  readonly idempotencyKey?: string;
};

export type SendResult =
  | { readonly ok: true; readonly id: string | null }
  | { readonly ok: false; readonly reason: "off" | "refused" | "network"; readonly status?: number };

/**
 * Send it. Never throws: a failure comes back as a reason, and the caller
 * decides what the player is told.
 */
export async function sendMail(
  message: Message,
  settings: MailSettings | null = mailSettings(),
  fetcher: typeof fetch = fetch,
): Promise<SendResult> {
  if (!settings) return { ok: false, reason: "off" };

  const headers: Record<string, string> = {
    Authorization: `Bearer ${settings.apiKey}`,
    "Content-Type": "application/json",
  };
  if (message.idempotencyKey) headers["Idempotency-Key"] = message.idempotencyKey;

  let response: Response;
  try {
    response = await fetcher(RESEND_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({
        from: settings.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, reason: "network" };
  }

  if (!response.ok) {
    // Resend's error body names the problem (an unverified domain, a bad
    // key). It is logged for whoever reads the Vercel logs; it never reaches
    // a player, and the recipient's address is not in it.
    const detail = await response.text().catch(() => "");
    console.error(`[mail] resend refused: ${response.status} ${detail.slice(0, 300)}`);
    return { ok: false, reason: "refused", status: response.status };
  }

  const body: unknown = await response.json().catch(() => null);
  const id = (body as { id?: unknown } | null)?.id;
  return { ok: true, id: typeof id === "string" ? id : null };
}
