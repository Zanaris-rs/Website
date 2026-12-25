/**
 * The side panel: the one place beside the game where the community shows.
 *
 * Modelled on the 2004 client's stone side panel: a row of icon tabs over one
 * content area, and a second row under it. Everything the app opens (a log,
 * a clan, Edit your log, a framed page, a tool) shows here, one at a time,
 * with its own back and forward through everything it showed. This module is
 * the pure part: what the panel shows, which tab that lights, how wide the
 * panel is, and how the game fits beside it.
 */

import { isToolId, pagePath, type ToolId } from "./tools";
import { addressOfTool, viewOf } from "./views";

// ---------------------------------------------------------------- tabs

export type SideTab =
  | "community"
  | "logs"
  | "clans"
  | "hiscores"
  | "records"
  | "news"
  | "chat"
  | "you"
  | "messages"
  | "mylog"
  | "worlds"
  | "timers"
  | "map"
  | "settings";

/** The row over the panel: the community, as the client's top row was combat and skills. */
export const TOP_TABS: readonly SideTab[] = ["community", "logs", "clans", "hiscores", "records", "news", "chat"];
/** The row under it: you and the game's helpers, as the client's bottom row was friends and options. */
export const BOTTOM_TABS: readonly SideTab[] = ["you", "messages", "mylog", "worlds", "timers", "map", "settings"];

export const TAB_NAMES: Readonly<Record<SideTab, string>> = {
  community: "Community",
  logs: "Adventurer Logs",
  clans: "Clans",
  hiscores: "Hiscores",
  records: "Records",
  news: "News",
  chat: "Chat",
  you: "You",
  messages: "Messages",
  mylog: "Your log",
  worlds: "Worlds",
  timers: "Timers",
  map: "Map",
  settings: "Settings",
};

/** Where a tab goes when it has not been anywhere yet, or is clicked while lit. */
export function tabHome(tab: SideTab, username: string | null): ToolId {
  switch (tab) {
    case "messages":
      return "page:/messages";
    case "mylog":
      // Signed out, Edit your log says what it is and offers Log in.
      return username ? (`page:/adventurer/${username}` as ToolId) : "page:/account/adventurer-log";
    default:
      return tab;
  }
}

/** The tab a place lights, or null for a page no tab holds. */
export function tabOf(tool: ToolId, username: string | null): SideTab | null {
  switch (tool) {
    case "community":
    case "logs":
    case "clans":
    case "hiscores":
    case "records":
    case "news":
    case "chat":
    case "worlds":
    case "timers":
    case "map":
    case "settings":
    case "you":
      return tool;
  }
  const address = addressOfTool(tool);
  if (address === null) return null;
  const view = viewOf(address);
  switch (view?.kind) {
    case "community":
      return "community";
    case "logs":
      return "logs";
    case "log":
      return username !== null && view.key === username ? "mylog" : "logs";
    case "clans":
    case "clan":
      return "clans";
    case "hiscores":
      return "hiscores";
    case "records":
      return "records";
    case "account":
      return "you";
    case "messages":
      return "messages";
    case "owner":
      // Your records are records; the rest of Edit your log is your log.
      return view.key === "records" ? "records" : "mylog";
  }
  const path = (pagePath(tool) ?? "").split("?")[0];
  if (path === "/news" || path.startsWith("/news/")) return "news";
  if (path === "/worldmap") return "map";
  if (path === "/serverlist") return "worlds";
  return null;
}

// ---------------------------------------------------------------- width

/**
 * How much of the window the panel takes, said as what it leaves the game:
 * `side` the game at its own size, `wide` the game at three quarters, `read`
 * the game at half, in the corner, still running.
 */
export type Width = "side" | "wide" | "read";
export const WIDTHS: readonly Width[] = ["side", "wide", "read"];

/**
 * Two kinds of place, each with the width it was last given: browsing (the
 * directories, the boards, the tools) and reading (a log, a clan, your own
 * pages, a framed page, the map). Picking Read on a log makes the next log
 * open for reading too, and going back to Community gives the game its room.
 */
export type Room = "browse" | "read";

export function roomOf(tool: ToolId): Room {
  if (tool === "map") return "read";
  const address = addressOfTool(tool);
  if (address === null) return "browse";
  const view = viewOf(address);
  if (view === null) {
    // A framed page: News keeps its own list, every other page is for reading.
    return tool === "news" ? "browse" : "read";
  }
  switch (view.kind) {
    case "log":
    case "clan":
    case "account":
    case "owner":
    case "messages":
      return "read";
    default:
      return "browse";
  }
}

// ---------------------------------------------------------------- the panel's trail

/** One step on the panel's trail. `id` names the visit, so a framed page that moves on inside it keeps its frame. */
export type Entry = { readonly tool: ToolId; readonly id: number };

export type Panel = {
  readonly stack: readonly Entry[];
  readonly at: number;
  /** The next visit's id. */
  readonly seq: number;
  readonly widths: Readonly<Record<Room, Width>>;
  /** Where each tab was last, so going back to a tab finds it as it was left. */
  readonly last: Readonly<Partial<Record<SideTab, ToolId>>>;
};

export const HOME: ToolId = "community";
/** Steps kept behind and ahead; older ones fall off the back. */
export const TRAIL_MAX = 60;
const DEFAULT_WIDTHS: Readonly<Record<Room, Width>> = { browse: "side", read: "side" };

export function initialPanel(tool: ToolId = HOME): Panel {
  return { stack: [{ tool, id: 1 }], at: 0, seq: 2, widths: DEFAULT_WIDTHS, last: {} };
}

export function currentEntry(p: Panel): Entry {
  return p.stack[p.at] ?? p.stack[0];
}

export function current(p: Panel): ToolId {
  return currentEntry(p).tool;
}

function remember(p: Panel, username: string | null): Panel {
  const tool = current(p);
  const tab = tabOf(tool, username);
  if (tab === null || p.last[tab] === tool) return p;
  return { ...p, last: { ...p.last, [tab]: tool } };
}

/** The panel moves on to `tool`, as a new step; what was ahead is dropped, as a browser does. */
export function visit(p: Panel, tool: ToolId, username: string | null): Panel {
  if (current(p) === tool) return p;
  const kept = p.stack.slice(0, p.at + 1);
  const stack = [...kept, { tool, id: p.seq }].slice(-TRAIL_MAX);
  return remember({ ...p, stack, at: stack.length - 1, seq: p.seq + 1 }, username);
}

/** The step it is on shows `tool` instead: a search that named a log, a framed page that moved on. */
export function replace(p: Panel, tool: ToolId, username: string | null): Panel {
  if (current(p) === tool) return p;
  const stack = p.stack.map((e, i) => (i === p.at ? { tool, id: e.id } : e));
  return remember({ ...p, stack }, username);
}

export function canStep(p: Panel, delta: number): boolean {
  const to = p.at + delta;
  return to >= 0 && to < p.stack.length;
}

/** Back (-1) or forward (+1) on the panel's own trail. */
export function step(p: Panel, delta: number, username: string | null): Panel {
  if (!canStep(p, delta)) return p;
  return remember({ ...p, at: p.at + delta }, username);
}

/**
 * The browser's Back or Forward named `tool`: the nearest step that shows it,
 * else a new step. The window's history skips the tools that have no address,
 * so the step it names need not be the very next one.
 */
export function seek(p: Panel, tool: ToolId, username: string | null): Panel {
  if (current(p) === tool) return p;
  let best = -1;
  for (let i = 0; i < p.stack.length; i++) {
    if (p.stack[i].tool !== tool) continue;
    if (best === -1 || Math.abs(i - p.at) < Math.abs(best - p.at)) best = i;
  }
  if (best === -1) return visit(p, tool, username);
  return remember({ ...p, at: best }, username);
}

/**
 * Where clicking a tab goes: back where that tab was left, or its home when
 * it is the tab already lit (the client's tabs, and a phone's, work so).
 */
export function tabTarget(p: Panel, tab: SideTab, username: string | null): ToolId {
  const home = tabHome(tab, username);
  if (tabOf(current(p), username) === tab) return home;
  const last = p.last[tab];
  // A place that has since become another tab's (you signed in as someone else) is not this tab's.
  return last !== undefined && tabOf(last, username) === tab ? last : home;
}

export function widthOf(p: Panel): Width {
  return p.widths[roomOf(current(p))];
}

/** The width for the kind of place the panel shows now, kept for the next place of that kind. */
export function setWidth(p: Panel, width: Width): Panel {
  const room = roomOf(current(p));
  if (p.widths[room] === width) return p;
  return { ...p, widths: { ...p.widths, [room]: width } };
}

// ---------------------------------------------------------------- keeping it

export const PANEL_KEY = "zanaris.play.panel.v1";

/** What a reload keeps: the place, the widths, where each tab was. Not the trail: the window's history is gone too. */
export function storePanel(p: Panel): string {
  return JSON.stringify({ v: 1, tool: current(p), widths: p.widths, last: p.last });
}

export function restorePanel(raw: string | null): Panel {
  if (raw === null) return initialPanel();
  try {
    const data = JSON.parse(raw) as { v?: unknown; tool?: unknown; widths?: unknown; last?: unknown };
    if (data?.v !== 1) return initialPanel();
    const base = initialPanel(isToolId(data.tool) ? data.tool : HOME);
    const widths = { ...DEFAULT_WIDTHS };
    if (data.widths && typeof data.widths === "object") {
      for (const room of ["browse", "read"] as const) {
        const w = (data.widths as Record<string, unknown>)[room];
        if (typeof w === "string" && (WIDTHS as readonly string[]).includes(w)) widths[room] = w as Width;
      }
    }
    const last: Partial<Record<SideTab, ToolId>> = {};
    if (data.last && typeof data.last === "object") {
      for (const tab of [...TOP_TABS, ...BOTTOM_TABS]) {
        const t = (data.last as Record<string, unknown>)[tab];
        if (isToolId(t)) last[tab] = t;
      }
    }
    return { ...base, widths, last };
  } catch {
    return initialPanel();
  }
}

// ---------------------------------------------------------------- the game beside it

/** The client draws at this size and no other. */
export const GAME_W = 765;
export const GAME_H = 503;
/** The narrowest the panel goes: the client's own side panel plus room for a log's card. */
export const PANEL_MIN = 380;
/** Space around the game in its column. */
export const GUTTER = 6;
/** The chatbox goes under the game only when it gets at least this much height. */
export const CHAT_MIN = 120;
/** The bar over the small game in Read, that takes you back to it. */
export const BACK_BAR = 40;
const SCALE: Readonly<Record<Width, number>> = { side: 1, wide: 0.75, read: 0.5 };
/** Smaller than this and the client is unreadable; a window that small is a phone's. */
const SCALE_MIN = 0.3;

export type Fit = {
  /** How much the game is drawn at: 1 is its own 765×503. */
  readonly scale: number;
  /** The game's drawn size. */
  readonly game: { readonly width: number; readonly height: number };
  /** The game's column, gutters included. */
  readonly column: number;
  readonly panel: number;
  /** Whether the chatbox fits under the game. */
  readonly chat: boolean;
};

const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * How the game and the panel share `area` (the window under the top bar).
 * The game is never cropped: it is drawn whole, at the width's size where the
 * window allows, smaller where it doesn't, and never larger than its own.
 */
export function fit(area: { width: number; height: number }, width: Width): Fit {
  const top = width === "read" ? BACK_BAR : 0;
  const byWidth = (area.width - PANEL_MIN - 2 * GUTTER) / GAME_W;
  const byHeight = (area.height - top - 2 * GUTTER) / GAME_H;
  const scale = round(Math.max(SCALE_MIN, Math.min(SCALE[width], byWidth, byHeight, 1)));
  const game = { width: Math.round(GAME_W * scale), height: Math.round(GAME_H * scale) };
  const column = game.width + 2 * GUTTER;
  const panel = Math.max(0, area.width - column);
  const chat = area.height - top - game.height - 2 * GUTTER >= CHAT_MIN;
  return { scale, game, column, panel, chat };
}

/** A phone shows the game or the panel, each the whole width. */
export function phoneFit(area: { width: number; height: number }): Fit {
  const scale = round(Math.max(0.1, Math.min(1, (area.width - 2 * GUTTER) / GAME_W, (area.height - 2 * GUTTER) / GAME_H)));
  const game = { width: Math.round(GAME_W * scale), height: Math.round(GAME_H * scale) };
  const chat = area.height - game.height - 2 * GUTTER >= CHAT_MIN;
  return { scale, game, column: area.width, panel: area.width, chat };
}
