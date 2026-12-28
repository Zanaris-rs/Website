/**
 * How the game's frame sits in its pane.
 *
 * The client draws at a fixed 765×503. Its own page shrinks to a phone with a
 * viewport tag, but a browser ignores that tag in a frame, and the client's
 * canvas takes every drag for itself, so a finger can't scroll to what a small
 * pane cuts off. On a touch screen the frame keeps the client's full size and
 * is scaled down to the pane instead. The client maps a tap through its
 * canvas's own box, so taps still land where they look.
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
};

export function placeGame(pane: { width: number; height: number }, shrink: boolean): GamePlace {
  const scale = Math.min(pane.width / GAME_CLIENT.x, pane.height / GAME_CLIENT.y);
  if (!shrink || scale >= 1 || scale <= 0) return { width: pane.width, height: pane.height, scale: 1, left: 0, top: 0 };
  return { width: GAME_CLIENT.x, height: GAME_CLIENT.y, scale, left: (pane.width - GAME_CLIENT.x * scale) / 2, top: 0 };
}
