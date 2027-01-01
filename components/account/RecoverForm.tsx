"use client";

import { useEffect, useState } from "react";

import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { isRecoveryToken } from "@/lib/mail/token-format";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/account/validation";

import styles from "./Account.module.css";

/**
 * The page a recovery email links to: `/account/recover#<token>`.
 *
 * The token is in the fragment, which the browser never sends anywhere, so
 * it is read here and posted. It is taken out of the address bar at once,
 * so it is not left in history or shown to somebody looking over a shoulder.
 */

const MESSAGES: Record<string, string> = {
  invalid: "This link has run out or has been used. Ask for a new one.",
  password_short: `A password must be at least ${PASSWORD_MIN} characters.`,
  password_long: `A password can be at most ${PASSWORD_MAX} characters.`,
  password_charset: "A password can only use characters you can type on the login screen.",
  origin: "That request did not come from this site. Reload the page.",
  unavailable: "Password reset is unavailable right now. Try again shortly.",
  bad_request: "Something went wrong sending that. Try again.",
};

type State =
  | { kind: "checking" }
  | { kind: "dead"; error: string }
  | { kind: "editing"; username: string; error?: string }
  | { kind: "submitting"; username: string }
  | { kind: "done"; username: string; signedIn: boolean };

async function codeOf(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  return (body as { error?: string } | null)?.error ?? "unavailable";
}

export default function RecoverForm() {
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<State>({ kind: "checking" });
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");

  useEffect(() => {
    const raw = window.location.hash.slice(1);
    if (raw) window.history.replaceState(null, "", window.location.pathname);

    // Asked in a callback, as any answer from outside React is: the fragment
    // is read once, and everything the page shows follows from the answer.
    async function check(): Promise<State> {
      if (!isRecoveryToken(raw)) return { kind: "dead", error: MESSAGES.invalid };
      try {
        const response = await fetch("/api/account/recover/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: raw }),
        });
        if (!response.ok) {
          const code = await codeOf(response);
          return { kind: "dead", error: MESSAGES[code] ?? MESSAGES.unavailable };
        }
        const body = (await response.json()) as { username?: string };
        return { kind: "editing", username: body.username ?? "" };
      } catch {
        return { kind: "dead", error: MESSAGES.unavailable };
      }
    }

    void check().then((answer) => {
      if (answer.kind === "editing") setToken(raw);
      setState(answer);
    });
  }, []);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (state.kind !== "editing" || !token) return;
    const { username } = state;
    if (next !== repeat) {
      setState({ kind: "editing", username, error: "The new passwords do not match." });
      return;
    }
    setState({ kind: "submitting", username });
    try {
      const response = await fetch("/api/account/recover/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword: next }),
      });
      if (response.ok) {
        const body = (await response.json()) as { signedIn?: boolean };
        setNext("");
        setRepeat("");
        setState({ kind: "done", username, signedIn: body.signedIn === true });
        return;
      }
      const code = await codeOf(response);
      if (code === "invalid") {
        setState({ kind: "dead", error: MESSAGES.invalid });
        return;
      }
      setState({ kind: "editing", username, error: MESSAGES[code] ?? MESSAGES.unavailable });
    } catch {
      setState({ kind: "editing", username, error: MESSAGES.unavailable });
    }
  }

  return (
    <>
      <TitleBox title="Choose a new password" links={[{ href: "/account/login", text: "Login" }]} />

      <Panel>
        <div className={styles.form}>
          {state.kind === "checking" ? (
            <p>Checking your link...</p>
          ) : state.kind === "dead" ? (
            <>
              <p className={styles.error} role="alert">
                {state.error}
              </p>
              <p className={styles.success}>
                <a className={frame.link} href="/account/forgot">
                  Ask for a new link
                </a>
              </p>
            </>
          ) : state.kind === "done" ? (
            <>
              <p className={styles.success} role="status">
                <b>Password changed.</b>
              </p>
              <p className={styles.note}>
                Use it in the game as well: it is the same account. Every browser that was signed in
                to <b>{state.username}</b> has been signed out
                {state.signedIn ? ", except this one." : ". Log in with the new password."}
              </p>
              <p className={styles.success}>
                <a className={frame.link} href={state.signedIn ? "/account" : "/account/login"}>
                  {state.signedIn ? "Go to the Account Centre" : "Log in"}
                </a>
              </p>
            </>
          ) : (
            <>
              <div className={styles.heading}>
                <b>New password for {state.username}</b>
              </div>
              <form onSubmit={onSubmit}>
                <input type="text" hidden readOnly autoComplete="username" value={state.username} />
                <div className={styles.fields}>
                  <label htmlFor="recover-password">New password:</label>
                  <input
                    id="recover-password"
                    type="password"
                    value={next}
                    minLength={PASSWORD_MIN}
                    maxLength={PASSWORD_MAX}
                    autoComplete="new-password"
                    autoFocus
                    required
                    onChange={(event) => setNext(event.target.value)}
                  />

                  <label htmlFor="recover-repeat">Repeat new password:</label>
                  <input
                    id="recover-repeat"
                    type="password"
                    value={repeat}
                    minLength={PASSWORD_MIN}
                    maxLength={PASSWORD_MAX}
                    autoComplete="new-password"
                    required
                    onChange={(event) => setRepeat(event.target.value)}
                  />
                </div>

                {state.kind === "editing" && state.error ? (
                  <p className={styles.error} role="alert">
                    {state.error}
                  </p>
                ) : null}

                <div className={styles.actions}>
                  <button className={styles.submit} type="submit" disabled={state.kind === "submitting"}>
                    {state.kind === "submitting" ? "Saving..." : "Set new password"}
                  </button>
                </div>
              </form>
              <p className={styles.note}>
                {PASSWORD_MIN} to {PASSWORD_MAX} characters. Passwords are not case-sensitive.
              </p>
            </>
          )}
        </div>
      </Panel>
    </>
  );
}
