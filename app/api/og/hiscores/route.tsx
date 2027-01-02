import type { NextRequest } from "next/server";

import { isConfigured, query } from "@/lib/db";
import { categoryName } from "@/lib/hiscores/categories";
import { displayName, formatNumber, xpFromValue } from "@/lib/hiscores/format";
import { parseTableParams, type TableParams } from "@/lib/hiscores/params";
import { tableQuery, type TableRow } from "@/lib/hiscores/queries";
import { CACHE, Cobbles, GameText, INK, NO_CACHE, SiteCard, SiteMark, StonePanel, cardResponse } from "@/lib/og/card";
import { type PlayerCard, playerCard } from "@/lib/og/player";
import { type CardRow, PlayerCardView, SkillPicture, categoryRow, playerRows } from "@/lib/og/player-card";

/**
 * `GET /api/og/hiscores?category=&name=|rank=` — the card a shared hiscores
 * address shows (`lib/og/hiscores.ts` says why it is a route and not an
 * image file).
 *
 * - With a name: that player's card (`lib/og/player-card.tsx`), led by
 *   their row in the table the link is to. A name with no log or no row in
 *   that table falls through to the table.
 * - Otherwise: the table's title and its five rows at the top, or the five
 *   ending at the rank the link asks for.
 *
 * Whatever goes wrong, the answer is still a picture — a chat app shows
 * nothing for an error — and it is the site's card, not cached.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROWS = 5;

function TableCard({ params, rows }: { params: TableParams; rows: readonly TableRow[] }) {
  const title = `${categoryName(params.category) ?? "Overall"} Hiscores`;
  return (
    <Cobbles style={{ padding: 36 }}>
      <StonePanel style={{ flex: 1 }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "32px 48px 28px" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <SkillPicture category={params.category} />
            <GameText font="b12" scale={6} ink={INK.yellow} style={{ marginLeft: params.category === 0 ? 0 : 24 }}>
              {title}
            </GameText>
          </div>
          <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>
            {rows.map((row) => (
              <div key={row.rank} style={{ display: "flex", alignItems: "baseline", marginTop: 16 }}>
                <GameText font="p12" scale={3} ink={INK.orange} style={{ width: 150, flexShrink: 0 }}>
                  {`#${formatNumber(Number(row.rank))}`}
                </GameText>
                <GameText font="b12" scale={4} ink={INK.white} style={{ flex: 1 }}>
                  {displayName(row.username)}
                </GameText>
                <GameText font="b12" scale={3} ink={INK.yellow} style={{ width: 180, flexShrink: 0, justifyContent: "flex-end" }}>
                  {formatNumber(Number(row.level))}
                </GameText>
                <GameText font="p12" scale={3} ink={INK.white} style={{ width: 340, flexShrink: 0, justifyContent: "flex-end" }}>
                  {`${formatNumber(xpFromValue(Number(row.value)))} xp`}
                </GameText>
              </div>
            ))}
          </div>
          <SiteMark label="Hiscores" />
        </div>
      </StonePanel>
    </Cobbles>
  );
}

const siteCard = (cacheControl: string) =>
  cardResponse(<SiteCard title="Zanaris Hiscores" line="Overall and every skill" />, cacheControl);

type Loaded =
  | { kind: "player"; card: PlayerCard; lead: CardRow }
  | { kind: "table"; rows: TableRow[] }
  | { kind: "none" };

/** What the card shows. Reading is the only part that can fail; drawing is left outside it. */
async function load(params: TableParams): Promise<Loaded> {
  if (params.selection.kind === "name") {
    const card = await playerCard(params.selection.username);
    const lead = card ? categoryRow(card, params.category) : null;
    if (card && lead) return { kind: "player", card, lead };
  }
  const selection = params.selection.kind === "rank" ? params.selection : ({ kind: "top" } as const);
  const statement = tableQuery({ ...params, selection });
  const all = await query<TableRow>(statement.text, statement.values);
  const end = selection.kind === "rank" ? Math.max(ROWS, selection.rank) : ROWS;
  const rows = all.filter((row) => Number(row.rank) > end - ROWS && Number(row.rank) <= end);
  return rows.length ? { kind: "table", rows } : { kind: "none" };
}

export async function GET(request: NextRequest) {
  const parsed = parseTableParams(request.nextUrl.searchParams);
  if (!parsed.ok) return siteCard(CACHE);
  if (!isConfigured()) return siteCard(NO_CACHE);
  const params = parsed.value;

  let loaded: Loaded;
  try {
    loaded = await load(params);
  } catch (error) {
    console.error("[og] hiscores card failed", error);
    return siteCard(NO_CACHE);
  }

  if (loaded.kind === "player") {
    const { card, lead } = loaded;
        return cardResponse(
      <PlayerCardView card={card} rows={[lead, ...playerRows(card, { skip: params.category })]} label="Hiscores" />,
      card.headFailed ? NO_CACHE : CACHE,
    );
  }
  if (loaded.kind === "table") return cardResponse(<TableCard params={params} rows={loaded.rows} />);
  return siteCard(CACHE);
}
