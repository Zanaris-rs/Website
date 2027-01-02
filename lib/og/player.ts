import "server-only";

import { logLook } from "@/lib/adventurer-log/page-data";
import { readPart } from "@/lib/adventurer-log/parts";
import { type Cursor, logStatement, parseLog, parseTimeline, timelineStatement } from "@/lib/adventurer-log/queries";
import { chatheadPng } from "@/lib/chathead/server";
import { defaultLook } from "@/lib/chathead/validate";
import { query } from "@/lib/db";
import { DEFAULT_PROFILE } from "@/lib/hiscores/params";
import { playerQuery, type PlayerRow } from "@/lib/hiscores/queries";

import { rarestTrophy, type Trophy, type TrophyLine } from "./trophy";

/**
 * What a player's card shows, read the way a signed-out visitor reads their
 * log: the log's header and look (`logLook`, so a card never shows more of
 * the player than the log does), the hiscores, and the rarest trophy among
 * the adventures a stranger may see — the timeline function already leaves
 * out the kinds the owner hides and the last twenty minutes, and a hidden
 * Adventures part is not read at all (`readPart`).
 */

/** The face the log draws for a player with no saved look (`components/adventurer-log/Card.tsx`). */
const NEW_CHARACTER = defaultLook(0);

/** How big the chathead is drawn: each game pixel a 3x3 block. */
export const HEAD_SCALE = 3;

/** Rare drops (4) and clue scrolls (5): the only kinds a trophy comes from. */
const TROPHY_KINDS = (1 << 4) | (1 << 5);
/** The timeline answers at most 50 a page; four pages bound the card's cost. */
const TROPHY_PAGE = 50;
const TROPHY_PAGES = 4;

export type PlayerCard = {
  username: string;
  greeting: string;
  greetingColour: number;
  /** Every hiscore row the player has, by category (0 is Overall). */
  hiscores: Map<number, PlayerRow>;
  /** The chathead as a data URL, or null to leave it out. */
  head: string | null;
  /**
   * The look had a head but it failed to draw. The card is still served,
   * but not cached: a broken renderer after a deploy would otherwise sit in
   * the edge's and the chat apps' caches for a day after it was fixed.
   */
  headFailed: boolean;
  trophy: Trophy | null;
};

async function trophyOf(username: string): Promise<Trophy | null> {
  const lines: TrophyLine[] = [];
  let before: Cursor | null = null;
  for (let page = 0; page < TROPHY_PAGES; page++) {
    const statement = timelineStatement(username, null, before, TROPHY_KINDS, TROPHY_PAGE);
    const { rows, more } = parseTimeline(await query(statement.text, statement.values), TROPHY_PAGE);
    for (const row of rows) if (row.kind === "event") lines.push(row);
    if (!more || rows.length === 0) break;
    const last = rows[rows.length - 1];
    before = { at: last.at, rank: last.rank, id: last.id };
  }
  return rarestTrophy(lines);
}

/** A player's card, or null when their log cannot be shown (none, or banned). */
export async function playerCard(username: string): Promise<PlayerCard | null> {
  const statement = logStatement(username, null);
  const header = parseLog(await query<Record<string, unknown>>(statement.text, statement.values));
  if (header.result !== "ok") return null;

  const hiscores = playerQuery({ profile: DEFAULT_PROFILE, username });
  const [look, rows, trophy] = await Promise.all([
    logLook(header),
    query<PlayerRow>(hiscores.text, hiscores.values),
    readPart(header.hiddenParts, "adventures", () => trophyOf(header.username), null),
  ]);

  // A chathead that fails to draw leaves the card without one, not without
  // a card: the name and the rest still make a preview. A player who never
  // saved a look gets the new-character face, as the log itself shows them.
  let head: string | null = null;
  let headFailed = false;
  try {
    const png = await chatheadPng(look ?? NEW_CHARACTER, HEAD_SCALE);
    if (png) head = `data:image/png;base64,${png.toString("base64")}`;
  } catch (error) {
    console.error("[og] chathead failed", error);
    headFailed = true;
  }

  return {
    username: header.username,
    greeting: header.greeting,
    greetingColour: header.greetingColour,
    hiscores: new Map(rows.map((row) => [row.category, row])),
    head,
    headFailed,
    trophy,
  };
}
