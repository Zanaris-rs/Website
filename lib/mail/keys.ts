import { createHash, createHmac, randomBytes } from "node:crypto";

/**
 * The two secrets mail handles, and the forms of them the database keeps.
 *
 * - **A recovery token** is 32 random bytes, base64url, 43 characters. It is
 *   mailed in the link's fragment (`/account/recover#<token>`), so it never
 *   reaches a server log or a Referer. The database stores its SHA-256 and
 *   nothing else: a copy of `recovery_token` opens no account.
 * - **A recipient key** lets `accounts.invite_mail` refuse a second invite to
 *   the same address within a week without storing the address. It is an
 *   HMAC of the normalised address under the session secret, so the table
 *   cannot be turned back into addresses by hashing a list of likely ones.
 *   Rotating the secret only forgets that week of "already invited".
 */

export { RECOVERY_TOKEN_PATTERN, isRecoveryToken } from "./token-format";

export const RECOVERY_TOKEN_BYTES = 32;

export function hashRecoveryToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function newRecoveryToken(): { token: string; hash: string } {
  const token = randomBytes(RECOVERY_TOKEN_BYTES).toString("base64url");
  return { token, hash: hashRecoveryToken(token) };
}

/** Kept distinct from every other HMAC made under the same secret. */
const RECIPIENT_CONTEXT = "zanaris-mail-recipient\0";

export function recipientKey(normalizedEmail: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(RECIPIENT_CONTEXT + normalizedEmail, "utf8")
    .digest("hex");
}
