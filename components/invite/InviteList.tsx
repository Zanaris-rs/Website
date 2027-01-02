"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { usePlaceNav } from "@/components/site/PlaceNav";

import account from "@/components/account/Account.module.css";
import { joinPath } from "@/lib/invite/format";
import type { InviteView } from "@/lib/invite/view";

import styles from "./InviteList.module.css";

/**
 * The list, the Create button, the "email a link" form when the site can send
 * mail, and a Copy and a Cancel per unused link. After
 * any change the server page is re-read with `router.refresh()` rather than
 * patched in place, so what is shown is always what the database says.
 */

const MESSAGES: Record<string, string> = {
  disabled: "Inviting isn't enabled for your account.",
  too_many: "You already have twenty unused links (or made a hundred today). Use or cancel some first.",
  not_found: "That link no longer works, so there is nothing to cancel.",
  already_claimed: "Somebody has already used that link.",
  session_expired: "You are signed out. Log in again.",
  origin: "That request did not come from this site. Reload the page.",
  unavailable: "Invite links are unavailable right now. Try again shortly.",
  // the email form's own answers
  mail_too_many: "You have emailed ten invites today. Make a link and send it yourself, or wait until tomorrow.",
  recipient_recent: "That address was sent an invite in the last week.",
  quota: "The site has sent all the invite emails it can for today. Make a link and send it yourself.",
  mail_off: "The site can't send email right now. Make a link and send it yourself.",
  email_format: "That doesn't look like an email address.",
  email_disposable: "That is a throwaway address. Use a real one.",
  email_no_mx: "That address's domain can't receive email. Check the spelling.",
  bad_request: "Something went wrong sending that. Try again.",
};

type Busy = { kind: "idle" } | { kind: "working" } | { kind: "failed"; error: string };

async function errorOf(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  const code = (body as { error?: string } | null)?.error ?? "unavailable";
  return MESSAGES[code] ?? MESSAGES.unavailable;
}

export default function InviteList({
  enabled,
  invites,
  mail,
}: {
  enabled: boolean;
  invites: readonly InviteView[];
  mail: boolean;
}) {
  const router = useRouter();
  const place = usePlaceNav();
  const refresh = () => (place ? place.reload() : router.refresh());
  const [busy, setBusy] = useState<Busy>({ kind: "idle" });
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const [emailed, setEmailed] = useState<{ to: string; sent: boolean; url: string } | null>(null);

  function urlFor(path: string): string {
    return `${window.location.origin}${path}`;
  }

  async function create() {
    if (busy.kind === "working") return;
    setBusy({ kind: "working" });
    try {
      const response = await fetch("/api/account/invites", { method: "POST" });
      if (!response.ok) {
        setBusy({ kind: "failed", error: await errorOf(response) });
        return;
      }
      const body = (await response.json()) as { code?: string };
      setFresh(body.code ? urlFor(joinPath(body.code)) : null);
      setBusy({ kind: "idle" });
      refresh();
    } catch {
      setBusy({ kind: "failed", error: MESSAGES.unavailable });
    }
  }

  async function email(event: React.FormEvent) {
    event.preventDefault();
    if (busy.kind === "working") return;
    setBusy({ kind: "working" });
    setEmailed(null);
    try {
      const response = await fetch("/api/account/invites/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address }),
      });
      if (!response.ok) {
        setBusy({ kind: "failed", error: await errorOf(response) });
        return;
      }
      const body = (await response.json()) as { code?: string; sent?: boolean };
      setEmailed({ to: address.trim(), sent: body.sent === true, url: body.code ? urlFor(joinPath(body.code)) : "" });
      setAddress("");
      setBusy({ kind: "idle" });
      refresh();
    } catch {
      setBusy({ kind: "failed", error: MESSAGES.unavailable });
    }
  }

  async function cancel(code: string) {
    if (busy.kind === "working") return;
    setBusy({ kind: "working" });
    try {
      const response = await fetch(
        `/api/account/invites/${encodeURIComponent(code)}/revoke`,
        { method: "POST" },
      );
      if (!response.ok) {
        setBusy({ kind: "failed", error: await errorOf(response) });
        return;
      }
      setBusy({ kind: "idle" });
      refresh();
    } catch {
      setBusy({ kind: "failed", error: MESSAGES.unavailable });
    }
  }

  async function copy(path: string) {
    const url = urlFor(path);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(path);
    } catch {
      // No clipboard permission: the link is on screen to copy by hand.
      setCopied(null);
    }
  }

  return (
    <>
      {enabled ? (
        <div className={account.actions}>
          <button
            className={account.submit}
            type="button"
            onClick={create}
            disabled={busy.kind === "working"}
          >
            {busy.kind === "working" ? "Working..." : "Create an invite link"}
          </button>
        </div>
      ) : null}

      {enabled && mail ? (
        <form className={styles.emailForm} onSubmit={email}>
          <label htmlFor="invite-email">Or email one:</label>
          <input
            id="invite-email"
            type="email"
            value={address}
            maxLength={254}
            placeholder="friend@example.com"
            autoComplete="off"
            required
            onChange={(event) => setAddress(event.target.value)}
          />
          <button className={account.submit} type="submit" disabled={busy.kind === "working"}>
            Send
          </button>
        </form>
      ) : null}

      {emailed ? (
        emailed.sent ? (
          <p className={account.success} role="status">
            Invite sent to <b>{emailed.to}</b>. The link is in your list below.
          </p>
        ) : (
          <p className={account.error} role="alert">
            The link was made but the email could not be sent. Copy it and send it yourself:{" "}
            <code>{emailed.url}</code>
          </p>
        )
      ) : null}

      {fresh ? (
        <p className={account.success} role="status">
          New link: <code>{fresh}</code>
        </p>
      ) : null}

      {busy.kind === "failed" ? (
        <p className={account.error} role="alert">
          {busy.error}
        </p>
      ) : null}

      {invites.length === 0 ? (
        <p className={account.note}>You have not made any links yet.</p>
      ) : (
        <div className={account.scroller}>
          <table className={account.logins}>
            <thead>
              <tr>
                <th>Link</th>
                <th>Status</th>
                <th>Made</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {invites.map((invite) => (
                <tr key={invite.code}>
                  <td className={styles.code}>
                    <code>{invite.display}</code>
                  </td>
                  <td>
                    {invite.label}
                    <br />
                    <span className={account.note}>{invite.detail}</span>
                  </td>
                  <td>{invite.created}</td>
                  <td>
                    {invite.shareable && enabled ? (
                      <>
                        <button
                          type="button"
                          className={styles.linkButton}
                          onClick={() => copy(invite.path)}
                        >
                          {copied === invite.path ? "Copied" : "Copy link"}
                        </button>{" "}
                        <button
                          type="button"
                          className={styles.linkButton}
                          onClick={() => cancel(invite.code)}
                          disabled={busy.kind === "working"}
                        >
                          Cancel
                        </button>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
