/**
 * Where things go in `/play`, and the rule that keeps the game safe.
 *
 * `/play` is Zanaris Kit's window drawn in a browser. Everything about its
 * arrangement is decided here, in pure functions, so the rules can be tested
 * without a DOM and the components only draw what this returns.
 *
 * A **tab** is one arrangement you made. Each tab has three regions:
 *
 *   - **main**: the big area. In a tab that wants the game it is the game's
 *     place; in any other tab it holds one tool.
 *   - **below**: one tool under main, the width of main (chat, usually).
 *   - **side**: a column on the right, up to `SIDE_MAX` tools stacked.
 *
 * Opening a tool from the bar never replaces anything: it goes into main if a
 * tab without the game has nothing there yet, otherwise to the bottom of the
 * side column, then to the bottom row if that is empty, and when all of those
 * are taken nothing happens and the caller is told so. `whereWouldOpen` answers the same question without changing
 * anything, which is what the bar's hover preview draws.
 *
 * **The game is never closed or restarted as a side effect.** It runs in
 * exactly one tab, `gameTab`, or nowhere (`null`). Only four functions may
 * change `gameTab`, and each is a thing a person asked for by name:
 * `closeGame`, `closeTab` on the game's own tab (after the caller confirmed),
 * `startGame`, and `moveGameHere`. Moving the game between tabs is a change of
 * where it is drawn, never a reload: the page keeps one game frame for its
 * whole life and only moves it. `layout.test.ts` holds every other operation
 * to leaving `gameTab` alone.
 */

export const SIDE_MAX = 4;

/** The tools the bar offers, in the bar's order. */
export const BAR_TOOLS = [
  "chat",
  "hiscores",
  "worlds",
  "timers",
  "map",
  "news",
  "clans",
] as const;

export type BarTool = (typeof BAR_TOOLS)[number];

/**
 * Every tool id. `you` is the account tool (the Welcome box when signed out),
 * opened from the right end of the bar rather than from the strip. A page tool
 * is one of this site's own pages, by path: `page:/messages`.
 */
export type ToolId = BarTool | "you" | "help" | "settings" | `page:/${string}`;

export type Tab = {
  readonly id: string;
  readonly name: string;
  /** This tab is meant to hold the game. Whether it does is `gameTab`. */
  readonly wantsGame: boolean;
  /** The one tool in main, for a tab that does not want the game. */
  readonly main: ToolId | null;
  readonly below: ToolId | null;
  readonly side: readonly ToolId[];
  /** The tool last closed from the bottom row: it goes back there if the row is still empty. */
  readonly lastBelow?: ToolId | null;
};

export type State = {
  readonly tabs: readonly Tab[];
  readonly active: string;
  /** The tab the game is running in, or `null` when it is not running. */
  readonly gameTab: string | null;
  /** For tab ids: never reused, so a stale reference cannot hit a new tab. */
  readonly nextId: number;
};

export type Region = "main" | "below" | "side";

export type Layout = {
  readonly id: string;
  readonly name: string;
  /** What the + menu says the layout holds. */
  readonly holds: string;
  readonly wantsGame: boolean;
  readonly main: ToolId | null;
  readonly below: ToolId | null;
  readonly side: readonly ToolId[];
};

export const LAYOUTS: readonly Layout[] = [
  { id: "play", name: "Play", holds: "game, chat, you", wantsGame: true, main: null, below: "chat", side: ["you"] },
  { id: "skilling", name: "Skilling", holds: "game, timers, hiscores", wantsGame: true, main: null, below: null, side: ["timers", "hiscores"] },
  { id: "exploring", name: "Exploring", holds: "game, chat, map", wantsGame: true, main: null, below: "chat", side: ["map"] },
  { id: "community", name: "Community", holds: "news, clans, hiscores", wantsGame: false, main: "news", below: null, side: ["clans", "hiscores"] },
  { id: "empty", name: "Empty", holds: "nothing yet", wantsGame: false, main: null, below: null, side: [] },
];

export function layoutById(id: string): Layout | null {
  return LAYOUTS.find((layout) => layout.id === id) ?? null;
}

const PAGE_TITLES: Record<string, string> = {
  "/messages": "Messages",
  "/account": "Account",
  "/account/invites": "Invites",
  "/account/records": "Records",
  "/account/adventurer-log": "Your Adventurer Log",
  "/worldmap": "Map",
  "/clans": "Clans",
  "/rules": "Rules",
  "/register": "Register",
  "/hiscores": "Hiscores",
  "/hiscores/records": "Records",
  "/news": "News",
  "/adventurers": "Adventurers",
  "/community": "Community",
  "/serverlist": "Worlds",
};

/** What a tool is called on its pane and in messages. */
export function toolName(tool: ToolId): string {
  switch (tool) {
    case "chat":
      return "Chat";
    case "hiscores":
      return "Hiscores";
    case "worlds":
      return "Worlds";
    case "timers":
      return "Timers";
    case "map":
      return "Map";
    case "news":
      return "News";
    case "clans":
      return "Clans";
    case "you":
      return "You";
    case "help":
      return "Help";
    case "settings":
      return "Settings";
    default: {
      const full = pagePath(tool);
      if (full === null) return "Page";
      const path = full.split("?")[0].replace(/\/+$/, "") || "/";
      if (PAGE_TITLES[path]) return PAGE_TITLES[path];
      if (path.startsWith("/hiscores")) return "Hiscores";
      if (path.startsWith("/messages")) return "Messages";
      if (path.startsWith("/account")) return "Account";
      if (path.startsWith("/join/")) return "Invite";
      if (path.startsWith("/adventurer/")) return "Adventurer Log";
      if (path.startsWith("/clan/")) return "Clan";
      if (path.startsWith("/news/")) return "News";
      return "Page";
    }
  }
}

/** `page:/messages` -> `/messages`; anything else -> null. */
export function pagePath(tool: ToolId): string | null {
  return typeof tool === "string" && tool.startsWith("page:/") ? tool.slice(5) : null;
}

/**
 * A page tool for one of this site's own paths, or null. Only a plain
 * same-site path is accepted: no scheme, no `//host`, no backslashes, so a
 * stored or crafted id can never frame another site.
 */
export function pageTool(path: string): ToolId | null {
  if (!/^\/[A-Za-z0-9/_\-.?=&%]*$/.test(path) || path.startsWith("//") || path.includes("..")) {
    return null;
  }
  return `page:${path}` as ToolId;
}

function isToolId(value: unknown): value is ToolId {
  if (typeof value !== "string") return false;
  if ((BAR_TOOLS as readonly string[]).includes(value)) return true;
  if (value === "you" || value === "help" || value === "settings") return true;
  return value.startsWith("page:/") && pageTool(value.slice(5)) !== null;
}

// --- the starting state ------------------------------------------------------

function tabFrom(layout: Layout, id: string, name = layout.name): Tab {
  return { id, name, wantsGame: layout.wantsGame, main: layout.main, below: layout.below, side: [...layout.side] };
}

/** A first visit: one Play tab with the game in it. */
export function initialState(): State {
  const play = tabFrom(LAYOUTS[0], "t1");
  return { tabs: [play], active: play.id, gameTab: play.id, nextId: 2 };
}

export function activeTab(state: State): Tab {
  return state.tabs.find((tab) => tab.id === state.active) ?? state.tabs[0];
}

export function tabById(state: State, id: string): Tab | null {
  return state.tabs.find((tab) => tab.id === id) ?? null;
}

function replaceTab(state: State, tab: Tab): State {
  return { ...state, tabs: state.tabs.map((t) => (t.id === tab.id ? tab : t)) };
}

/** Where a tool is in a tab, or null when it is not there. */
export function regionOf(tab: Tab, tool: ToolId): Region | null {
  if (tab.main === tool && !tab.wantsGame) return "main";
  if (tab.below === tool) return "below";
  if (tab.side.includes(tool)) return "side";
  return null;
}

// --- opening and closing tools ------------------------------------------------

export type Placement =
  | { readonly kind: "already"; readonly region: Region }
  | { readonly kind: "main" }
  | { readonly kind: "side"; readonly index: number }
  | { readonly kind: "below" }
  | { readonly kind: "full" };

/** Where opening `tool` in the active tab would put it, changing nothing. */
export function whereWouldOpen(state: State, tool: ToolId): Placement {
  const tab = activeTab(state);
  const region = regionOf(tab, tool);
  if (region) return { kind: "already", region };
  if (!tab.wantsGame && tab.main === null) return { kind: "main" };
  if (tab.below === null && tab.lastBelow === tool) return { kind: "below" };
  if (tab.side.length < SIDE_MAX) return { kind: "side", index: tab.side.length };
  if (tab.below === null) return { kind: "below" };
  return { kind: "full" };
}

export type Change = { readonly state: State; readonly placement: Placement };

/** Opens `tool` in the active tab where `whereWouldOpen` says. Never replaces anything. */
export function openTool(state: State, tool: ToolId): Change {
  const placement = whereWouldOpen(state, tool);
  const tab = activeTab(state);
  switch (placement.kind) {
    case "main":
      return { state: replaceTab(state, { ...tab, main: tool }), placement };
    case "side":
      return { state: replaceTab(state, { ...tab, side: [...tab.side, tool] }), placement };
    case "below":
      return { state: replaceTab(state, { ...tab, below: tool }), placement };
    default:
      return { state, placement };
  }
}

/** Closes `tool` in the active tab. The game is not a tool and cannot be closed here. */
export function closeTool(state: State, tool: ToolId): State {
  const tab = activeTab(state);
  const region = regionOf(tab, tool);
  if (region === null) return state;
  if (region === "main") return replaceTab(state, { ...tab, main: null });
  if (region === "below") return replaceTab(state, { ...tab, below: null, lastBelow: tool });
  return replaceTab(state, { ...tab, side: tab.side.filter((t) => t !== tool) });
}

export type MoveResult = { readonly state: State; readonly moved: boolean };

/**
 * Moves a tool between below and side in the active tab. A tool already in
 * below swaps into the side column when there is room; when there is none the
 * move is refused rather than dropping anything.
 */
export function moveTool(state: State, tool: ToolId, to: "below" | "side"): MoveResult {
  const tab = activeTab(state);
  const from = regionOf(tab, tool);
  if (from === null || from === to) return { state, moved: false };
  if (to === "side") {
    if (from === "below" && tab.side.length < SIDE_MAX) {
      return { state: replaceTab(state, { ...tab, below: null, side: [...tab.side, tool] }), moved: true };
    }
    if (from === "main" && tab.side.length < SIDE_MAX) {
      return { state: replaceTab(state, { ...tab, main: null, side: [...tab.side, tool] }), moved: true };
    }
    return { state, moved: false };
  }
  // to below
  const side = tab.side.filter((t) => t !== tool);
  if (tab.below !== null) {
    if (side.length >= SIDE_MAX) return { state, moved: false };
    side.push(tab.below);
  }
  const main = from === "main" ? null : tab.main;
  return { state: replaceTab(state, { ...tab, main, below: tool, side }), moved: true };
}

/** Moves a side tool one place up or down its column. */
export function reorderSide(state: State, tool: ToolId, by: -1 | 1): State {
  const tab = activeTab(state);
  const at = tab.side.indexOf(tool);
  const to = at + by;
  if (at < 0 || to < 0 || to >= tab.side.length) return state;
  const side = [...tab.side];
  [side[at], side[to]] = [side[to], side[at]];
  return replaceTab(state, { ...tab, side });
}

// --- tabs ---------------------------------------------------------------------

export function switchTab(state: State, id: string): State {
  return tabById(state, id) ? { ...state, active: id } : state;
}

/**
 * A new tab from a layout, made active. It never moves or restarts the game:
 * when the game is running elsewhere, a layout that wants it shows where it is
 * instead. Only when the game is not running at all does it start here.
 */
export function newTab(state: State, layout: Layout | SavedLayout): State {
  const id = `t${state.nextId}`;
  const name = uniqueName(state, layout.name);
  const tab: Tab = { id, name, wantsGame: layout.wantsGame, main: layout.main, below: layout.below, side: [...layout.side] };
  const gameTab = state.gameTab === null && tab.wantsGame ? id : state.gameTab;
  return { tabs: [...state.tabs, tab], active: id, gameTab, nextId: state.nextId + 1 };
}

function uniqueName(state: State, base: string): string {
  const taken = new Set(state.tabs.map((t) => t.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
  }
}

export function renameTab(state: State, id: string, name: string): State {
  const tab = tabById(state, id);
  const trimmed = name.trim().slice(0, 24);
  if (!tab || trimmed === "") return state;
  return replaceTab(state, { ...tab, name: trimmed });
}

/** True when closing this tab would close the game, so the caller must ask first. */
export function closingTabStopsGame(state: State, id: string): boolean {
  return state.gameTab === id;
}

export function canCloseTab(state: State, id: string): boolean {
  return state.tabs.length > 1 && tabById(state, id) !== null;
}

/**
 * Closes a tab. When it holds the game this closes the game too, so call it
 * for that tab only after the person confirmed (`closingTabStopsGame`).
 */
export function closeTab(state: State, id: string): State {
  if (!canCloseTab(state, id)) return state;
  const index = state.tabs.findIndex((t) => t.id === id);
  const tabs = state.tabs.filter((t) => t.id !== id);
  const active = state.active === id ? tabs[Math.max(0, index - 1)].id : state.active;
  const gameTab = state.gameTab === id ? null : state.gameTab;
  return { ...state, tabs, active, gameTab };
}

/** Moves the running game into the active tab. Drawn elsewhere, never reloaded. */
export function moveGameHere(state: State): State {
  if (state.gameTab === null) return state;
  const tab = activeTab(state);
  const moved = tab.wantsGame ? tab : withRoomForGame(tab);
  return { ...replaceTab(state, moved), gameTab: tab.id };
}

/** Starts the game in the active tab, when it is not running anywhere. */
export function startGame(state: State): State {
  if (state.gameTab !== null) return state;
  const tab = activeTab(state);
  const started = tab.wantsGame ? tab : withRoomForGame(tab);
  return { ...replaceTab(state, started), gameTab: tab.id };
}

/** The person closed the game, by its own close button, after confirming. */
export function closeGame(state: State): State {
  return { ...state, gameTab: null };
}

/**
 * A tab without the game, made to hold it: its main tool moves to the side
 * column (or below, if the column is full) rather than being dropped.
 */
function withRoomForGame(tab: Tab): Tab {
  if (tab.main === null) return { ...tab, wantsGame: true };
  if (tab.below === null && tab.side.length >= SIDE_MAX) return { ...tab, wantsGame: true, main: null, below: tab.main };
  // The column may run one over its limit here rather than lose a tool the
  // person opened; it only limits what the bar may add.
  return { ...tab, wantsGame: true, main: null, side: [tab.main, ...tab.side] };
}

// --- saved layouts ---------------------------------------------------------------

export type SavedLayout = Omit<Layout, "id" | "holds">;

export function saveLayout(tab: Tab): SavedLayout {
  return { name: tab.name, wantsGame: tab.wantsGame, main: tab.main, below: tab.below, side: [...tab.side] };
}

/** What a saved layout holds, for the + menu. */
export function describeLayout(layout: SavedLayout): string {
  const parts: string[] = [];
  if (layout.wantsGame) parts.push("game");
  for (const tool of [layout.main, layout.below, ...layout.side]) {
    if (tool) parts.push(toolName(tool).toLowerCase());
  }
  return parts.length ? parts.join(", ") : "nothing yet";
}

// --- storing it in the browser ---------------------------------------------------

export type Stored = { readonly state: State; readonly saved: readonly SavedLayout[] };

export const STORAGE_KEY = "zanaris.play.v1";

function readTab(value: unknown): Tab | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== "string" || !/^t\d+$/.test(v.id)) return null;
  if (typeof v.name !== "string" || v.name.trim() === "") return null;
  if (typeof v.wantsGame !== "boolean") return null;
  const main = v.main === null ? null : isToolId(v.main) ? v.main : undefined;
  const below = v.below === null ? null : isToolId(v.below) ? v.below : undefined;
  if (main === undefined || below === undefined || !Array.isArray(v.side)) return null;
  // One over the limit is allowed: making room for the game may leave it so.
  const side = v.side.filter(isToolId).slice(0, SIDE_MAX + 1);
  return { id: v.id, name: v.name.slice(0, 24), wantsGame: v.wantsGame, main, below, side: [...new Set(side)] };
}

function readSaved(value: unknown): SavedLayout | null {
  const tab = readTab({ ...(value as object), id: "t0" });
  return tab ? saveLayout(tab) : null;
}

/**
 * What the browser stored, checked field by field, or a first visit. Anything
 * malformed falls back rather than half-loading. A reload restarts the page
 * and the game with it, at the login screen, in the tab it was in (or the
 * first with a place for it). A game the person had closed stays closed.
 */
export function restore(raw: string | null): Stored {
  const fresh = { state: initialState(), saved: [] };
  if (!raw) return fresh;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fresh;
  }
  if (typeof parsed !== "object" || parsed === null) return fresh;
  const p = parsed as Record<string, unknown>;
  const s = p.state as Record<string, unknown> | undefined;
  if (!s || !Array.isArray(s.tabs)) return fresh;
  const tabs = s.tabs.map(readTab).filter((t): t is Tab => t !== null);
  if (tabs.length === 0 || new Set(tabs.map((t) => t.id)).size !== tabs.length) return fresh;
  const active = typeof s.active === "string" && tabs.some((t) => t.id === s.active) ? s.active : tabs[0].id;
  // The tab the game was in, when it is still there and still has a place
  // for it; otherwise the first that does.
  const kept = typeof s.gameTab === "string" ? tabs.find((t) => t.id === s.gameTab && t.wantsGame) : undefined;
  const gameTab = kept?.id ?? (s.gameTab === null ? null : (tabs.find((t) => t.wantsGame)?.id ?? null));
  const maxId = Math.max(...tabs.map((t) => Number(t.id.slice(1))));
  const nextId = typeof s.nextId === "number" && s.nextId > maxId ? s.nextId : maxId + 1;
  const saved = Array.isArray(p.saved) ? p.saved.map(readSaved).filter((l): l is SavedLayout => l !== null).slice(0, 12) : [];
  return { state: { tabs, active, gameTab, nextId }, saved };
}

export function store(stored: Stored): string {
  return JSON.stringify({ state: stored.state, saved: stored.saved });
}
