/**
 * The files a link-preview card reads from disk, by their paths from the
 * repository root. `lib/og/assets.ts` reads them; `next.config.ts` lists them
 * in `outputFileTracingIncludes` for every card drawn on a request, because
 * a deployment ships `public/` to the CDN and not to the functions, and a
 * path built at run time is one the build's trace cannot see.
 *
 * Pure, so the config can import it.
 */

/** The game's own b12 and p12 fonts (`scripts/game-fonts/build.ts`). */
export const FONT_FILES = {
  b12: "public/game/fonts/b12.ttf",
  p12: "public/game/fonts/p12.ttf",
} as const;

/** The site's cobbles: the tile behind every page's frame. */
export const COBBLE_FILE = "public/img/background.jpg";

/**
 * The title screen's stone border (`components/site/StonePanel.tsx`) as
 * PNGs: `next/og` draws no GIF, so `lib/og/art/fm_*.png` are the title
 * screen's `public/img/title/fm_*.gif`, converted once, pixel for pixel
 * (`sips -s format png`).
 */
export const FRAME_PIECES = [
  "topleft",
  "top2",
  "topright",
  "left",
  "right",
  "bottomleft",
  "bottom2",
  "bottomright",
] as const;
export type FramePiece = (typeof FRAME_PIECES)[number];
export const frameFile = (piece: FramePiece) => `lib/og/art/fm_${piece}.png`;

/** A skill's 25x25 stats-tab sprite (`lib/skills/icons.ts`). */
export const skillIconFile = (stat: number) => `public/img/game/skills/${stat}.png`;

/** An object's 32x32 inventory icon (`lib/items/icons.ts`). */
export const itemIconFile = (id: number) => `public/img/game/items/${id}.png`;

/**
 * The icons a request-time card can show: the trophies (`trophy.ts` says
 * which objects) and every skill. The drop-table cards are drawn while
 * building, where all of `public/` is on disk, so they need nothing here.
 */
export function requestCardFiles(trophyItems: readonly number[]): string[] {
  return [
    ...Object.values(FONT_FILES),
    COBBLE_FILE,
    ...FRAME_PIECES.map(frameFile),
    "public/img/game/skills/*.png",
    ...trophyItems.map(itemIconFile),
  ].map((file) => `./${file}`);
}
