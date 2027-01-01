import "server-only";

import type { ReactNode } from "react";

import { colourAt } from "@/lib/game-chat/effects";
import { categoryName } from "@/lib/hiscores/categories";
import { displayName, formatNumber, xpFromValue } from "@/lib/hiscores/format";
import { ITEM_ICON_SIZE } from "@/lib/items/icons";
import { statOfCategory } from "@/lib/skills/icons";

import { itemIcon, skillIcon } from "./assets";
import { CARD_SIZE, Cobbles, GameText, INK, SiteMark, Sprite, StonePanel } from "./card";
import { fitScale } from "./measure";
import type { PlayerCard } from "./player";

/**
 * A player's card, drawn: the chathead standing on the cobbles, as it
 * stands beside the text in the game's own dialogue box, and the stone panel
 * beside it with the name, the greeting in its chat colour (a picture has
 * no cycle, so a flash or a glow is drawn at its first colour), and a row
 * each for what the card is about.
 */

const SKILL_SPRITE = 25;
/** Every row's picture sits in a box this wide, so the text lines up. */
const ICON_BOX = 76;
const ICON_GAP = 18;

/** The card's measures: the head is its frame at three times, the panel takes the rest. */
const HEAD = { width: 133 * 3, height: 200 * 3 };
const PAD = { left: 6, right: 30, text: 40 };
const BORDER = 18;

export type CardRow = { icon: ReactNode; label: string; value: string };

/** One row, its two lines each at the largest whole scale that keeps them on one line in `room`. */
function Row({ row, room, valueScales }: { row: CardRow; room: number; valueScales: readonly number[] }) {
  const textRoom = room - ICON_BOX - ICON_GAP;
  return (
    <div style={{ display: "flex", alignItems: "center", marginTop: 16 }}>
      <div style={{ display: "flex", width: ICON_BOX, justifyContent: "center", alignItems: "center" }}>{row.icon}</div>
      <div style={{ display: "flex", flexDirection: "column", marginLeft: ICON_GAP }}>
        <GameText font="p12" scale={fitScale("p12", row.label, textRoom, [3, 2])} ink={INK.orange}>
          {row.label}
        </GameText>
        <GameText font="b12" scale={fitScale("b12", row.value, textRoom, valueScales)} ink={INK.white} style={{ marginTop: 6 }}>
          {row.value}
        </GameText>
      </div>
    </div>
  );
}

/** A skill's sprite at twice its size, or nothing. */
export function SkillPicture({ category }: { category: number }) {
  const stat = statOfCategory(category);
  const src = stat === null ? null : skillIcon(stat);
  return src ? <Sprite src={src} width={SKILL_SPRITE} height={SKILL_SPRITE} scale={2} /> : null;
}

/** An object's inventory icon at a whole multiple (twice, unless told), or nothing. */
export function ItemPicture({ item, scale = 2 }: { item: number; scale?: number }) {
  const src = itemIcon(item);
  return src ? <Sprite src={src} width={ITEM_ICON_SIZE} height={ITEM_ICON_SIZE} scale={scale} /> : null;
}

/** The rows every player card ends with: the total level and the rarest trophy. */
export function playerRows(card: PlayerCard, { skip }: { skip?: number } = {}): CardRow[] {
  const rows: CardRow[] = [];
  const overall = card.hiscores.get(0);
  if (overall && skip !== 0) {
    rows.push({
      icon: <SkillPicture category={0} />,
      label: `Total level · Rank ${formatNumber(Number(overall.rank))}`,
      value: formatNumber(Number(overall.level)),
    });
  }
  if (card.trophy) {
    rows.push({ icon: <ItemPicture item={card.trophy.item} />, label: "Rarest trophy", value: card.trophy.label });
  }
  return rows;
}

/** One category's row: "Woodcutting · Rank 12" over "Level 99 · 13,034,431 xp". */
export function categoryRow(card: PlayerCard, category: number): CardRow | null {
  const row = card.hiscores.get(category);
  const name = categoryName(category);
  if (!row || !name) return null;
  const level = category === 0 ? `${formatNumber(Number(row.level))} total` : `Level ${Number(row.level)}`;
  return {
    icon: <SkillPicture category={category} />,
    label: `${name} · Rank ${formatNumber(Number(row.rank))}`,
    value: `${level} · ${formatNumber(xpFromValue(Number(row.value)))} xp`,
  };
}

function hex(rgb: number): string {
  return `#${rgb.toString(16).padStart(6, "0")}`;
}

export function PlayerCardView({ card, rows, label }: { card: PlayerCard; rows: readonly CardRow[]; label: string }) {
  const panel = CARD_SIZE.width - PAD.right - (card.head ? PAD.left + HEAD.width : PAD.right);
  const room = panel - 2 * BORDER - 2 * PAD.text;
  const name = displayName(card.username);
  // Three rows only fit the panel's height with their values a size down.
  const valueScales = rows.length > 2 ? [3, 2] : [4, 3, 2];
  return (
    <Cobbles style={{ alignItems: "center", padding: card.head ? `0 ${PAD.right}px 0 ${PAD.left}px` : `0 ${PAD.right}px` }}>
      {card.head ? (
        // eslint-disable-next-line @next/next/no-img-element -- next/og draws <img>
        <img src={card.head} alt="" width={HEAD.width} height={HEAD.height} style={{ imageRendering: "pixelated" }} />
      ) : null}
      <StonePanel style={{ width: panel, height: 560 }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: `30px ${PAD.text}px 26px` }}>
          <GameText font="b12" scale={fitScale("b12", name, room, [6, 5, 4])} ink={INK.yellow}>
            {name}
          </GameText>
          {card.greeting ? (
            <GameText
              font="p12"
              scale={fitScale("p12", card.greeting, room, [3, 2])}
              ink={hex(colourAt(card.greetingColour, 0))}
              style={{ marginTop: 16 }}
            >
              {card.greeting}
            </GameText>
          ) : null}
          <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>
            {rows.map((row) => (
              <Row key={row.label} row={row} room={room} valueScales={valueScales} />
            ))}
          </div>
          <SiteMark label={label} />
        </div>
      </StonePanel>
    </Cobbles>
  );
}
