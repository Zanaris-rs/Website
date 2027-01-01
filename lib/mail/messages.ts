import { joinPath } from "@/lib/invite/format";
import { SITE_NAME } from "@/lib/site";

/**
 * The words of the two messages the site sends, as plain text and as a
 * plain HTML twin of it. Pure, so the tests can read them.
 *
 * Every link is built from `origin`, which the route takes from `SITE_URL`
 * and never from the request (see `lib/site-url.ts`). Anything a player typed
 * that ends up in a message (a username) is escaped for the HTML half.
 */

export type Built = { subject: string; text: string; html: string };

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/** A stored username as the game shows it: `bob_smith` -> `Bob Smith`. */
export function displayName(username: string): string {
  return username
    .split("_")
    .filter((part) => part !== "")
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

/** "15 January 2027", in UTC, which is what the site's times are. */
export function mailDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function html(paragraphs: readonly string[], link: { href: string; text: string }, linkAfter: number): string {
  const body: string[] = [];
  paragraphs.forEach((p, i) => {
    body.push(`<p>${p}</p>`);
    if (i === linkAfter) {
      body.push(
        `<p><a href="${escapeHtml(link.href)}" style="color:#e0a000;font-weight:bold">${escapeHtml(link.text)}</a></p>`,
      );
    }
  });
  return [
    "<!doctype html>",
    '<html><body style="margin:0;padding:24px;background:#1b1712;color:#e8dcc0;font-family:Verdana,Arial,sans-serif;font-size:14px;line-height:1.5">',
    '<div style="max-width:520px;margin:0 auto">',
    `<p style="font-size:18px;font-weight:bold;color:#ffb000">${SITE_NAME}</p>`,
    ...body,
    "</div></body></html>",
  ].join("\n");
}

export function inviteMessage(input: {
  origin: string;
  inviter: string;
  code: string;
  expiresAt: string;
}): Built {
  const who = displayName(input.inviter);
  const link = `${input.origin}${joinPath(input.code)}`;
  const until = mailDate(input.expiresAt);

  const subject = `${who} has invited you to ${SITE_NAME}`;
  const text = [
    `${who} has invited you to ${SITE_NAME}, an invite-only world of 2004.`,
    "",
    "Make your account here:",
    link,
    "",
    `The link lets one person in, and stops working on ${until}.`,
    "",
    `You got this because ${who} typed your address on ${SITE_NAME}. It has not been added to any list. If you don't want an account, ignore this email.`,
  ].join("\n");

  const whoHtml = escapeHtml(who);
  return {
    subject,
    text,
    html: html(
      [
        `${whoHtml} has invited you to ${SITE_NAME}, an invite-only world of 2004.`,
        "Make your account here:",
        `The link lets one person in, and stops working on ${until}.`,
        `<span style="color:#a89c80;font-size:12px">You got this because ${whoHtml} typed your address on ${SITE_NAME}. It has not been added to any list. If you don't want an account, ignore this email.</span>`,
      ],
      { href: link, text: link },
      1,
    ),
  };
}

export const RECOVERY_MINUTES = 30;

export function recoveryMessage(input: { origin: string; username: string; token: string }): Built {
  const who = displayName(input.username);
  const link = `${input.origin}/account/recover#${input.token}`;

  const subject = `Reset your ${SITE_NAME} password`;
  const text = [
    `Somebody asked to reset the password of the ${SITE_NAME} account ${who}.`,
    "",
    "Choose a new password here:",
    link,
    "",
    `The link works once, for ${RECOVERY_MINUTES} minutes. The new password is the one the game takes too.`,
    "",
    "If you didn't ask, ignore this email. Your password stays as it is.",
  ].join("\n");

  const whoHtml = escapeHtml(who);
  return {
    subject,
    text,
    html: html(
      [
        `Somebody asked to reset the password of the ${SITE_NAME} account <b>${whoHtml}</b>.`,
        "Choose a new password here:",
        `The link works once, for ${RECOVERY_MINUTES} minutes. The new password is the one the game takes too.`,
        `<span style="color:#a89c80;font-size:12px">If you didn't ask, ignore this email. Your password stays as it is.</span>`,
      ],
      { href: link, text: "Choose a new password" },
      1,
    ),
  };
}
