import type { Statement } from "@/lib/account/register";
import { INVITE_CODE_PATTERN } from "@/lib/invite/code";

/**
 * Every call into migration 21's mail functions, and the parsing of their
 * answers. The same discipline as `lib/invite/queries.ts`: nothing
 * interpolated, and an answer nobody documented throws rather than being
 * guessed at.
 */

function asRecord(row: unknown): Record<string, unknown> | null {
  return typeof row === "object" && row !== null ? (row as Record<string, unknown>) : null;
}

function asIso(value: unknown): string | null {
  const date = value instanceof Date ? value : typeof value === "string" ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
}

function oneOf<T extends string>(allowed: readonly T[], raw: unknown, where: string): T {
  if (typeof raw === "string" && (allowed as readonly string[]).includes(raw)) return raw as T;
  throw new Error(`${where} returned ${JSON.stringify(raw)}`);
}

// --- invite mail --------------------------------------------------------------

export type InviteMailResult =
  | "ok"
  | "invalid"
  | "disabled"
  | "too_many"
  | "retry"
  | "mail_too_many"
  | "recipient_recent"
  | "quota";

const INVITE_MAIL_RESULTS: readonly InviteMailResult[] = [
  "ok",
  "invalid",
  "disabled",
  "too_many",
  "retry",
  "mail_too_many",
  "recipient_recent",
  "quota",
];

export type InviteMailed = {
  readonly result: InviteMailResult;
  readonly code: string | null;
  readonly expiresAt: string | null;
};

export function inviteMailStatement(username: string, code: string, recipientKey: string): Statement {
  return {
    text: "select * from accounts.invite_mail($1, $2, $3)",
    values: [username, code, recipientKey],
  };
}

export function parseInviteMailed(row: unknown): InviteMailed {
  const record = asRecord(row);
  const result = oneOf(INVITE_MAIL_RESULTS, record?.result, "accounts.invite_mail");
  if (result !== "ok") return { result, code: null, expiresAt: null };
  const code = record?.code;
  const expiresAt = asIso(record?.expires_at);
  if (typeof code !== "string" || !INVITE_CODE_PATTERN.test(code) || !expiresAt) {
    throw new Error("accounts.invite_mail returned ok without a link");
  }
  return { result, code, expiresAt };
}

const INVITE_MAIL_STATUS: Record<string, number> = {
  invalid: 400,
  disabled: 403,
  too_many: 429,
  mail_too_many: 429,
  recipient_recent: 409,
  quota: 503,
};

export function inviteMailStatusFor(result: string): number {
  return INVITE_MAIL_STATUS[result] ?? 500;
}

// --- recovery -----------------------------------------------------------------

export type RecoveryBeginResult = "ok" | "no_match" | "too_many" | "staff" | "rate_limited" | "quota";

const BEGIN_RESULTS: readonly RecoveryBeginResult[] = [
  "ok",
  "no_match",
  "too_many",
  "staff",
  "rate_limited",
  "quota",
];

export type RecoveryBegun = { readonly result: RecoveryBeginResult; readonly email: string | null };

export function recoveryBeginStatement(
  username: string,
  emailNormalized: string,
  tokenHash: string,
  ip: string,
): Statement {
  return {
    text: "select * from accounts.recovery_begin($1, $2, $3, $4)",
    values: [username, emailNormalized, tokenHash, ip],
  };
}

export function parseRecoveryBegun(row: unknown): RecoveryBegun {
  const record = asRecord(row);
  const result = oneOf(BEGIN_RESULTS, record?.result, "accounts.recovery_begin");
  if (result !== "ok") return { result, email: null };
  const email = record?.email;
  if (typeof email !== "string" || email === "") {
    throw new Error("accounts.recovery_begin returned ok without an address");
  }
  return { result, email };
}

/**
 * What the asker is told. The four answers that depend on the account all
 * read the same, so the form is not a way to learn an account's address.
 */
export function recoveryReply(result: RecoveryBeginResult): "sent" | "rate_limited" | "quota" {
  return result === "rate_limited" || result === "quota" ? result : "sent";
}

export type RecoveryAnswer = { readonly result: "ok" | "invalid"; readonly username: string | null };

export function recoveryCheckStatement(tokenHash: string): Statement {
  return { text: "select * from accounts.recovery_check($1)", values: [tokenHash] };
}

export function recoveryFinishStatement(tokenHash: string, newHash: string): Statement {
  return { text: "select * from accounts.recovery_finish($1, $2)", values: [tokenHash, newHash] };
}

export function parseRecoveryAnswer(row: unknown, where: string): RecoveryAnswer {
  const record = asRecord(row);
  const result = oneOf(["ok", "invalid"] as const, record?.result, where);
  if (result === "invalid") return { result, username: null };
  const username = record?.username;
  if (typeof username !== "string" || username === "") {
    throw new Error(`${where} returned ok without a username`);
  }
  return { result, username };
}
