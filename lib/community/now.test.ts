import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { query } from "@/lib/db";

import { loadNow, loadRecordRuns, loadWorldCounts } from "./now";

// `server-only` throws outside a React Server build; the test is the server.
vi.mock("server-only", () => ({}));

/** Answers by statement; a key's Error is thrown instead. */
const answer = vi.hoisted(() => ({ by: null as ((text: string, values: readonly unknown[]) => unknown[]) | null }));
vi.mock("@/lib/db", () => ({
  query: vi.fn(async (text: string, values: readonly unknown[] = []) => {
    if (!answer.by) throw new Error("no answers set");
    return answer.by(text, values);
  }),
}));
vi.mock("@/lib/outfits/looks", () => ({ chatheadLooks: vi.fn(async () => new Map()) }));
vi.mock("@/lib/news", () => ({
  readAllPosts: () => [
    { slug: "second", title: "Second post", date: "2026-12-30", category: { slug: "website", name: "Website" }, body: "" },
    { slug: "first", title: "First post", date: "2026-09-05", category: { slug: "website", name: "Website" }, body: "" },
  ],
}));
vi.mock("@/public/worlds.json", () => ({
  default: [
    { id: 1, name: "World 1", region: "US-East", members: true, url: "https://w1.example" },
    { id: 2, name: "World 2", region: "US-East", members: true, url: "https://w2.example" },
  ],
}));

const offer = (id: number, username: string, world: number) => ({
  id,
  side: id % 2,
  item: 379,
  quantity: 100,
  price: 250,
  note: "",
  posted_at: `2027-01-0${id}T10:00:00.000Z`,
  bumped_at: `2027-01-0${id}T10:00:00.000Z`,
  username,
  logged_in: world,
  logout_time: null,
});

const run = (rank: number, username: string, at: string) => ({ rank, username, gained: 74000, elapsed_ms: 1000, achieved_at: at });

function answers(given: Partial<Record<"offers" | "records" | "clans", unknown>> = {}) {
  const all = {
    offers: [offer(2, "nel", 1), offer(1, "zezima", 0)],
    records: (seconds: number) =>
      seconds === 300
        ? [run(1, "nel", "2026-12-01T10:00:00.000Z"), run(2, "zezima", "2027-01-01T10:00:00.000Z")]
        : seconds === 21600
          ? [run(1, "lynx_titan", "2026-12-31T10:00:00.000Z")]
          : [run(1, "nel", "2026-11-01T10:00:00.000Z")],
    clans: [
      { name: "Old Guard", slug: "old-guard", motto: "", crest: 1187, members: 9, created_at: "2026-09-01T10:00:00.000Z" },
      { name: "New Blood", slug: "new-blood", motto: "", crest: 1187, members: 2, created_at: "2026-12-30T10:00:00.000Z" },
      { name: "Middling", slug: "middling", motto: "", crest: 1187, members: 5, created_at: "2026-10-01T10:00:00.000Z" },
    ],
    ...given,
  };
  answer.by = (text, values) => {
    const key = text.includes("market_offers(") ? "offers" : text.includes("record_board(") ? "records" : text.includes("clan_directory(") ? "clans" : null;
    if (key === null) throw new Error(`unexpected statement: ${text}`);
    const rows = all[key];
    if (rows instanceof Error) throw rows;
    return typeof rows === "function" ? (rows as (seconds: unknown) => unknown[])(values[0]) : (rows as unknown[]);
  };
}

const fetchMock = vi.fn();

beforeEach(() => {
  answer.by = null;
  vi.mocked(query).mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(console.error).mockClear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) =>
    url.startsWith("https://w1.example") ? Response.json({ id: 1, members: true, players: 12, maxPlayers: 150 }) : Promise.reject(new Error("timed out")),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loadRecordRuns", () => {
  it("takes the latest runs across every board's top ten, newest first, with the board they are on", async () => {
    answers();
    const runs = await loadRecordRuns();
    expect(runs.map((r) => [r.username, r.duration, r.rank])).toEqual([
      ["zezima", "5-minute", 2],
      ["lynx_titan", "6-hour", 1],
      ["nel", "5-minute", 1],
    ]);
    expect(runs[0]).toMatchObject({ name: "Zezima", seconds: 300, xp: 7400, look: null });
    const boards = vi.mocked(query).mock.calls.filter(([text]) => text.includes("record_board("));
    expect(boards.map(([, values]) => values)).toEqual([
      [300, 0, 10],
      [21600, 0, 10],
      [86400, 0, 10],
    ]);
  });
});

describe("loadWorldCounts", () => {
  it("asks each world, and leaves one that does not answer without a number", async () => {
    expect(await loadWorldCounts()).toEqual([
      { id: 1, name: "World 1", region: "US-East", players: 12 },
      { id: 2, name: "World 2", region: "US-East", players: null },
    ]);
    expect(fetchMock).toHaveBeenCalledWith("https://w1.example/world.json", expect.objectContaining({ next: { revalidate: 15 } }));
  });
});

describe("loadNow", () => {
  it("reads every box: the newest offers, runs, newest clans, the latest news post and the worlds", async () => {
    answers();
    const now = await loadNow();
    expect(now.market).toMatchObject({ ok: true, value: [{ id: 2, side: "sell", name: "Nel", world: 1 }, { id: 1, side: "buy", world: null }] });
    expect(vi.mocked(query).mock.calls.find(([text]) => text.includes("market_offers("))?.[1]).toEqual([null, null, null, 3]);
    expect(now.clans).toMatchObject({ ok: true, value: [{ slug: "new-blood" }, { slug: "middling" }] });
    expect(now.news).toEqual({ ok: true, value: { slug: "second", title: "Second post", date: "2026-12-30", category: { slug: "website", name: "Website" } } });
    expect(now.runs.ok).toBe(true);
    expect(now.worlds.ok).toBe(true);
  });

  it("keeps a failing box failing and the rest standing", async () => {
    answers({ offers: new Error("connection refused") });
    const now = await loadNow();
    expect(now.market).toEqual({ ok: false });
    expect(now.clans.ok).toBe(true);
    expect(console.error).toHaveBeenCalledWith("[community] market offers read failed", expect.any(Error));
  });
});
