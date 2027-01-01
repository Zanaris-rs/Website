import { nameFrom } from "@/lib/adventurer-log/name";
import { isConfigured } from "@/lib/db";
import { CACHE, NO_CACHE, SiteCard, cardResponse } from "@/lib/og/card";
import { type PlayerCard, playerCard } from "@/lib/og/player";
import { PlayerCardView, playerRows } from "@/lib/og/player-card";

/**
 * A log's link preview: the card a chat app or a social site shows when
 * someone pastes `/adventurer/<name>`. Next puts its URL in the page's
 * `og:image` and `twitter:image` itself; `generateMetadata` in `page.tsx`
 * says the card is a large one.
 *
 * The card (`lib/og/player-card.tsx`) is the chathead at three times its
 * size, drawn on the server by the page's own renderer, the name and the
 * greeting in the game's fonts, the total level, and the rarest trophy the
 * log shows a stranger (`lib/og/trophy.ts`). What it reads is read as a
 * signed-out visitor reads the log (`lib/og/player.ts`).
 *
 * A log that cannot be shown — no such log, a banned owner, no database —
 * gets the site's plain card, which says nothing about the name asked for.
 *
 * Node, not edge: the renderer, models, fonts and sprites are files read
 * from disk (`next.config.ts` ships them), and the database is the site's
 * `pg` pool.
 */

export const runtime = "nodejs";
// Drawn per request from the database; the Cache-Control below is what keeps
// that cheap. Without this Next may cache the first drawing indefinitely.
export const dynamic = "force-dynamic";

export const alt = "An Adventurer Log on Zanaris";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

type Params = {
  params: Promise<{ username: string }>;
};

export default async function Image({ params }: Params) {
  const username = nameFrom((await params).username);
  if (!username || !isConfigured()) return plainCard(CACHE);

  let card: PlayerCard | null;
  try {
    card = await playerCard(username);
  } catch (error) {
    console.error("[adventurer-log] preview read failed", error);
    return plainCard(NO_CACHE);
  }
  if (!card) return plainCard(CACHE);

  return cardResponse(
    <PlayerCardView card={card} rows={playerRows(card)} label="Adventurer Log" />,
    card.headFailed ? NO_CACHE : CACHE,
  );
}

/** The site's card, for a log there is nothing to show of. */
function plainCard(cacheControl: string) {
  return cardResponse(<SiteCard title="Adventurer Logs" line="Every adventurer's story, on Zanaris" />, cacheControl);
}
