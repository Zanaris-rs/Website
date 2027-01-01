"use client";

/* eslint-disable @next/next/no-img-element --
   Kit sprites and chatheads: pixel art at its exact size, a few hundred bytes
   each. `next/image` would re-encode and lazy-load them for nothing; the
   site’s own exemption (components/site/Tile.tsx) is for the same reason. */

import { useEffect, useRef, useState } from "react";

import Script from "next/script";

import { turnstileSiteKey } from "@/lib/account/site-key";
import { submitState } from "@/lib/account/submit";
import { TURNSTILE_LOGIN_ACTION } from "@/lib/account/turnstile";
import { PASSWORD_MAX_TYPED } from "@/lib/account/validation";

import s from "./Play.module.css";

/**
 * The website login, as a menu under the bar’s Log in button.
 *
 * The same request the login page makes (`/api/account/login`), so the same
 * rules, the same anti-bot check and the same cookie. What it does not do is
 * reload the page: that would restart the game. On success it hands control
 * back and the window reads the account in place.
 *
 * It says plainly what it signs you in to. The game’s client is upstream’s and
 * has its own login screen; this is the website’s, for messages, invites and
 * your log.
 */

const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

const MESSAGES: Record<string, string> = {
  bad_credentials: "Wrong username or password.",
  rate_limited: "Too many attempts. Wait 15 minutes.",
  turnstile: "The anti-bot check did not pass. Try again.",
  username_format: "A username is 1 to 12 characters: letters, numbers, spaces and underscores.",
  username_unencodable: "That username has no letters or numbers in it.",
  origin: "That request did not come from this site.",
  unavailable: "Login is unavailable right now. Try again shortly.",
  bad_request: "Something went wrong sending that. Try again.",
};

export default function LoginMenu({
  onSignedIn,
  onInvite,
  onForgot,
  style,
}: {
  onSignedIn: () => Promise<void>;
  onInvite: () => void;
  /** Opens the forgotten-password page in a pane. */
  onForgot: () => void;
  style?: React.CSSProperties;
}) {
  const siteKey = turnstileSiteKey(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scriptReady, setScriptReady] = useState(() => typeof window !== "undefined" && Boolean(window.turnstile));
  const widgetRef = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!scriptReady || !siteKey || widgetId.current !== undefined) return;
    const element = widgetRef.current;
    if (!element || !window.turnstile) return;
    widgetId.current = window.turnstile.render(element, {
      sitekey: siteKey,
      action: TURNSTILE_LOGIN_ACTION,
      theme: "dark",
      appearance: "interaction-only",
      callback: (value: string) => setToken(value),
      "expired-callback": () => setToken(null),
      "error-callback": () => setToken(null),
    });
    return () => {
      const api = window.turnstile as { remove?: (id: string) => void } | undefined;
      if (widgetId.current !== undefined) api?.remove?.(widgetId.current);
      widgetId.current = undefined;
    };
  }, [scriptReady, siteKey]);

  const submit = submitState({ configured: Boolean(siteKey), token, submitting: busy, labels: { idle: "Log in", busy: "Logging in…" } });
  // The shared wording for the wait reads like an error in red; this one does not.
  const label = !busy && siteKey && token === null ? "Checking you’re not a bot…" : submit.label;

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/account/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, turnstileToken: token }),
      });
      if (response.ok) {
        await onSignedIn();
        return;
      }
      const body: unknown = await response.json().catch(() => null);
      const code = (body as { error?: string } | null)?.error ?? "unavailable";
      setError(MESSAGES[code] ?? "Login failed. Try again.");
    } catch {
      setError(MESSAGES.unavailable);
    } finally {
      setBusy(false);
      window.turnstile?.reset(widgetId.current);
      setToken(null);
    }
  }

  return (
    <div className={s.menu} style={{ ...style, width: 320 }} role="dialog" aria-label="Log in to zanaris.rs">
      <Script src={TURNSTILE_SRC} strategy="afterInteractive" onLoad={() => setScriptReady(true)} />
      <div className={s.menuH}>Log in to zanaris.rs</div>
      <form onSubmit={onSubmit} className={s.col} style={{ padding: "4px 14px 10px" }}>
        <p className={`${s.p} ${s.small} ${s.dim}`}>
          The same name and password as the game. It opens your Adventurer Log, clan and messages here and names you in chat; the game still logs in on its own screen.
        </p>
        <label className={s.lbl}>
          Username
          <input
            className={s.input}
            value={username}
            maxLength={12}
            autoComplete="username"
            autoFocus
            required
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <label className={s.lbl}>
          Password
          <input
            className={s.input}
            type="password"
            value={password}
            maxLength={PASSWORD_MAX_TYPED}
            autoComplete="current-password"
            required
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {siteKey ? <div ref={widgetRef} /> : <p className={s.err}>Login is closed: the anti-bot check is not configured.</p>}
        {error ? (
          <p className={s.err} role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className={`${s.btn} ${s.btnRed}`} disabled={submit.disabled}>
          {label}
        </button>
        <p className={`${s.p} ${s.small} ${s.faint}`}>
          Passwords are not case-sensitive.{" "}
          <button type="button" className={s.inlineLink} onClick={onForgot}>
            Forgotten it?
          </button>
        </p>
      </form>
      <div className={s.menuS} />
      <button type="button" className={s.menuI} onClick={onInvite}>
        <img src="/play/img/2528.png" alt="" />
        No account yet? I have an invite link
        <span className={s.menuR}>opens Welcome</span>
      </button>
    </div>
  );
}
