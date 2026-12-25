/**
 * The stage: one place at a time, full size, with the game as a window that
 * follows you.
 *
 * `/play` shows one place on its stage (the Community hub, a log, a clan, a
 * framed site page) and the game beside it, over it or in a corner. This
 * module is the pure part: how the game is presented, what each action does
 * to that, and how much room each part of the window gets. It knows nothing of
 * React or the DOM, so it is tested on its own (`stage.test.ts`).
 *
 * The game itself is one frame for the life of the page. Nothing here can
 * remount it: a presentation is only where that frame is drawn and at what
 * scale (`StageApp.tsx` lays the frame over a measured slot and scales it).
 */

/**
 * How the game is shown.
 * - `off`: not started.
 * - `playing`: the game takes the main area; the stage shrinks to a rail.
 * - `side`: the game and the stage share the window.
 * - `mini`: a small live picture in a corner while you browse.
 */
export type GameView = "off" | "playing" | "side" | "mini";

export const GAME_VIEWS: readonly GameView[] = ["off", "playing", "side", "mini"];

/** The client's canvas. */
export const GAME_W = 765;
export const GAME_H = 503;
/**
 * The client's page as it draws itself: the canvas and the row of controls
 * under it. The frame is always this size; only its scale changes, so the
 * client never sees a resize.
 */
export const FRAME_W = 765;
export const FRAME_H = 535;

/** The drawer at the side (chat and the kit's tools). */
export const DRAWER_W = 320;
/** The stage as a rail beside a playing game: narrower than this, it is hidden. */
export const RAIL_MIN = 300;
/** And never wider than this: past it, the game's column takes the room. */
export const RAIL_MAX = 440;
/** The stage beside the game, side by side, keeps at least this. */
export const SIDE_STAGE_MIN = 380;
/** The game's column side by side keeps at least this, or side by side is playing. */
export const SIDE_GAME_MIN = 300;
/** The game's own strip above it: world, size, close. */
export const GAME_HEAD_H = 30;
/** The mini window's picture, wide; its height follows the frame's shape. */
export const MINI_W = 300;
export const MINI_W_PHONE = 176;

/** Something the player did that may change how the game is shown. */
export type GameEvent =
  /** Play, or a click on the mini window: start the game, or bring it back big. */
  | { kind: "play" }
  /** The game and the stage side by side; starts the game when it is off. */
  | { kind: "side" }
  /** The game to the corner. Nothing to shrink when it is off. */
  | { kind: "mini" }
  /**
   * The player asked for a place from the bar (Community, Logs, …): reading
   * is what they want now, so a game that fills the window steps aside to its
   * corner. Side by side already shows the stage; it stays.
   */
  | { kind: "browse" }
  /** The game was closed (after asking). */
  | { kind: "close" };

/** How the game is shown on a phone: side by side has no room there, and is playing. */
export function shownAs(view: GameView, phone: boolean): GameView {
  return phone && view === "side" ? "playing" : view;
}

/** How the game is shown after `event`. */
export function gameAfter(view: GameView, event: GameEvent, phone = false): GameView {
  switch (event.kind) {
    case "play":
      return "playing";
    case "side":
      return phone ? "playing" : "side";
    case "mini":
      return view === "off" ? "off" : "mini";
    case "browse":
      return shownAs(view, phone) === "playing" ? "mini" : view;
    case "close":
      return "off";
  }
}

/**
 * Widths, in pixels, of the window's three columns on a wide screen: the
 * game's, the stage's and the drawer's. 0 means that column isn't drawn (the
 * stage stays mounted, only hidden, so what it shows keeps its place).
 * `view` is the presentation actually drawn: side by side becomes playing
 * when there is no room for both.
 */
export type Columns = { game: number; stage: number; drawer: number; view: GameView; rail: boolean };

export function columnsFor(view: GameView, width: number, drawer: boolean): Columns {
  const w = Math.max(0, Math.floor(width));
  // The drawer never takes more than half the window.
  const drawerW = drawer ? Math.min(DRAWER_W, Math.floor(w / 2)) : 0;
  const avail = w - drawerW;
  if (view === "off" || view === "mini") return { game: 0, stage: avail, drawer: drawerW, view, rail: false };
  if (view === "side") {
    const stage = Math.max(SIDE_STAGE_MIN, Math.floor(avail / 2));
    const game = avail - stage;
    if (game >= SIDE_GAME_MIN) return { game, stage, drawer: drawerW, view: "side", rail: false };
    // No room for both: the game comes first.
    return columnsFor("playing", width, drawer);
  }
  // Playing: the game at full size where it fits, the stage a rail beside it.
  const game = Math.min(avail, Math.max(FRAME_W, avail - RAIL_MAX));
  const rail = avail - game;
  if (rail < RAIL_MIN) return { game: avail, stage: 0, drawer: drawerW, view: "playing", rail: false };
  return { game, stage: rail, drawer: drawerW, view: "playing", rail: true };
}

/**
 * On a phone the window is one column. Playing, the game sits on top at the
 * width of the screen and whatever is open (the stage, or chat) goes under
 * it, so nothing covers the game. The height the game's part takes, strip
 * included; 0 when the game isn't on top.
 */
export function phoneGameHeight(view: GameView, width: number, height: number): number {
  if (shownAs(view, true) !== "playing") return 0;
  const picture = Math.floor((Math.max(0, width) * FRAME_H) / FRAME_W);
  return Math.min(GAME_HEAD_H + picture, Math.floor(Math.max(0, height) * 0.7));
}

/** The scale that fits the frame in a box, never above `max`. */
export function fitScale(box: { width: number; height: number }, max = 1): number {
  if (box.width <= 0 || box.height <= 0) return 0;
  return Math.min(max, box.width / FRAME_W, box.height / FRAME_H);
}

/** The frame placed in a box: its scale, and the offset that centres it there. */
export function placeFrame(box: { width: number; height: number }, max = 1): { scale: number; x: number; y: number } {
  const scale = fitScale(box, max);
  return {
    scale,
    x: Math.max(0, Math.round((box.width - FRAME_W * scale) / 2)),
    y: Math.max(0, Math.round((box.height - FRAME_H * scale) / 2)),
  };
}

/** The mini window's picture size. */
export function miniSize(phone: boolean): { width: number; height: number } {
  const width = phone ? MINI_W_PHONE : MINI_W;
  return { width, height: Math.round((width * FRAME_H) / FRAME_W) };
}

// ---------------------------------------------------------------- what is kept

export type DrawerTab = "chat" | "worlds" | "timers" | "settings";
export const DRAWER_TABS: readonly DrawerTab[] = ["chat", "worlds", "timers", "settings"];

/** What this browser keeps of the stage between visits. */
export type Kept = {
  /** The last place on the stage. */
  place: string;
  /** Whether the game was running when the page was left. */
  playing: boolean;
  drawer: DrawerTab | null;
  /** The corner the mini window sits in. */
  corner: "right" | "left";
};

export const STAGE_KEY = "zanaris.stage.v1";
export const HOME = "/community";

export const KEPT_DEFAULT: Kept = { place: HOME, playing: true, drawer: null, corner: "right" };

/** What was kept, read back strictly: anything odd is the default. */
export function readKept(raw: string | null): Kept {
  if (raw === null) return KEPT_DEFAULT;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return KEPT_DEFAULT;
  }
  if (typeof value !== "object" || value === null) return KEPT_DEFAULT;
  const v = value as Record<string, unknown>;
  const place = typeof v.place === "string" && v.place.startsWith("/") && !v.place.startsWith("//") && v.place.length <= 512 ? v.place : HOME;
  return {
    place,
    playing: typeof v.playing === "boolean" ? v.playing : KEPT_DEFAULT.playing,
    drawer: DRAWER_TABS.includes(v.drawer as DrawerTab) ? (v.drawer as DrawerTab) : null,
    corner: v.corner === "left" ? "left" : "right",
  };
}

/**
 * How the game starts when the page opens. The app's own front door (`/`,
 * `/play`) is for playing: the game starts big, unless it was closed when the
 * page was last left. A link to a place (a log in a Discord message) is for
 * reading: the place opens and the game waits for Play.
 */
export function gameAtStart(start: string | null, kept: Kept): GameView {
  const front = start === null || start === "/" || start === "/play";
  return front && kept.playing ? "playing" : "off";
}

/**
 * The bar's place a stage address belongs to, for marking it: a log is under
 * Logs, a clan under Clans. Null for anywhere else.
 */
export type BarPlace = "community" | "logs" | "clans" | "hiscores" | "records" | "news";

export function barPlaceOf(address: string): BarPlace | null {
  const path = address.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (path === "/community") return "community";
  if (path === "/adventurers" || path.startsWith("/adventurer/")) return "logs";
  if (path === "/clans" || path.startsWith("/clan/")) return "clans";
  if (path === "/hiscores/records") return "records";
  if (path === "/hiscores" || path.startsWith("/hiscores/")) return "hiscores";
  if (path === "/news" || path.startsWith("/news/")) return "news";
  return null;
}

/**
 * A name for a framed page the registry has no name for ("Page"): its first
 * path part, in words. `/economy/items` is "Economy".
 */
export function pageName(address: string, known: string): string {
  if (known !== "Page") return known;
  const first = pathOfAddress(address).split("/")[1] ?? "";
  if (!/^[a-z][a-z0-9-]*$/i.test(first)) return known;
  const words = first.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function pathOfAddress(address: string): string {
  return address.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
}
