/**
 * The game's shape, and how the window shares its width. Pure rules;
 * `StageApp` draws them.
 *
 * The game moves only when the player moves it. It is either **docked**, a
 * column on the window's left or right edge with a divider that drags, or
 * **floating**, a small live window dragged anywhere over the page, which
 * snaps to the nearest corner, or docks when dropped near a side. Picking a
 * place, switching tabs or opening chat never moves it.
 */

import { FRAME_H, FRAME_W } from "./stage";

export type Side = "left" | "right";
export type Corner = "tl" | "tr" | "bl" | "br";

export type GameState = {
  /** Running. Off only after Close (which asks), or when a link opened the page. */
  readonly on: boolean;
  readonly floating: boolean;
  /** Where it docks. */
  readonly side: Side;
  /** Its docked width, as the divider left it. */
  readonly dockWidth: number;
  /** The corner it floats in. */
  readonly corner: Corner;
  readonly floatWidth: number;
};

/** A docked game is drawn this wide at least, and never wider than its own 765. */
export const DOCK_MIN = 300;
export const DOCK_MAX = FRAME_W;
/** The page keeps this much beside the game: below it the sidebar folds, then the drawer floats. */
export const PAGE_MIN = 380;
export const FLOAT_MIN = 240;
export const FLOAT_MAX = 480;
export const FLOAT_DEFAULT = 300;
/** The floating game's head (its label and buttons), above the picture. */
export const FLOAT_HEAD = 26;
/** How far in from the page's edges a floating game sits. */
export const SNAP = 8;
/** Dropped this close to a side, a floating game docks there. */
export const DOCK_EDGE = 40;
/** A docked game's column draws its edge outside its width, so a full-size game fits it exactly. */
export const GAME_EDGE = 2;
export const SIDEBAR_W = 200;
export const SIDEBAR_ICONS = 48;
export const DRAWER_W = 320;

export const GAME_DEFAULT: GameState = { on: true, floating: false, side: "right", dockWidth: DOCK_MAX, corner: "br", floatWidth: FLOAT_DEFAULT };

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export type Widths = {
  /** The sidebar's width: open, folded to icons, or 0 when the game takes the window. */
  readonly sidebar: number;
  /** The sidebar was folded for room, not by the player. */
  readonly sidebarAuto: boolean;
  readonly page: number;
  /** The drawer's column; 0 when it is shut, or floats over the page's edge. */
  readonly drawer: number;
  readonly drawerFloats: boolean;
  /** The docked game's column, its edge (`GAME_EDGE`) not counted; 0 when it floats or is off. */
  readonly game: number;
  /** No room for the page beside even the smallest game: the game takes the window. */
  readonly full: boolean;
};

/**
 * How a window `width` wide is shared. The game never gives way to the
 * others: it shrinks only so the page keeps its least beside a folded sidebar,
 * and takes the whole window when even its least can't leave that. Then the
 * sidebar folds to icons, and then the drawer floats over the page instead of
 * taking a column.
 */
export function widthsFor(o: { width: number; game: GameState; sidebarOpen: boolean; drawer: boolean }): Widths {
  const { width } = o;
  let game = o.game.on && !o.game.floating ? clamp(o.game.dockWidth, DOCK_MIN, DOCK_MAX) : 0;
  const edge = game > 0 ? GAME_EDGE : 0;
  if (game > 0) {
    game = Math.min(game, Math.max(DOCK_MIN, width - edge - SIDEBAR_ICONS - PAGE_MIN));
    if (width - game - edge - SIDEBAR_ICONS < PAGE_MIN) {
      return { sidebar: 0, sidebarAuto: true, page: 0, drawer: 0, drawerFloats: o.drawer, game: width, full: true };
    }
  }
  let sidebar = o.sidebarOpen ? SIDEBAR_W : SIDEBAR_ICONS;
  let sidebarAuto = false;
  let drawer = o.drawer ? DRAWER_W : 0;
  let drawerFloats = false;
  const room = () => width - game - edge - sidebar - drawer;
  if (room() < PAGE_MIN && sidebar === SIDEBAR_W) {
    sidebar = SIDEBAR_ICONS;
    sidebarAuto = true;
  }
  if (room() < PAGE_MIN && drawer > 0) {
    drawer = 0;
    drawerFloats = true;
  }
  return { sidebar, sidebarAuto, page: Math.max(0, room()), drawer, drawerFloats, game, full: false };
}

/** A floating game `width` wide is this tall: its picture, and its head. */
export function floatHeight(width: number): number {
  return Math.round((width * FRAME_H) / FRAME_W) + FLOAT_HEAD;
}

export type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
type Area = { readonly width: number; readonly height: number };

/** A box kept inside the area, as far as it fits. */
export function clampBox(box: Box, area: Area): Box {
  return { ...box, left: clamp(box.left, 0, Math.max(0, area.width - box.width)), top: clamp(box.top, 0, Math.max(0, area.height - box.height)) };
}

/** Where a floating game sits in its corner of an area, a margin in. */
export function floatRect(corner: Corner, width: number, area: Area): Box {
  const w = clamp(width, FLOAT_MIN, Math.max(FLOAT_MIN, Math.min(FLOAT_MAX, area.width - 2 * SNAP)));
  const h = floatHeight(w);
  const left = corner === "tr" || corner === "br" ? area.width - w - SNAP : SNAP;
  const top = corner === "bl" || corner === "br" ? area.height - h - SNAP : SNAP;
  return clampBox({ left, top, width: w, height: h }, area);
}

/** The side a floating game being dragged is near enough to dock on, if any. */
export function nearEdge(box: Box, area: Area): Side | null {
  if (box.left <= DOCK_EDGE) return "left";
  if (box.left + box.width >= area.width - DOCK_EDGE) return "right";
  return null;
}

/** Where a floating game goes when it is let go: docked on a side it was near, else the nearest corner. */
export function dropFloat(box: Box, area: Area, phone = false): { dock: Side } | { corner: Corner } {
  const edge = phone ? null : nearEdge(box, area);
  if (edge) return { dock: edge };
  const right = box.left + box.width / 2 > area.width / 2;
  const bottom = box.top + box.height / 2 > area.height / 2;
  return { corner: bottom ? (right ? "br" : "bl") : right ? "tr" : "tl" };
}

/** What was kept of the game, read back strictly: anything odd is the default. */
export function readGame(raw: unknown): GameState {
  const v = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi ? x : d);
  return {
    on: typeof v.on === "boolean" ? v.on : GAME_DEFAULT.on,
    floating: typeof v.floating === "boolean" ? v.floating : GAME_DEFAULT.floating,
    side: v.side === "left" || v.side === "right" ? v.side : GAME_DEFAULT.side,
    dockWidth: num(v.dockWidth, DOCK_MIN, DOCK_MAX, GAME_DEFAULT.dockWidth),
    corner: v.corner === "tl" || v.corner === "tr" || v.corner === "bl" || v.corner === "br" ? v.corner : GAME_DEFAULT.corner,
    floatWidth: num(v.floatWidth, FLOAT_MIN, FLOAT_MAX, GAME_DEFAULT.floatWidth),
  };
}

/**
 * Whether the game runs when the page opens. The front door (`/`, `/play`)
 * is for playing, unless it was closed when the page was last left. A link to
 * a place is for reading: the game waits for Play.
 */
export function gameOnAtStart(start: string | null, keptOn: boolean): boolean {
  const front = start === null || start === "/" || start === "/play" || start === "/title";
  return front && keptOn;
}
