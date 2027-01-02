import { MONSTERS, monsterById, rateText } from "@/lib/drops/drops";
import { Cobbles, GameText, INK, SiteCard, SiteMark, StonePanel, cardResponse } from "@/lib/og/card";
import { cardDrops } from "@/lib/og/drops";
import { fitScale } from "@/lib/og/measure";
import { ItemPicture } from "@/lib/og/player-card";
import { formatNumber } from "@/lib/public/format";

/**
 * A drop table's link preview: the monster, its level and hitpoints, and the
 * six drops worth bragging about with their exact chances (`lib/og/drops.ts`)
 * — so a pasted `/drops/<id>` answers "what does it drop?" in the chat.
 *
 * The tables change only with a deploy, so every card is drawn while
 * building (where all of `public/` is on disk, the icons included) and
 * served from the CDN; an id the table does not have is a 404.
 */

export const alt = "A monster's drop table on Zanaris";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export const dynamicParams = false;

export function generateStaticParams() {
  return MONSTERS.map((monster) => ({ id: monster.id }));
}

const SHOWN = 6;
/** The card less its padding, the border and the panel's own padding. */
const NAME_ROOM = 1200 - 2 * 36 - 2 * 18 - 2 * 44;

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const monster = monsterById((await params).id);
  if (!monster) return cardResponse(<SiteCard title="Drop tables" line="What every monster drops, exactly" />);

  const drops = cardDrops(monster.kinds[0], SHOWN);
  const facts = [
    monster.level > 0 ? `Level ${monster.level}` : null,
    monster.hp > 0 ? `${formatNumber(monster.hp)} hitpoints` : null,
    monster.worth > 0 ? `A kill is worth ${formatNumber(monster.worth)} coin${monster.worth === 1 ? "" : "s"}` : null,
  ].filter((fact) => fact !== null);

  return cardResponse(
    <Cobbles style={{ padding: 36 }}>
      <StonePanel style={{ flex: 1 }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "32px 44px 28px" }}>
          <GameText font="b12" scale={fitScale("b12", monster.name, NAME_ROOM, [6, 5, 4])} ink={INK.yellow}>
            {monster.name}
          </GameText>
          <GameText font="p12" scale={3} ink={INK.orange} style={{ marginTop: 16 }}>
            {facts.join(" · ")}
          </GameText>
          <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-around" }}>
            {drops.length === 0 ? (
              <GameText font="p12" scale={4} ink={INK.white}>
                It drops nothing.
              </GameText>
            ) : (
              drops.map((drop) => (
                <div key={String(drop.item)} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 160 }}>
                  <ItemPicture item={drop.icon} scale={3} />
                  <GameText font="p12" scale={2} ink={INK.white} style={{ marginTop: 14, textAlign: "center", justifyContent: "center", lineHeight: 1.2 }}>
                    {drop.name}
                  </GameText>
                  <GameText font="b12" scale={3} ink={INK.yellow} style={{ marginTop: 10 }}>
                    {rateText(drop.n, drop.d)}
                  </GameText>
                </div>
              ))
            )}
          </div>
          <SiteMark label="Drop table" />
        </div>
      </StonePanel>
    </Cobbles>,
  );
}
