import "server-only";

import worldsJson from "@/public/worlds.json";
import { loadClanDirectory } from "@/lib/clans/page-data";
import type { Look } from "@/lib/chathead/look";
import type { ClanListing } from "@/lib/clans/queries";
import { query } from "@/lib/db";
import { OVERALL } from "@/lib/hiscores/categories";
import { displayName, xpFromValue } from "@/lib/hiscores/format";
import { parseOffers, offersStatement } from "@/lib/market/queries";
import { readAllPosts } from "@/lib/news";
import type { NewsEntry } from "@/lib/play/views";
import { RECORD_DURATIONS } from "@/lib/records/durations";
import { parseRecordBoardRow, recordBoardStatement } from "@/lib/records/queries";
import { COUNT_TIMEOUT_MS } from "@/lib/title/players";
import { parseWorldInfo, parseWorlds } from "@/lib/worlds";

import { box, type HubBox, lookupLooks } from "./hub";

/**
 * What the app's Square adds to the hub for a player sitting beside the game:
 * what is going on now. The newest market offers, the latest runs onto the
 * record boards, the newest clans, the latest news post and how many are on
 * each world. No new SQL: each is a read the site already makes elsewhere.
 *
 * Each box fails on its own, as the hub's do (`box`): one that could not be
 * read says so in its own line, and the rest of the Square stands.
 */

/** A run onto a record board's top ten: who, how long, how much, and where it stands now. */
export type RecordRun = {
  username: string;
  name: string;
  /** The board's length, and its words before a noun: "5-minute". */
  seconds: number;
  duration: string;
  xp: number;
  rank: number;
  at: string;
  look: Look | null;
};

/** A market offer as the Square shows it: terms, who, and whether they are in the game. */
export type MarketLine = {
  id: number;
  side: "sell" | "buy";
  item: number;
  quantity: number;
  price: number;
  username: string;
  name: string;
  /** The world they are on, or null when they are not in the game. */
  world: number | null;
  at: string;
  look: Look | null;
};

/** A world and how many are on it: null when it did not answer in time. */
export type WorldCount = { id: number; name: string; region: string; players: number | null };

export type Now = {
  market: HubBox<MarketLine[]>;
  runs: HubBox<RecordRun[]>;
  clans: HubBox<ClanListing[]>;
  news: HubBox<NewsEntry | null>;
  worlds: HubBox<WorldCount[]>;
};

/** How many of each the Square takes. */
export const NOW_MARKET = 3;
export const NOW_RUNS = 3;
export const NOW_CLANS = 2;
/** How far down each board a run still counts as news. */
const RUN_DEPTH = 10;

/** The newest offers on the board, newest first, as `/market` lists them. */
export async function loadMarketLines(): Promise<MarketLine[]> {
  const wanted = offersStatement({ limit: NOW_MARKET });
  const offers = parseOffers(await query<Record<string, unknown>>(wanted.text, wanted.values));
  const looks = await lookupLooks(offers.map((offer) => offer.username));
  return offers.map((offer) => ({
    id: offer.id,
    side: offer.side,
    item: offer.item,
    quantity: offer.quantity,
    price: offer.price,
    username: offer.username,
    name: displayName(offer.username),
    world: offer.presence.kind === "online" ? offer.presence.world : null,
    at: offer.postedAt,
    look: looks.get(offer.username) ?? null,
  }));
}

/**
 * The latest runs onto each duration's Overall top ten, newest first: each
 * row is a player's best run, so a new one here is a record just set.
 */
export async function loadRecordRuns(): Promise<RecordRun[]> {
  const runs: Omit<RecordRun, "look">[] = [];
  for (const duration of RECORD_DURATIONS) {
    const board = recordBoardStatement(duration.seconds, OVERALL, RUN_DEPTH);
    for (const raw of await query<Record<string, unknown>>(board.text, board.values)) {
      const row = parseRecordBoardRow(raw);
      runs.push({
        username: row.username,
        name: displayName(row.username),
        seconds: duration.seconds,
        duration: duration.adjective,
        xp: xpFromValue(row.gainedValue),
        rank: row.rank,
        at: row.achievedAt,
      });
    }
  }
  const latest = runs.sort((a, b) => b.at.localeCompare(a.at)).slice(0, NOW_RUNS);
  const looks = await lookupLooks(latest.map((run) => run.username));
  return latest.map((run) => ({ ...run, look: looks.get(run.username) ?? null }));
}

/** The newest clans, newest first. */
export async function loadNewClans(): Promise<ClanListing[]> {
  return [...(await loadClanDirectory())].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, NOW_CLANS);
}

/** The latest news post, or null when there is none. */
export async function loadLatestNews(): Promise<NewsEntry | null> {
  const [post] = readAllPosts();
  return post ? { slug: post.slug, title: post.title, date: post.date, category: post.category } : null;
}

/**
 * How many are on each world, as the title screen asks (`lib/title/fetch.ts`):
 * each world's own `world.json`, shared for 15 seconds. A world that is slow
 * or down is left without a number rather than holding the Square up.
 */
export async function loadWorldCounts(): Promise<WorldCount[]> {
  const worlds = parseWorlds(worldsJson);
  return Promise.all(
    worlds.map(async (world): Promise<WorldCount> => {
      let players: number | null = null;
      try {
        const response = await fetch(`${world.url}/world.json`, { signal: AbortSignal.timeout(COUNT_TIMEOUT_MS), next: { revalidate: 15 } });
        if (response.ok) players = parseWorldInfo(await response.json()).players;
      } catch {
        // No answer in time: the world shows without a number.
      }
      return { id: world.id, name: world.name, region: world.region, players };
    }),
  );
}

/** Every box of what is going on, each on its own: read at once, since `box` never throws. */
export async function loadNow(): Promise<Now> {
  const [market, runs, clans, news, worlds] = await Promise.all([
    box("market offers", loadMarketLines),
    box("record runs", loadRecordRuns),
    box("new clans", loadNewClans),
    box("news", loadLatestNews),
    box("world counts", loadWorldCounts),
  ]);
  return { market, runs, clans, news, worlds };
}
