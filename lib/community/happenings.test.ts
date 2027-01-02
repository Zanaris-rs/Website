import { describe, expect, it } from "vitest";

import type { DirectoryEntry } from "@/lib/adventurer-log/directory";
import type { ClanListing } from "@/lib/clans/queries";

import { daySince, HAPPENINGS_MAX, happenings, sinceText } from "./happenings";
import type { MarketLine, RecordRun } from "./now";

const entry = (username: string, at: string): DirectoryEntry => ({
  username,
  name: username,
  greeting: "",
  greetingColour: 0,
  greetingEffect: 0,
  at,
  icon: null,
  activity: "Posted an update",
  look: null,
});
const run = (username: string, at: string): RecordRun => ({ username, name: username, seconds: 300, duration: "5-minute", xp: 1000, rank: 1, at, look: null });
const offer = (id: number, at: string): MarketLine => ({ id, side: "sell", item: 379, quantity: 1, price: 250, username: "nel", name: "Nel", world: null, at, look: null });
const clan = (slug: string, createdAt: string): ClanListing => ({ name: slug, slug, motto: "", crest: 1187, members: 1, createdAt });

describe("happenings", () => {
  it("merges every kind, newest first", () => {
    const { items, missing } = happenings({
      recent: { ok: true, value: [entry("a", "2027-01-01T09:00:00Z")] },
      runs: { ok: true, value: [run("b", "2027-01-01T11:00:00Z")] },
      market: { ok: true, value: [offer(1, "2027-01-01T10:00:00Z")] },
      clans: { ok: true, value: [clan("c", "2026-12-01T10:00:00Z")] },
    });
    expect(items.map((item) => item.kind)).toEqual(["run", "offer", "log", "clan"]);
    expect(missing).toEqual([]);
  });

  it("names what could not be read, and keeps the rest", () => {
    const { items, missing } = happenings({
      recent: { ok: false },
      runs: { ok: true, value: [] },
      market: { ok: false },
      clans: { ok: true, value: [clan("c", "2026-12-01T10:00:00Z")] },
    });
    expect(items.map((item) => item.kind)).toEqual(["clan"]);
    expect(missing).toEqual(["Adventurer Logs", "The market"]);
  });

  it("stops at a pane's worth", () => {
    const many = Array.from({ length: 20 }, (_, i) => entry(`p${i}`, `2027-01-01T10:${String(i).padStart(2, "0")}:00Z`));
    const { items } = happenings({ recent: { ok: true, value: many }, runs: { ok: true, value: [] }, market: { ok: true, value: [] }, clans: { ok: true, value: [] } });
    expect(items).toHaveLength(HAPPENINGS_MAX);
    expect(items[0]).toMatchObject({ kind: "log", at: "2027-01-01T10:19:00Z" });
  });
});

describe("sinceText", () => {
  const now = Date.parse("2027-01-02T12:00:00Z");
  it("says how long ago, shortly", () => {
    expect(sinceText("2027-01-02T11:59:30Z", now)).toBe("just now");
    expect(sinceText("2027-01-02T11:45:00Z", now)).toBe("15 min ago");
    expect(sinceText("2027-01-02T11:00:00Z", now)).toBe("an hour ago");
    expect(sinceText("2027-01-02T07:00:00Z", now)).toBe("5 hours ago");
    expect(sinceText("2027-01-01T10:00:00Z", now)).toBe("yesterday");
    expect(sinceText("2026-12-28T10:00:00Z", now)).toBe("5 days ago");
    expect(sinceText("2026-09-05T10:00:00Z", now)).toBe("5 Sept");
    expect(sinceText("not a time", now)).toBe("");
  });
});

describe("daySince", () => {
  const now = Date.parse("2027-01-02T12:00:00Z");
  it("says a post's day against today", () => {
    expect(daySince("2027-01-02", now)).toBe("today");
    expect(daySince("2027-01-01", now)).toBe("yesterday");
    expect(daySince("2026-12-30", now)).toBe("3 days ago");
    expect(daySince("2026-09-05", now)).toBe("5 Sept");
  });
});
