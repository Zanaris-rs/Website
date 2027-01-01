import { withFreshness } from "@/lib/market/client";
import { marketMessage } from "@/lib/market/messages";

let lastWrite: number | null = null;

/** A board read, past the edge's cache for a minute after this browser wrote. */
export function fresh(url: string): string {
  return withFreshness(url, lastWrite, Date.now());
}

export type Sent = { ok: true; body: Record<string, unknown> } | { ok: false; error: string };

/**
 * One write to the market API, from the site's pages and the app's pane
 * alike: the answer's body when it worked, or what a player should read when
 * it did not.
 */
export async function sendMarket(url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown): Promise<Sent> {
  try {
    const response = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const answer = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (response.ok && answer) {
      lastWrite = Date.now();
      return { ok: true, body: answer };
    }
    return { ok: false, error: marketMessage(typeof answer?.error === "string" ? answer.error : "unavailable") };
  } catch {
    return { ok: false, error: marketMessage("unavailable") };
  }
}
