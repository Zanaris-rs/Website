import { describe, expect, it, vi } from "vitest";

import {
  hashRecoveryToken,
  isRecoveryToken,
  newRecoveryToken,
  recipientKey,
} from "./keys";
import { displayName, escapeHtml, inviteMessage, mailDate, recoveryMessage } from "./messages";
import {
  inviteMailStatement,
  inviteMailStatusFor,
  parseInviteMailed,
  parseRecoveryAnswer,
  parseRecoveryBegun,
  recoveryBeginStatement,
  recoveryCheckStatement,
  recoveryFinishStatement,
  recoveryReply,
} from "./queries";
import { DEFAULT_FROM, RESEND_URL, mailConfigured, mailSettings, sendMail } from "./resend";

describe("mailSettings", () => {
  it("is off without a key, whatever else is set", () => {
    expect(mailSettings({})).toBeNull();
    expect(mailSettings({ RESEND_API_KEY: "  ", MAIL_FROM: "a@b.c" })).toBeNull();
    expect(mailConfigured({})).toBe(false);
  });

  it("defaults the sender", () => {
    expect(mailSettings({ RESEND_API_KEY: "re_x" })).toEqual({ apiKey: "re_x", from: DEFAULT_FROM });
    expect(mailSettings({ RESEND_API_KEY: "re_x", MAIL_FROM: " Z <z@mail.zanaris.rs> " })?.from).toBe(
      "Z <z@mail.zanaris.rs>",
    );
  });
});

describe("sendMail", () => {
  const message = { to: "a@example.com", subject: "s", text: "t", html: "<p>t</p>", idempotencyKey: "k1" };
  const settings = { apiKey: "re_test", from: DEFAULT_FROM };

  it("posts one message to Resend with the key and the idempotency key", async () => {
    const fetcher = vi.fn(async () => Response.json({ id: "em_1" }));
    const result = await sendMail(message, settings, fetcher as unknown as typeof fetch);
    expect(result).toEqual({ ok: true, id: "em_1" });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(RESEND_URL);
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_test");
    expect(headers["Idempotency-Key"]).toBe("k1");
    expect(JSON.parse(init.body as string)).toEqual({
      from: DEFAULT_FROM,
      to: ["a@example.com"],
      subject: "s",
      text: "t",
      html: "<p>t</p>",
    });
  });

  it("reports a refusal, a network failure and mail being off without throwing", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const refused = vi.fn(async () => new Response('{"message":"domain not verified"}', { status: 403 }));
    expect(await sendMail(message, settings, refused as unknown as typeof fetch)).toEqual({
      ok: false,
      reason: "refused",
      status: 403,
    });
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await sendMail(message, settings, down as unknown as typeof fetch)).toEqual({
      ok: false,
      reason: "network",
    });
    expect(await sendMail(message, null)).toEqual({ ok: false, reason: "off" });
    error.mockRestore();
  });
});

describe("keys", () => {
  it("makes a 43-character token and stores only its SHA-256", () => {
    const { token, hash } = newRecoveryToken();
    expect(isRecoveryToken(token)).toBe(true);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRecoveryToken(token)).toBe(hash);
    expect(newRecoveryToken().token).not.toBe(token);
  });

  it("refuses anything that is not a token", () => {
    expect(isRecoveryToken("")).toBe(false);
    expect(isRecoveryToken("a".repeat(42))).toBe(false);
    expect(isRecoveryToken("a".repeat(43) + "#")).toBe(false);
    expect(isRecoveryToken(null)).toBe(false);
  });

  it("keys an address under the secret, not as a plain hash", () => {
    const key = recipientKey("bob@example.com", "s".repeat(32));
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(recipientKey("bob@example.com", "s".repeat(32))).toBe(key);
    expect(recipientKey("bob@example.com", "t".repeat(32))).not.toBe(key);
    expect(key).not.toBe(hashRecoveryToken("bob@example.com"));
  });
});

describe("messages", () => {
  it("shows names as the game does and escapes what goes into HTML", () => {
    expect(displayName("bob_smith")).toBe("Bob Smith");
    expect(escapeHtml(`<a href="x">&'`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;");
    expect(mailDate("2027-01-15T23:30:00.000Z")).toBe("15 January 2027");
  });

  it("puts the formatted join link and the expiry in the invite", () => {
    const built = inviteMessage({
      origin: "https://zanaris.rs",
      inviter: "bob_smith",
      code: "0123456789ABCDEF",
      expiresAt: "2027-01-15T10:00:00.000Z",
    });
    expect(built.subject).toBe("Bob Smith has invited you to Zanaris");
    expect(built.text).toContain("https://zanaris.rs/join/0123-4567-89AB-CDEF");
    expect(built.text).toContain("15 January 2027");
    expect(built.html).toContain('href="https://zanaris.rs/join/0123-4567-89AB-CDEF"');
  });

  it("carries the recovery token in the fragment, never the query", () => {
    const token = "A".repeat(43);
    const built = recoveryMessage({ origin: "https://zanaris.rs", username: "bob", token });
    expect(built.text).toContain(`https://zanaris.rs/account/recover#${token}`);
    expect(built.html).toContain(`href="https://zanaris.rs/account/recover#${token}"`);
    expect(built.text).not.toContain("?");
    expect(built.text).toContain("30 minutes");
  });
});

describe("queries", () => {
  it("builds every statement with placeholders only", () => {
    expect(inviteMailStatement("bob", "C", "K")).toEqual({
      text: "select * from accounts.invite_mail($1, $2, $3)",
      values: ["bob", "C", "K"],
    });
    expect(recoveryBeginStatement("bob", "b@x.com", "H", "1.2.3.4")).toEqual({
      text: "select * from accounts.recovery_begin($1, $2, $3, $4)",
      values: ["bob", "b@x.com", "H", "1.2.3.4"],
    });
    expect(recoveryCheckStatement("H").text).toBe("select * from accounts.recovery_check($1)");
    expect(recoveryFinishStatement("H", "N").values).toEqual(["H", "N"]);
  });

  it("parses invite_mail and refuses an answer nobody documented", () => {
    expect(parseInviteMailed({ result: "quota", code: null, expires_at: null })).toEqual({
      result: "quota",
      code: null,
      expiresAt: null,
    });
    expect(
      parseInviteMailed({ result: "ok", code: "0123456789ABCDEF", expires_at: new Date("2027-01-15T00:00:00Z") }),
    ).toEqual({ result: "ok", code: "0123456789ABCDEF", expiresAt: "2027-01-15T00:00:00.000Z" });
    expect(() => parseInviteMailed({ result: "ok", code: "bad", expires_at: null })).toThrow();
    expect(() => parseInviteMailed({ result: "what" })).toThrow();
    expect(inviteMailStatusFor("recipient_recent")).toBe(409);
    expect(inviteMailStatusFor("quota")).toBe(503);
  });

  it("tells the asker the same thing whether or not the account matched", () => {
    expect(parseRecoveryBegun({ result: "ok", email: "Bob@X.com" })).toEqual({ result: "ok", email: "Bob@X.com" });
    expect(() => parseRecoveryBegun({ result: "ok", email: null })).toThrow();
    for (const result of ["ok", "no_match", "too_many", "staff"] as const) {
      expect(recoveryReply(result)).toBe("sent");
    }
    expect(recoveryReply("rate_limited")).toBe("rate_limited");
    expect(recoveryReply("quota")).toBe("quota");
  });

  it("parses check and finish", () => {
    expect(parseRecoveryAnswer({ result: "ok", username: "bob" }, "f")).toEqual({ result: "ok", username: "bob" });
    expect(parseRecoveryAnswer({ result: "invalid", username: null }, "f")).toEqual({
      result: "invalid",
      username: null,
    });
    expect(() => parseRecoveryAnswer({ result: "ok", username: "" }, "f")).toThrow();
  });
});
