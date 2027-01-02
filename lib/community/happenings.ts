import type { DirectoryEntry } from "@/lib/adventurer-log/directory";
import type { ClanListing } from "@/lib/clans/queries";

import type { HubBox } from "./hub";
import type { MarketLine, RecordRun } from "./now";

/**
 * What is going on, in one list for a glance from beside the game: the
 * latest from the logs, runs onto the record boards, market offers and new
 * clans, newest first. Each kind is already a few rows (`HUB_RECENT`,
 * `NOW_RUNS`, `NOW_MARKET`, `NOW_CLANS`), so no one kind crowds the rest out.
 *
 * Pure: the Square's view draws it, and the tests hold it.
 */

export type Happening =
  | { kind: "log"; at: string; entry: DirectoryEntry }
  | { kind: "run"; at: string; run: RecordRun }
  | { kind: "offer"; at: string; offer: MarketLine }
  | { kind: "clan"; at: string; clan: ClanListing };

/** The longest the list grows: a pane's worth, not a feed. */
export const HAPPENINGS_MAX = 10;

export type HappeningSources = {
  recent: HubBox<DirectoryEntry[]>;
  runs: HubBox<RecordRun[]>;
  market: HubBox<MarketLine[]>;
  clans: HubBox<ClanListing[]>;
};

/** What could not be read, in the words a line under the list uses. */
export type Missing = "Adventurer Logs" | "Records" | "The market" | "Clans";

/** Every source that was read, merged newest first, and the names of those that were not. */
export function happenings(from: HappeningSources): { items: Happening[]; missing: Missing[] } {
  const items: Happening[] = [];
  const missing: Missing[] = [];
  if (from.recent.ok) for (const entry of from.recent.value) items.push({ kind: "log", at: entry.at, entry });
  else missing.push("Adventurer Logs");
  if (from.runs.ok) for (const run of from.runs.value) items.push({ kind: "run", at: run.at, run });
  else missing.push("Records");
  if (from.market.ok) for (const offer of from.market.value) items.push({ kind: "offer", at: offer.at, offer });
  else missing.push("The market");
  if (from.clans.ok) for (const clan of from.clans.value) items.push({ kind: "clan", at: clan.createdAt, clan });
  else missing.push("Clans");
  // A time that will not parse sorts last rather than throwing.
  const time = (h: Happening) => Date.parse(h.at) || 0;
  items.sort((a, b) => time(b) - time(a));
  return { items: items.slice(0, HAPPENINGS_MAX), missing };
}

/**
 * "just now", "5 min ago", "3 hours ago", "2 days ago", and the date past a
 * fortnight: short enough to read across the room.
 */
export function sinceText(iso: string, now: number): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 2) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "an hour ago" : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days < 14) return days === 1 ? "yesterday" : `${days} days ago`;
  return new Date(then).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** A news post's day (`YYYY-MM-DD`, UTC) against now: "today", "yesterday", "3 days ago", or the date. */
export function daySince(date: string, now: number): string {
  const then = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(then)) return "";
  const days = Math.floor(now / 86_400_000) - Math.floor(then / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  return new Date(then).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}
