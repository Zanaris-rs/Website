/**
 * What a recovery token looks like: 32 random bytes in base64url. Its own
 * file, with no `node:crypto`, so the recovery page can check a fragment
 * before posting it.
 */
export const RECOVERY_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function isRecoveryToken(value: unknown): value is string {
  return typeof value === "string" && RECOVERY_TOKEN_PATTERN.test(value);
}
