/**
 * The Look: one window over the panes for what you only look at.
 *
 * Panes are for what you keep beside the game (the game, chat, timers, a
 * guide you are following). Most clicks are a glance instead: a player's
 * log, a drop table, a shop, a map spot. Those open in the Look, which sits
 * over the panes without changing them, steps back and forward on its own
 * trail, and becomes a pane only when asked (Keep).
 *
 * Clicking looks. Shift-click keeps. Ctrl- or ⌘-click opens a tab.
 *
 * Everything here is pure; PlayApp draws it and `look.test.ts` holds the rules.
 */

import { pushTrail, type Trail } from "./views";

/** The Look's trail: the places it has shown, and which it shows now. */
export type Look = Trail;

/** The most steps the Look remembers: older ones fall off the back. */
export const LOOK_STEPS = 50;

/** The place the Look shows. */
export function lookAt(look: Look): string {
  return look.stack[look.at];
}

/**
 * The Look after opening `address`: a new Look when none is open, else a step
 * on its trail (dropping anything ahead, as a browser does). Opening what it
 * already shows changes nothing.
 */
export function lookOpen(look: Look | null, address: string): Look {
  if (!look) return { stack: [address], at: 0 };
  if (lookAt(look) === address) return look;
  const next = pushTrail(look, lookAt(look), address);
  if (next.stack.length <= LOOK_STEPS) return next;
  const drop = next.stack.length - LOOK_STEPS;
  return { stack: next.stack.slice(drop), at: next.at - drop };
}

/** The Look shows `address` instead, without a new step (a view that corrects its own address). */
export function lookReplace(look: Look, address: string): Look {
  return { stack: look.stack.map((a, i) => (i === look.at ? address : a)), at: look.at };
}

/** The Look `delta` steps back (-1) or forward (+1), or as it was when there is no such step. */
export function lookStep(look: Look, delta: number): Look {
  const at = look.at + delta;
  if (at < 0 || at >= look.stack.length) return look;
  return { stack: look.stack, at };
}

/** What a click on a link asks for, from its modifier keys. */
export type LinkMods = { readonly shift?: boolean; readonly ctrl?: boolean; readonly meta?: boolean; readonly middle?: boolean };

/**
 * Where a link clicked in a kept pane goes.
 *
 *   - "tab": Ctrl- or ⌘-click.
 *   - "pane": Shift- or middle-click, kept beside.
 *   - "here": a link to the same kind of place the pane shows (another
 *     hiscore table, another page of the news): the pane moves on, as a
 *     place moves within itself.
 *   - "kept": a pane of that kind is already kept in the tab, so that pane
 *     moves on, where the reader keeps that kind of thing.
 *   - "look": anything else. A glance never changes the layout.
 */
export type LinkGoes = "tab" | "pane" | "here" | "kept" | "look";

export function linkGoes(opts: { readonly fromKind: string | null; readonly toKind: string | null; readonly keptKind: boolean; readonly mods?: LinkMods }): LinkGoes {
  const m = opts.mods ?? {};
  if (m.ctrl || m.meta) return "tab";
  if (m.shift || m.middle) return "pane";
  if (opts.toKind !== null && opts.toKind === opts.fromKind) return "here";
  if (opts.keptKind) return "kept";
  return "look";
}

/** A rectangle on the screen, in CSS pixels. */
export type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };

/** The Look's narrowest: a drop table or a log still reads. */
export const LOOK_MIN = 420;
/** The widest the Look chooses on its own; dragging its edge can make it wider. */
export const LOOK_AUTO_MAX = 720;
/** The least of the pane area a dragged-wide Look leaves showing. */
export const LOOK_EDGE = 48;

/** Narrower than LOOK_MIN, but beside the game: better a snug Look than a covered game. */
export const LOOK_SNUG = 280;
/** The least room under the game for the Look to sit there instead. */
export const LOOK_BELOW_MIN = 240;

/**
 * Where the Look sits over the pane area `area`. It docks to the right edge,
 * as wide as the room beside the game, between LOOK_MIN and LOOK_AUTO_MAX.
 * When the game is the rightmost thing, it docks left instead. It never
 * covers the game when it can help it: with less than LOOK_MIN beside the
 * game it is narrower (down to LOOK_SNUG), else it sits under the game when
 * there is room there, and only then covers part of it, below the game
 * pane's bar so the bar's buttons stay in reach. `chosen` is a width the
 * reader dragged to, which wins (kept inside the area). With no game in the
 * tab it takes LOOK_AUTO_MAX, or less on a narrow window.
 */
export function lookBox(area: Box, game: Box | null, chosen: number | null): Box & { readonly side: "left" | "right" | "below" } {
  const most = Math.max(LOOK_MIN, area.width - LOOK_EDGE);
  const areaRight = area.left + area.width;
  const areaBottom = area.top + area.height;
  let side: "left" | "right" = "right";
  let room = LOOK_AUTO_MAX;
  if (game) {
    const right = areaRight - (game.left + game.width);
    const left = game.left - area.left;
    // The game hugs the right edge: the room is on its left.
    if (right < LOOK_MIN && left > right) {
      side = "left";
      room = left;
    } else room = right;
  }
  let top = area.top;
  let min = LOOK_MIN;
  if (game && chosen === null && room < LOOK_MIN) {
    const gameBottom = game.top + game.height;
    if (room >= LOOK_SNUG) min = room;
    else if (areaBottom - gameBottom >= LOOK_BELOW_MIN) {
      return { left: game.left, top: gameBottom, width: areaRight - game.left, height: areaBottom - gameBottom, side: "below" };
    } else top = Math.max(area.top, game.top);
  }
  const auto = Math.min(LOOK_AUTO_MAX, Math.max(min, room));
  const width = Math.round(Math.min(most, area.width, chosen !== null ? Math.max(LOOK_MIN, chosen) : auto));
  const left = side === "right" ? areaRight - width : area.left;
  return { left, top, width, height: areaBottom - top, side };
}
