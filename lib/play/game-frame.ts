/**
 * How the game's frame sits in its pane.
 *
 * The client draws at a fixed 765×503. Its own page shrinks to a phone with a
 * viewport tag, but a browser ignores that tag in a frame, and the client's
 * canvas takes every drag for itself, so a finger can't scroll to what a small
 * pane cuts off. On a touch screen the frame keeps the client's full size and
 * is scaled down to the pane instead. The client maps a tap through its
 * canvas's own box, so taps still land where they look.
 *
 * With a mouse, a pane smaller than the client crops it and scrolls. The
 * frame is then never smaller than the client, so the world's own page never
 * scrolls, and the pane's box around it does instead: its scrollbars are
 * this page's, in the theme, where the world page's would be the browser's
 * plain ones, which no theme here can reach across origins.
 */

import { GAME_CLIENT } from "./tree";

/**
 * The app shows one pane at a time: a narrow window, or a phone on its side,
 * which is wide but too short to share.
 */
export const PHONE_QUERY = "(max-width: 719.98px), (pointer: coarse) and (max-height: 499.98px)";

/** The game is shrunk to its pane, never cropped: a phone, or any touch screen. */
export const SHRINK_QUERY = `${PHONE_QUERY}, (pointer: coarse)`;

export type GamePlace = {
  /** The frame's own size, which is the window the client sees. */
  width: number;
  height: number;
  scale: number;
  /** Where the scaled frame starts, inside the pane. */
  left: number;
  top: number;
  /** The pane cuts part of the frame off and scrolls to it (a mouse only). */
  crop: boolean;
};

/** A scrollbar's thickness, as `.app ::-webkit-scrollbar` draws it in Play.module.css. */
export const SCROLLBAR = 12;

export function placeGame(pane: { width: number; height: number }, shrink: boolean): GamePlace {
  const scale = Math.min(pane.width / GAME_CLIENT.x, pane.height / GAME_CLIENT.y);
  if (scale >= 1 || scale <= 0) return { width: pane.width, height: pane.height, scale: 1, left: 0, top: 0, crop: false };
  if (shrink) return { width: GAME_CLIENT.x, height: GAME_CLIENT.y, scale, left: (pane.width - GAME_CLIENT.x * scale) / 2, top: 0, crop: false };
  // One axis's scrollbar takes room from the other, which may then be short too.
  let cropX = pane.width < GAME_CLIENT.x;
  let cropY = pane.height < GAME_CLIENT.y;
  if (cropY && pane.width - SCROLLBAR < GAME_CLIENT.x) cropX = true;
  if (cropX && pane.height - SCROLLBAR < GAME_CLIENT.y) cropY = true;
  return {
    width: cropX ? GAME_CLIENT.x : pane.width - SCROLLBAR,
    height: cropY ? GAME_CLIENT.y : pane.height - SCROLLBAR,
    scale: 1,
    left: 0,
    top: 0,
    crop: true,
  };
}
