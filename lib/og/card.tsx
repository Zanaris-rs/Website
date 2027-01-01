import "server-only";

import type { CSSProperties, ReactNode } from "react";

import { ImageResponse } from "next/og";

import { cardFonts, cobble, framePiece } from "./assets";
import type { FramePiece } from "./files";

/**
 * The link-preview card every shared zanaris.rs link gets: what a chat app
 * or a social site shows when someone pastes an adventurer, a drop table or
 * a hiscores address.
 *
 * One idiom, the site's own 2004 furniture: the cobbles behind every page,
 * the title screen's stone border round a black panel, and in it the game's
 * own fonts and sprites drawn at whole multiples, so each game pixel stays a
 * crisp block when a chat app shrinks the picture. `next/og` lays it out
 * with flexbox only (no grid), so the nine-cell StonePanel is three rows.
 */

export const CARD_SIZE = { width: 1200, height: 630 } as const;

/** The game's text colours: the chat's fixed six, and the interface orange. */
export const INK = {
  yellow: "#ffff00",
  orange: "#ff981f",
  white: "#ffffff",
  green: "#00ff00",
  cyan: "#00ffff",
  red: "#ff0000",
  grey: "#9f9f9f",
} as const;

/** Ten minutes in a reader's cache, an hour at the edge, a day stale behind that. */
export const CACHE = "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400";
/** A failure is cached nowhere, so a fix reaches the chat apps at once. */
export const NO_CACHE = "no-store";

/** How much bigger than 1:1 the border is drawn. */
const BORDER_SCALE = 3;
const EDGE = 6 * BORDER_SCALE;

function piece(name: FramePiece, width: number, height: number, repeat: CSSProperties["backgroundRepeat"]): CSSProperties {
  return {
    backgroundImage: `url(${framePiece(name)})`,
    backgroundSize: `${width * BORDER_SCALE}px ${height * BORDER_SCALE}px`,
    backgroundRepeat: repeat,
    imageRendering: "pixelated",
  };
}

function BorderRow({ left, middle, right }: { left: FramePiece; middle: FramePiece; right: FramePiece }) {
  return (
    <div style={{ display: "flex", height: EDGE }}>
      <div style={{ width: EDGE, height: EDGE, ...piece(left, 6, 6, "no-repeat") }} />
      <div style={{ flex: 1, height: EDGE, ...piece(middle, 18, 6, "repeat-x") }} />
      <div style={{ width: EDGE, height: EDGE, ...piece(right, 6, 6, "no-repeat") }} />
    </div>
  );
}

/** The title screen's stone-bordered black panel. */
export function StonePanel({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", ...style }}>
      <BorderRow left="topleft" middle="top2" right="topright" />
      <div style={{ display: "flex", flex: 1 }}>
        <div style={{ width: EDGE, ...piece("left", 6, 25, "repeat-y") }} />
        <div style={{ display: "flex", flexDirection: "column", flex: 1, background: "#000" }}>{children}</div>
        <div style={{ width: EDGE, ...piece("right", 6, 25, "repeat-y") }} />
      </div>
      <BorderRow left="bottomleft" middle="bottom2" right="bottomright" />
    </div>
  );
}

/** The whole card's ground: the site's cobbles, edge to edge. */
export function Cobbles({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      style={{
        display: "flex",
        width: CARD_SIZE.width,
        height: CARD_SIZE.height,
        backgroundImage: `url(${cobble()})`,
        backgroundRepeat: "repeat",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/**
 * Text in one of the game's fonts, `scale` game pixels to a game pixel, with
 * the client's one-pixel black shadow down and to the right. The fonts' em
 * is their height in game pixels (`scripts/game-fonts/build.ts`), so a whole
 * `scale` keeps every glyph on the pixel grid.
 */
export function GameText({
  children,
  font = "p12",
  scale = 3,
  ink = INK.white,
  style,
}: {
  children: ReactNode;
  font?: "b12" | "p12";
  scale?: number;
  ink?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        display: "flex",
        fontFamily: font,
        fontSize: 12 * scale,
        lineHeight: 1,
        color: ink,
        textShadow: `${scale}px ${scale}px 0px #000000`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** A game sprite at a whole multiple, each pixel a block. */
export function Sprite({ src, width, height, scale, style }: { src: string; width: number; height: number; scale: number; style?: CSSProperties }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- next/og draws <img>, there is no next/image here
    <img
      src={src}
      alt=""
      width={width * scale}
      height={height * scale}
      style={{ imageRendering: "pixelated", ...style }}
    />
  );
}

/** The sign-off in a card's corner: every shared link names the server. */
export function SiteMark({ label }: { label: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
      <GameText font="p12" scale={3} ink={INK.grey}>
        {label}
      </GameText>
      <GameText font="b12" scale={4} ink={INK.green}>
        zanaris.rs
      </GameText>
    </div>
  );
}

/** A card as the image route's response. */
export function cardResponse(card: ReactNode, cacheControl: string = CACHE): ImageResponse {
  return new ImageResponse(<>{card}</>, {
    ...CARD_SIZE,
    fonts: cardFonts(),
    headers: { "Cache-Control": cacheControl },
  });
}

/**
 * The site's own card, for an address there is nothing particular to show
 * of: a log that cannot be shown, a table that is not there. It names the
 * place, never the thing asked for.
 */
export function SiteCard({ title, line }: { title: string; line: string }) {
  return (
    <Cobbles style={{ padding: 36 }}>
      <StonePanel style={{ flex: 1 }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "40px 48px" }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", alignItems: "center" }}>
            <GameText font="b12" scale={8} ink={INK.yellow}>
              {title}
            </GameText>
            <GameText font="p12" scale={4} ink={INK.orange} style={{ marginTop: 36 }}>
              {line}
            </GameText>
          </div>
          <SiteMark label="" />
        </div>
      </StonePanel>
    </Cobbles>
  );
}
