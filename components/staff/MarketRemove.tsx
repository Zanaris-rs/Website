"use client";

import { useState } from "react";

import { marketMessage } from "@/lib/market/messages";

/** One listing's Remove control on `/staff/market`: a reason, then the call. */
export default function MarketRemove({ id }: { id: number }) {
  const [reason, setReason] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | { error: string }>("idle");

  async function remove() {
    setState("sending");
    try {
      const response = await fetch(`/api/staff/market/${id}/remove`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
        credentials: "same-origin",
      });
      if (response.ok) return setState("done");
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      setState({ error: marketMessage(body.error ?? "unavailable") });
    } catch {
      setState({ error: marketMessage("unavailable") });
    }
  }

  if (state === "done") return <span>Removed.</span>;
  return (
    <span>
      <input type="text" value={reason} maxLength={200} placeholder="Reason the player sees" aria-label="Reason" onChange={(event) => setReason(event.target.value)} />{" "}
      <button type="button" disabled={state === "sending" || reason.trim() === ""} onClick={remove}>
        Remove
      </button>
      {typeof state === "object" ? <span style={{ color: "#ff6b6b" }}> {state.error}</span> : null}
    </span>
  );
}
