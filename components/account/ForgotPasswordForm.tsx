"use client";

import { useEffect, useRef, useState } from "react";

import Script from "next/script";

import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { turnstileSiteKey } from "@/lib/account/site-key";
import { TURNSTILE_RECOVER_ACTION } from "@/lib/account/turnstile";

import styles from "./Account.module.css";

/**
 * "Forgotten your password?": a username and the account's email, and a link
 * by mail if the two match.
 *
 * The answer after sending is the same whether or not they matched, because
 * the route's is (see `app/api/account/recover/route.ts`). The page says so
 * in words a player can act on rather than pretending a message is certainly
 * on its way.
 */

const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

const MESSAGES: Record<string, string> = {
  rate_limited: "Too many requests. Wait an hour and try again.",
  mail_busy: "The site has sent all the email it can for today. Try again tomorrow, or ask staff.",
  mail_off: "Password reset by email isn't switched on. Staff can reset your password.",
  turnstile:
    "The anti-bot check did not pass. Reload the page and try again; if it keeps failing, staff need to know.",
  username_format: "A username is 1 to 12 characters: letters, numbers, spaces and underscores.",
  username_unencodable: "That username has no letters or numbers in it.",
  email_format: "That doesn't look like an email address.",
  origin: "That request did not come from this site. Reload the page.",
  unavailable: "Password reset is unavailable right now. Try again shortly.",
  bad_request: "Something went wrong sending that. Try again.",
};

type State =
  | { kind: "editing" }
  | { kind: "submitting" }
  | { kind: "failed"; error: string }
  | { kind: "sent"; username: string };

export default function ForgotPasswordForm({ mail }: { mail: boolean }) {
  const siteKey = turnstileSiteKey(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<State>({ kind: "editing" });
  const [scriptReady, setScriptReady] = useState(false);

  const widgetRef = useRef<HTMLDivElement>(null);
  const renderedRef = useRef(false);
  const widgetIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!mail || !scriptReady || !siteKey || renderedRef.current) return;
    const element = widgetRef.current;
    if (!element || !window.turnstile) return;

    renderedRef.current = true;
    widgetIdRef.current = window.turnstile.render(element, {
      sitekey: siteKey,
      action: TURNSTILE_RECOVER_ACTION,
      theme: "dark",
      appearance: "interaction-only",
      callback: (value) => setToken(value),
      "expired-callback": () => setToken(null),
      "error-callback": () => setToken(null),
    });
  }, [mail, scriptReady, siteKey]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (state.kind === "submitting") return;

    setState({ kind: "submitting" });
    try {
      const response = await fetch("/api/account/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, email, turnstileToken: token }),
      });
      if (response.ok) {
        setState({ kind: "sent", username });
        return;
      }
      const body: unknown = await response.json().catch(() => null);
      const code = (body as { error?: string } | null)?.error ?? "unavailable";
      setState({ kind: "failed", error: MESSAGES[code] ?? MESSAGES.unavailable });
    } catch {
      setState({ kind: "failed", error: MESSAGES.unavailable });
    } finally {
      window.turnstile?.reset(widgetIdRef.current);
      setToken(null);
    }
  }

  const waiting = state.kind === "submitting";
  const ready = Boolean(siteKey) && token !== null && !waiting;

  return (
    <>
      <TitleBox title="Forgotten password" links={[{ href: "/account/login", text: "Login" }]} />

      <Panel>
        <div className={styles.form}>
          <div className={styles.heading}>
            <b>Reset your password</b>
          </div>

          {!mail ? (
            <>
              <p>{MESSAGES.mail_off}</p>
              <p className={styles.note}>
                Open a ticket from any account, or ask a member of staff in the game.
              </p>
            </>
          ) : state.kind === "sent" ? (
            <>
              <p className={styles.success} role="status">
                <b>Check your email.</b>
              </p>
              <p>
                If the account <b>{state.username}</b> has that email address, a link to choose a new
                password is on its way. It works once, for 30 minutes.
              </p>
              <p className={styles.note}>
                Nothing after a few minutes? Look in your spam folder, and check the name and address
                are the ones you registered with. Staff accounts are reset by staff, not by email.
              </p>
              <p className={styles.success}>
                <a className={frame.link} href="/account/login">
                  Back to login
                </a>
              </p>
            </>
          ) : (
            <>
              <Script src={TURNSTILE_SRC} strategy="afterInteractive" onLoad={() => setScriptReady(true)} />
              <p>
                Give your username and the email address on the account. If they match, we&apos;ll
                email you a link to choose a new password.
              </p>
              <form onSubmit={onSubmit}>
                <div className={styles.fields}>
                  <label htmlFor="forgot-username">Username:</label>
                  <input
                    id="forgot-username"
                    type="text"
                    value={username}
                    maxLength={12}
                    autoComplete="username"
                    autoFocus
                    required
                    onChange={(event) => setUsername(event.target.value)}
                  />

                  <label htmlFor="forgot-email">Email:</label>
                  <input
                    id="forgot-email"
                    type="email"
                    value={email}
                    maxLength={254}
                    autoComplete="email"
                    required
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </div>

                {siteKey ? (
                  <div className={styles.turnstile} ref={widgetRef} />
                ) : (
                  <p className={styles.error} role="status">
                    Password reset is closed: the anti-bot check is not configured.
                  </p>
                )}

                {state.kind === "failed" && (
                  <p className={styles.error} role="alert">
                    {state.error}
                  </p>
                )}

                <div className={styles.actions}>
                  <button className={styles.submit} type="submit" disabled={!ready}>
                    {waiting ? "Sending..." : token === null && siteKey ? "Checking..." : "Send me a link"}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </Panel>
    </>
  );
}
