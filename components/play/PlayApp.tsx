"use client";

/* eslint-disable @next/next/no-img-element --
   Kit sprites and chatheads: pixel art at its exact size, a few hundred bytes
   each. `next/image` would re-encode and lazy-load them for nothing; the
   site’s own exemption (components/site/Tile.tsx) is for the same reason. */

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import ChatheadFace from "@/components/game/ChatheadFace";
import { displayName } from "@/lib/hiscores/format";
import type { PlayAccount } from "@/lib/play/account";
import { useModKey } from "@/lib/play/keys";
import { watchLogWrites } from "@/lib/play/log-writes";
import { PHONE_QUERY, SHRINK_QUERY, placeGame } from "@/lib/play/game-frame";
import { installRefreshGuard } from "@/lib/play/refresh-guard";
import { ARRIVAL_KEY, type ArrivalStep, arrivalAfter, arrivalStep } from "@/lib/play/arrival";
import {
  LAYOUTS,
  STORAGE_KEY,
  type DragSource,
  gameFitsAfter,
  type Placement,
  type SavedLayout,
  type Size,
  type Spec,
  type State,
  type Stored,
  type Tab,
  type Opened,
  activeTab,
  canCloseTab,
  closeOthers,
  duplicateTab,
  evenAll,
  isPlace,
  openBeside,
  openFromList,
  openOverStandIn,
  canDrop,
  closedFrom,
  fitGameExactly,
  gameIsFitted,
  reopen,
  closeGame,
  closeLeaf,
  closeTab,
  closingTabStopsGame,
  describeLayout,
  dropOn,
  evenSplit,
  fillPane,
  gameLeaf,
  gameTab as gameTabOf,
  initialState,
  moveGameHere,
  newTab,
  openAddress,
  openTool,
  phonePanes,
  phoneShown,
  paneToNewTab,
  renameTab,
  replaceContent,
  resize,
  restore,
  saveLayout,
  withTitles,
  splitPane,
  startGame,
  store,
  swapLeaves as swapPanes,
  switchTab,
  tabById,
  toolInNewTab,
} from "@/lib/play/layout";
import { closeOtherPages, closePage, movePage, nudgePage, openPage, pageKey, pageKind, pageToPane, showPage, withRoot } from "@/lib/play/pages";
import FloatWindow from "./FloatWindow";
import lk from "./Pop.module.css";
import type { GoItem } from "@/lib/play/goto";
import { type SidebarEntry, litEntry, modeSwitch, sidebarSections } from "@/lib/play/sidebar";
import { BAR_TOOLS, pageTool, toolName, type ToolId } from "@/lib/play/tools";
import { addressOfTool, historyUrl, linkTarget, nameOfView, normaliseAddress, pushTrail, toolForAddress, trailAt, viewOf, type Trail as ViewTrail } from "@/lib/play/views";
import { GAME_CLIENT, SEAM, type Content, type Leaf, type Node, type Split, type Zone, findLeaf, leafHolding, leaves, parentOf, rectsOf, setPages, zoneAt } from "@/lib/play/tree";
import { KIT_RELEASES_URL } from "@/lib/site";
import { clientUrl, type WorldEntry } from "@/lib/worlds";
import { HOME_WORLD, HOME_WORLD_ID, homeWorldAction, homeWorldNote, kitBridge } from "@/lib/play/kit";
import { useKit } from "./useKit";

import * as I from "./Glyphs";
import { iconFor } from "./icons";
import Arrival from "./Arrival";
import GoTo, { type GoHow } from "./GoTo";
import Sidebar, { type PickHow } from "./Sidebar";
import sb from "./Sidebar.module.css";
import LoginMenu from "./LoginMenu";
import PagePane, { type Trail } from "./PagePane";
import { useKeepScroll } from "./useKeepScroll";
import NativeBody, { NATIVE_KINDS } from "./views/NativeBody";
import type { ViewCtx } from "./views/NativeView";
import {
  ChatPane,
  HelpOverlay,
  RulesOverlay,
  SettingsPane,
  TimersPane,
  WorldsPane,
  YouPane,
  pathFor,
  type PlayCtx,
  type Settings,
} from "./tools";
import { Swatch } from "./Appearance";
import { useEscape } from "@/lib/play/escape";
import { useAppearance } from "./useAppearance";
import { type ChatMode, useChat } from "./useChat";
import { formatClock, secondsLeft, type Timer, useTimers } from "./useTimers";
import { useWriteWhenChanged } from "./useWriteWhenChanged";
import s from "./Play.module.css";

/**
 * `/play`: Zanaris Kit’s window, in a browser.
 *
 * It is the kit’s window too: the kit’s Zanaris window loads this page live,
 * so the two are one app. What the kit adds (your home server as a world)
 * comes through its bridge, `lib/play/kit.ts`, and only there.
 *
 * A tab is a pane tree (`lib/play/tree.ts`, the kit’s own model) and this
 * draws it: splits as flex rows and columns, a seam between every two panes
 * that resizes them, a header on every pane that drags it. Three promises
 * hold it together:
 *
 * 1. The game is one frame for the life of the page. It is mounted here, at
 *    the root, and laid over the game pane of whichever tab is in front.
 *    Panes, tabs and menus come and go around it; none of them can unmount
 *    it, because none of them contain it. Only closing the game, closing its
 *    tab, and switching world end it, and each asks first. A world switch
 *    makes a new frame rather than moving the old one, so the browser’s Back
 *    has no step that could take the game back to the old world.
 * 2. Nothing is replaced unless asked. The sidebar opens a place in a pane
 *    of its own (halving the biggest place pane, never the game or chat);
 *    a link moves its own pane on, which its back arrow undoes; right-click
 *    offers here, a new pane or a new tab. A drop in a pane’s middle swaps
 *    two panes, never covers one.
 * 3. Every action shows where it went: the sidebar draws the spot before the
 *    click, a drag draws the drop, and the pane flashes after.
 */

type Props = {
  account: PlayAccount | null;
  worlds: readonly WorldEntry[];
  invite: string | null;
  /** The address the browser opened, when it was not /play itself. */
  start: string | null;
  /** A stand-in client for local checking; null for the world’s own client. */
  gameUrl: string | null;
  chatMode: ChatMode;
};

type Menu =
  | { kind: "app" }
  | { kind: "new"; x: number }
  | { kind: "you" }
  | { kind: "login" }
  | { kind: "tabs"; x: number }
  | { kind: "tab"; id: string; x: number }
  | { kind: "pane"; leafId: string; x: number; y: number; next: readonly Neighbour[] }
  /** A place: a link in a pane (`from` it), a pane's own, or a sidebar entry. */
  | { kind: "link"; address: string; x: number; y: number; from?: string }
  /** The game, or one of its helpers, in the sidebar. */
  | { kind: "entry"; entry: SidebarEntry; x: number; y: number }
  /** A pane's back or forward: every step it has been. */
  | { kind: "trail"; leafId: string; x: number; y: number }
  | { kind: "seam"; splitId: string; x: number; y: number }
  /** A page's tab in a pane's header, right-clicked. */
  | { kind: "page"; leafId: string; tool: ToolId; x: number; y: number }
  /** The worlds, over the game pane from its globe: a popover, not a pane. */
  | { kind: "worlds"; x: number; y: number }
  | { kind: "timers"; x: number; y: number }
  /** A phone's list of everything, from the bar. */
  | { kind: "places" }
  /** The bar's Theme menu. */
  | { kind: "theme"; x: number };

/**
 * How an opening was asked for: a click's own way, a new pane, a new tab,
 * this pane (`into`), or the pane of its kind for a link clicked in `linkFrom`.
 */
type OpenOpts = { history?: boolean; how?: PickHow; side?: "right" | "bottom"; near?: string; into?: string; linkFrom?: string };

type Action = { label: string; tone?: "red" | "quiet"; run?: () => void };
type Dialog = { title: string; body: React.ReactNode; actions: Action[]; /** The body has a field to type in, which takes focus. */ field?: boolean };
type Note = { id: number; text: React.ReactNode; tone: "ok" | "bad"; undo?: () => void };
type Box = { left: number; top: number; width: number; height: number };
/** A dashed box over the panes: where something would open, or land. */
type Ghost = { box: Box; label: string; tone: "open" | "here" | "no" };
/** A page's tab being dragged out of its pane. */
type PageDrag = { readonly leafId: string; readonly tool: ToolId };
/** `quiet`: a soft glow and no tag, for a pane a link changed beside the one clicked. */
type Flash = { leafId: string; label: string; seq: number; quiet?: boolean };
/** A pane beside another, found from where they are drawn: what "Swap with" offers, for those not dragging. */
type Neighbour = { side: "left" | "right" | "above" | "below"; leafId: string };

const SETTINGS_KEY = "zanaris.play.settings.v1";
/** Whether the sidebar is folded to icons, by the player's choice. */
const SIDEBAR_KEY = "zanaris.play.sidebar.v1";
/** An invite from the address, kept for this browser tab until it is used, so a reload keeps it. */
const INVITE_KEY = "zanaris.play.invite";
const INVITE_FORMAT = /^[A-Za-z0-9_-]{6,64}$/;
/** How far a press moves before it is a drag rather than a click: the kit’s figure. */
const DRAG_START = 4;

let noteId = 0;

/** The places whose panes hold forms: typing in one leaves something to save. */
const EDITING_KINDS: ReadonlySet<string> = new Set(["owner", "account", "messages"]);
/** Your own places, named by their pane whatever page they are on. */
const PERSONAL_KINDS: ReadonlySet<string> = new Set(["owner", "account", "messages", "news"]);
/** Keys that name a list, not a thing: their page is called by its pane's name. */
const LIST_KEYS: ReadonlySet<string> = new Set(["items", "about", "post", "mine"]);

/** Which part of Edit your log a page is, for the pane's title. */
const OWNER_PAGE_NAMES: Record<string, string> = {
  look: "Character",
  words: "Character",
  sheet: "Character",
  outfit: "Character",
  clan: "Clan",
  records: "Records",
  settings: "Log settings",
};

/** A phone, either way up: the app shows one pane at a time. */
const isPhoneNow = () => typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches;
function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
/** The game is shrunk to its pane, never cropped: a finger can't scroll it. */
const isShrinkNow = () => typeof window !== "undefined" && window.matchMedia(SHRINK_QUERY).matches;
function subscribeShrink(onChange: () => void) {
  const query = window.matchMedia(SHRINK_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
/**
 * What pops over instead of opening a page: Settings is a window of its own,
 * the worlds and the timers pop up from the game pane's bar. Each can be put
 * in a pane from there.
 */
/** Pages with a form typed in and not saved, as `pane|page`: whether one is. */
const isDirtyIn = (dirty: ReadonlySet<string>, leafId: string, page: Content | undefined) => page !== undefined && dirty.has(`${leafId}|${page}`);
/** Forgets one page's unsaved changes, or all of a pane's. */
function clearDirtyIn(dirty: Set<string>, leafId: string, page?: Content) {
  if (page !== undefined) dirty.delete(`${leafId}|${page}`);
  else for (const k of [...dirty]) if (k.startsWith(`${leafId}|`)) dirty.delete(k);
}
/** The pages of a pane with unsaved changes, among `pages`. */
const dirtyPagesIn = (dirty: ReadonlySet<string>, leafId: string, pages: readonly Content[]) =>
  pages.filter((p) => dirty.has(`${leafId}|${p}`));

/** A trail written under `to`, and gone from `from` when a page's kind changed in place. */
function rekey<T>(ts: Readonly<Record<string, T>>, from: string, to: string, value: T): Record<string, T> {
  const next = { ...ts, [to]: value };
  if (from !== to) delete next[from];
  return next;
}
const POP_TOOLS: ReadonlySet<ToolId> = new Set<ToolId>(["settings", "timers", "worlds"]);
/** The popovers' width. */
const POP_W = 360;
/** The Settings window's width. */
const SETTINGS_W = 400;

/** Where a popover opens: under its button in the game pane's bar, or high in the middle if that isn't shown. */
function popAt(kind: "timers" | "worlds"): { x: number; y: number } {
  const anchor = document.querySelector<HTMLElement>(`[data-pop="${kind}"]`);
  const r = anchor?.getBoundingClientRect();
  if (r && r.width > 0) return { x: r.right - POP_W, y: r.bottom };
  return { x: Math.round(window.innerWidth / 2 - POP_W / 2), y: 56 };
}

/** Where the Settings window opens: top right, clear of the bar. */
function settingsHome(): { x: number; y: number } {
  const w = Math.min(SETTINGS_W, window.innerWidth - 16);
  return { x: Math.max(8, window.innerWidth - w - 16), y: 48 };
}


/**
 * What opens as a page when opened plainly: a place, native or framed. The
 * Welcome pane and chat are things you keep beside the game, and open as
 * panes; Settings, the worlds and the timers pop over (`POP_TOOLS`).
 */
function pageable(tool: ToolId): boolean {
  return tool !== "you" && tool !== "settings" && tool !== "chat" && tool !== "worlds" && tool !== "timers" && (addressOfTool(tool) !== null || pathFor(tool) !== null);
}

/** Below this width the sidebar folds to icons, so the panes keep their room. */
const NARROW_QUERY = "(max-width: 1099.98px)";
const isNarrowNow = () => typeof window !== "undefined" && window.matchMedia(NARROW_QUERY).matches;
function subscribeNarrow(onChange: () => void) {
  const query = window.matchMedia(NARROW_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * A click in the sidebar, as `openFromList`, except that signed out the
 * Welcome is only standing in: the place you open takes its room.
 */
function openListed(state: State, tool: ToolId, size: Size, signedIn: boolean): Opened {
  return openOverStandIn(state, signedIn ? null : "you", tool, (st) => openFromList(st, tool, size));
}

/** The client page's settings, as it reports them once it is embedded (`view/client.ejs` in Engine-TS). */
type GameCtl = { size: string; filter: string; keyboard: string | null };
const GAME_SIZES = [
  ["1", "1×", "765×503, as drawn"],
  ["2", "2×", "Twice the size"],
  ["3", "3×", "Three times the size"],
  ["auto", "Fit", "Shrink or grow the game to fill its pane"],
] as const;
const GAME_FILTERS = [
  ["auto", "Smooth", "Blends the pixels when the game is scaled"],
  ["pixelated", "Pixel", "Keeps every pixel sharp when the game is scaled"],
] as const;
const GAME_KEYBOARDS = [
  ["hybrid", "Hybrid", "The game's keyboard, and the phone's for typing"],
  ["canvas", "Game", "The game's own keyboard only"],
  ["native", "Phone", "The phone's keyboard only"],
] as const;

export default function PlayApp(props: Props) {
  const [stored, setStored] = useState<Stored>(() => ({ state: initialState(), saved: [] }));
  const [ready, setReady] = useState(false);
  const [nested, setNested] = useState(false);
  const [account, setAccount] = useState(props.account);
  const [invite, setInvite] = useState(props.invite);
  const mod = useModKey();
  const [settings, setSettingsState] = useState<Settings>(() => ({ world: props.worlds[0]?.id ?? 1, nick: "", sound: true }));
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  /** A sheet over the window, for reading: how it works, or the rules. */
  const [sheet, setSheet] = useState<"help" | "rules" | "keys" | null>(null);
  /** The Settings window, where it is; null while it is shut. */
  const [settingsWin, setSettingsWin] = useState<{ x: number; y: number } | null>(null);
  /** Go to anything (Ctrl+K) is open. */
  const [finding, setFinding] = useState(false);
  /** The pane shown alone over the tab, until restored. Not kept: a reload shows the layout. */
  /**
   * The pane filling its tab, with the tab and the panes it had then. Any
   * pane opened or closed there, or the tab changed, ends it by itself: no
   * place opens unseen behind a filled pane.
   */
  const [maxLeaf, setMaxLeaf] = useState<{ tab: string; leaf: string; shape: string } | null>(null);
  const [sideFolded, setSideFolded] = useState(false);
  /** Tabs closed this visit, newest last, for Reopen closed tab. */
  // Each with the id it had: one that is open again (an undo, "Keep the tab") isn't reopened twice.
  const [closedTabs, setClosedTabs] = useState<readonly { id: string; layout: SavedLayout }[]>([]);
  // The first visit's disclaimer and welcome; `again` when /disclaimer asked for it.
  const [arrival, setArrival] = useState<{ step: ArrivalStep; again: boolean } | null>(null);
  const arriving = arrival !== null && !arrival.again;
  /** The drop a drag would make, while one runs. */
  const [ghost, setGhost] = useState<Ghost | null>(null);
  /** The tool under the pointer in the bar or a menu, and the spot it would open in. */
  const [hoverTool, setHoverTool] = useState<ToolId | null>(null);
  const [hoverGhost, setHoverGhost] = useState<Ghost | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  /** Each native pane's own back and forward, by pane. */
  const [viewTrails, setViewTrails] = useState<Record<string, ViewTrail>>({});
  /** What each place shows, in a few words, as its view said (`ViewCtx.setTitle`): the names on page tabs. */
  const [titles, setTitles] = useState<Readonly<Record<string, string>>>({});
  /** What a drag is doing, for the shield over the page and its pointer. */
  const [dragging, setDragging] = useState<null | { kind: "move"; label: string; icon: string | null } | { kind: "x" | "y" }>(null);
  const [size, setSize] = useState<Size>({ width: 1200, height: 700 });
  // Each page pane's steps, by its pane id, so a pane that moves keeps its back and forward.
  const [trails] = useState(() => new Map<string, Trail>());

  const state = stored.state;
  const tab = activeTab(state);
  const gameTab = gameTabOf(state);
  const game = gameLeaf(state);

  // A phone draws the tab one pane at a time. Which pane is the panes last
  // asked for, newest first: not part of the tree, which a phone never changes.
  const phone = useSyncExternalStore(subscribePhone, isPhoneNow, () => false);
  const [phoneAsked, setPhoneAsked] = useState<readonly string[]>([]);
  const askPhone = useCallback((leafId: string) => {
    setPhoneAsked((was) => [leafId, ...was.filter((id) => id !== leafId)].slice(0, 40));
  }, []);
  const phoneLeaf = phone ? phoneShown(tab, phoneAsked) : null;
  const shrink = useSyncExternalStore(subscribeShrink, isShrinkNow, () => false);
  /** On a phone, the game asked to cover the whole app. Only styles change, so it keeps running. */
  const [gameFull, setGameFull] = useState(false);
  const narrow = useSyncExternalStore(subscribeNarrow, isNarrowNow, () => false);
  const stripRef = useRef<HTMLElement>(null);
  const phoneLeafId = phoneLeaf?.id ?? null;
  useEffect(() => {
    // The shown pane's place in the strip is kept in view.
    stripRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [phoneLeafId]);

  const setState = useCallback((next: State | ((prev: State) => State)) => {
    // Every change keeps the tabs' names in step with what they hold.
    setStored((prev) => ({ ...prev, state: withTitles(typeof next === "function" ? next(prev.state) : next) }));
  }, []);

  // The latest state, for pointer handlers that outlive the render they began in.
  const stateRef = useRef(state);
  /** Set on a first visit, until the window's size is known and the game has been given its room. */
  const fitPending = useRef(false);
  /** The tabs as the browser holds them (or as a first visit drew them): nothing to write until they differ. */
  const unchanged = useRef<string | null>(null);
  useEffect(() => {
    stateRef.current = state;
  });

  /**
   * A short note over the bottom of the window, for what can’t be shown in
   * place: an undo, a refusal, something that happened in another browser
   * tab. It goes by itself; opening and moving things says nothing, because
   * the pane itself flashes where it went.
   */
  const say = useCallback((text: React.ReactNode, tone: Note["tone"] = "ok", undo?: () => void) => {
    setNote({ id: ++noteId, text, tone, undo });
  }, []);
  const ask = useCallback((d: Dialog) => {
    setMenu(null);
    setDialog(d);
  }, []);

  /**
   * When each pane was last used (a press in it, or the app pointing at it),
   * higher being later: a link goes to the pane of its kind used last.
   */
  const used = useRef<Record<string, number>>({});
  const useSeq = useRef(0);
  /**
   * Panes holding a form someone has typed in and not saved, with what each
   * showed then: a link asks before replacing one. An entry whose pane has
   * since shown something else counts for nothing.
   */
  /** Pages with a form typed in and not saved: `pane|page`, so each page of a pane keeps its own. */
  const dirty = useRef(new Set<string>());
  const flashOn = useCallback((leafId: string | null | undefined, label: string, quiet?: boolean) => {
    if (!leafId) return;
    used.current[leafId] = ++useSeq.current;
    setFlash((f) => ({ leafId, label, seq: (f?.seq ?? 0) + 1, quiet }));
    // A pane pointed at is seen: another pane filling the tab steps aside.
    setMaxLeaf((m) => (m && m.leaf !== leafId ? null : m));
    // Every pane the app opens or points at is flashed: on a phone it is shown.
    setPhoneAsked((was) => [leafId, ...was.filter((id) => id !== leafId)].slice(0, 40));
  }, []);

  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote((n) => (n?.id === note.id ? null : n)), note.undo ? 8000 : 5000);
    return () => window.clearTimeout(timer);
  }, [note]);

  // ---- load what this browser kept; refuse to run inside a frame of ourselves

  // What the browser kept is only readable after hydration, so the first
  // render is always the default and this effect replaces it.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (window.top !== window.self) {
      setNested(true);
      return;
    }
    if (props.invite) sessionStorage.setItem(INVITE_KEY, props.invite);
    else {
      const kept = sessionStorage.getItem(INVITE_KEY);
      if (kept && INVITE_FORMAT.test(kept)) setInvite(kept);
    }
    const first = arrivalStep(localStorage.getItem(ARRIVAL_KEY));
    if (first) setArrival({ step: first, again: false });
    const raw = localStorage.getItem(STORAGE_KEY);
    fitPending.current = raw === null;
    const restored = restore(raw);
    const loaded = { ...restored, state: withTitles(restored.state) };
    unchanged.current = store(loaded);
    setStored(loaded);
    const where = gameTabOf(restored.state);
    if (where && where.id !== restored.state.active) {
      setNote({ id: ++noteId, tone: "ok", text: <>The game is starting at its login screen in the <b>{where.name}</b> tab (the green dot).</> });
    }
    try {
      const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<Settings> | null;
      if (raw && typeof raw === "object") {
        setSettingsState((cur) => ({
          world: typeof raw.world === "number" && (props.worlds.some((w) => w.id === raw.world) || (raw.world === HOME_WORLD_ID && kitBridge() !== null)) ? raw.world : cur.world,
          nick: typeof raw.nick === "string" ? raw.nick.slice(0, 30) : cur.nick,
          sound: typeof raw.sound === "boolean" ? raw.sound : cur.sound,
        }));
      }
    } catch {
      /* first visit, or something unreadable: keep the defaults */
    }
    setSideFolded(localStorage.getItem(SIDEBAR_KEY) === "folded");
    setReady(true);
  }, [props.worlds, props.invite]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // The tabs are written only once they differ from what was loaded: opening
  // the page, reading it back and fitting a first visit's game are not changes.
  useEffect(() => {
    if (!ready) return;
    const now = store(stored);
    if (now === unchanged.current) return;
    unchanged.current = now;
    localStorage.setItem(STORAGE_KEY, now);
  }, [ready, stored]);

  useWriteWhenChanged(ready, SETTINGS_KEY, JSON.stringify(settings));
  useWriteWhenChanged(ready, SIDEBAR_KEY, sideFolded ? "folded" : "open");

  const setSettings = useCallback((next: Partial<Settings>) => setSettingsState((cur) => ({ ...cur, ...next })), []);

  // Leaving the page ends the game; the browser asks first while it runs.
  const gameRunning = game !== null;
  useEffect(() => {
    if (!ready || !gameRunning) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [ready, gameRunning]);

  // ---- the size the panes are laid out in, which decides what fits

  const appRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      // On a phone, where things open is decided as on the last wide window
      // (or the default), so the tree a phone grows is the one a desktop would.
      if (isPhoneNow()) return;
      setSize((cur) => (cur.width === r.width && cur.height === r.height ? cur : { width: r.width, height: r.height }));
      // A first visit's layout gives the game the room its client draws in, if the window allows.
      if (fitPending.current && r.width > 0 && r.height > 0) {
        fitPending.current = false;
        // Sizing the default to this window is not a change of the person's:
        // until they make one, the next visit is a first visit again, fitted to its own window.
        setStored((st) => {
          const fitted = { ...st, state: withTitles(fitGameExactly(st.state, { width: r.width, height: r.height })) };
          if (unchanged.current === store(st)) unchanged.current = store(fitted);
          return fitted;
        });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ready, setState]);

  /** The size right now, read in a handler: the state copy can be a frame behind. */
  const sizeNow = useCallback((): Size => {
    // A phone places panes as the last wide window would (see the observer).
    if (isPhoneNow()) return size;
    const r = rootRef.current?.getBoundingClientRect();
    return r && r.width > 0 ? { width: r.width, height: r.height } : size;
  }, [size]);

  // ---- the website account: read again whenever it may have changed elsewhere

  const accountRef = useRef(account);
  useEffect(() => {
    accountRef.current = account;
  }, [account]);

  const refreshAccount = useCallback(async () => {
    try {
      const response = await fetch("/api/play/me", { cache: "no-store" });
      if (!response.ok) return undefined;
      const body = (await response.json()) as { account: PlayAccount | null };
      const was = accountRef.current;
      setAccount(body.account);
      if (!was && body.account) {
        sessionStorage.removeItem(INVITE_KEY);
        setInvite(null);
        say(<>You’re signed in to the website as <b>{displayName(body.account.username)}</b>. To play, choose Existing User on the game screen.</>);
      } else if (was && body.account && was.username !== body.account.username) {
        say(<>The website is now signed in as <b>{displayName(body.account.username)}</b> (from another browser tab).</>);
      } else if (was && !body.account) {
        say("You were signed out of the website (in another browser tab). The game wasn’t touched.");
      } else if (was && body.account && was.onlineWorld === 0 && body.account.onlineWorld > 0) {
        say(<><b>{displayName(body.account.username)}</b> is in the game, on World {body.account.onlineWorld}.</>);
      }
      return body.account;
    } catch {
      return undefined;
    }
  }, [say]);

  const lastRefresh = useRef(0);
  const refreshSoon = useCallback(() => {
    const now = Date.now();
    if (now - lastRefresh.current < 1500) return;
    lastRefresh.current = now;
    void refreshAccount();
  }, [refreshAccount]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshSoon();
    };
    window.addEventListener("focus", refreshSoon);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", refreshSoon);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshSoon]);

  // Signed in, the window keeps up with the game: logging in there shows here
  // (the game header, the You pane) within a little while, with no reload.
  const signedIn = account !== null;
  useEffect(() => {
    if (!signedIn) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshAccount();
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [signedIn, refreshAccount]);

  // An invite link lands on the Welcome pane.
  const invitedOnce = useRef(false);
  useEffect(() => {
    if (!ready || invitedOnce.current || !invite || account) return;
    invitedOnce.current = true;
    const opened = openTool(stateRef.current, "you", sizeNow());
    setState(opened.state);
    flashOn(opened.leafId, "Your invite is here");
    // The code stays in the Welcome pane; the address bar needn't keep it.
    if (window.location.search) window.history.replaceState(window.history.state, "", "/play");
  }, [ready, invite, account, setState, flashOn, sizeNow]);

  // ---- menus close on Escape, on a click elsewhere, and on a click into the game

  // A menu opened from the keyboard takes focus; Escape gives it back.
  const menuOpener = useRef<HTMLElement | null>(null);
  const menuKey = menu
    ? `${menu.kind}:${"leafId" in menu ? menu.leafId : "tool" in menu ? menu.tool : "id" in menu ? menu.id : ""}:${"x" in menu ? menu.x : ""},${"y" in menu ? menu.y : ""}`
    : null;
  useEffect(() => {
    if (!menuKey) {
      if (menuOpener.current && document.activeElement === document.body) menuOpener.current.focus();
      menuOpener.current = null;
      return;
    }
    if (!menuOpener.current && document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      menuOpener.current = document.activeElement;
    }
    // A popover (the worlds, the timers) takes the focus itself, not its first field:
    // on a phone, a field would bring the keyboard up over what you came to see.
    const first =
      document.querySelector<HTMLElement>("[data-menu] [role=menuitem]:not(:disabled)") ??
      document.querySelector<HTMLElement>("[data-menu]:not([data-pop-dialog]) input") ??
      document.querySelector<HTMLElement>("[data-menu][data-pop-dialog]");
    first?.focus({ preventScroll: true });
  }, [menuKey]);

  // A menu is placed where it was asked for, then kept inside the window: a pane low on
  // the screen opens its menu upward rather than off the bottom.
  useLayoutEffect(() => {
    if (!menuKey) return;
    for (const el of document.querySelectorAll<HTMLElement>("[data-menu][role=menu], [data-menu][role=dialog]")) {
      const r = el.getBoundingClientRect();
      const fixed = getComputedStyle(el).position === "fixed";
      if (!fixed) continue;
      if (r.bottom > window.innerHeight - 6) el.style.top = `${Math.max(6, window.innerHeight - r.height - 6)}px`;
      if (r.right > window.innerWidth - 6) el.style.left = `${Math.max(6, window.innerWidth - r.width - 6)}px`;
    }
  }, [menuKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (menu && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        const items = [...document.querySelectorAll<HTMLElement>("[data-menu] [role=menuitem]:not(:disabled)")];
        if (items.length) {
          e.preventDefault();
          const at = items.indexOf(document.activeElement as HTMLElement);
          const next = e.key === "ArrowDown" ? (at + 1) % items.length : at <= 0 ? items.length - 1 : at - 1;
          items[next].focus();
        }
        return;
      }
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-menu]") && !target?.closest("[data-menu-trigger]")) setMenu(null);
    };
    const onBlur = () => {
      if (document.activeElement instanceof HTMLIFrameElement) setMenu(null);
    };
    // A menu hangs from where it was opened, which a resized window moves.
    const onResize = () => setMenu(null);
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("resize", onResize);
    };
  }, [menu]);

  // Escape closes the window on top, and only that (`lib/play/escape.ts`).
  useEscape(dialog !== null, () => setDialog(null));
  useEscape(sheet !== null, () => setSheet(null));
  useEscape(
    menu !== null,
    () => {
      setMenu(null);
      menuOpener.current?.focus();
      menuOpener.current = null;
    },
    { returnFocus: false },
  );

  // ---- chat and timers live here so a pane closing never drops them

  const chat = useChat(props.chatMode);
  const look = useAppearance();
  const chatHere = leafHolding(tab.root, "chat") !== null;
  const { setVisible: setChatVisible } = chat;
  useEffect(() => setChatVisible(chatHere), [chatHere, setChatVisible]);

  const timers = useTimers(
    useCallback(
      (timer: Timer) => {
        say(<>Timer <b>{timer.name}</b> finished.</>);
        if (settings.sound) beep();
      },
      [say, settings.sound],
    ),
  );
  const doneTimers = timers.timers.filter((t) => t.done).length;
  useEffect(() => {
    document.title = doneTimers ? `(${doneTimers}) Timer done · Zanaris` : "Zanaris";
  }, [doneTimers]);

  // ---- the game

  // In Zanaris Kit, your home server is a world too (`lib/play/kit.ts`).
  const { kit, home, update: kitUpdate } = useKit();
  const worlds = useMemo(() => (kit ? [...props.worlds, HOME_WORLD] : props.worlds), [kit, props.worlds]);
  const world = worlds.find((w) => w.id === settings.world) ?? worlds[0] ?? null;
  const onHome = kit !== null && world?.id === HOME_WORLD_ID;
  const homeUrl = onHome && home?.status === "ready" ? home.url : null;
  const gameSrc = useMemo(() => {
    if (onHome) return homeUrl ? clientUrl(homeUrl, true) : null;
    if (props.gameUrl) return `${props.gameUrl}${props.gameUrl.includes("?") ? "&" : "?"}world=${world?.id ?? 1}`;
    return world ? clientUrl(world.url, true) : null;
  }, [props.gameUrl, world, onHome, homeUrl]);
  // The kit runs your home server while the game is on it, and stops it when the game leaves or closes.
  const wantHome = onHome && game !== null;
  useEffect(() => {
    if (!kit) return;
    if (wantHome) void kit.homeWorld.start();
    else void kit.homeWorld.stop();
  }, [kit, wantHome]);
  const gameHosts = useMemo(() => {
    const hosts: string[] = [];
    for (const w of worlds) {
      try {
        hosts.push(new URL(w.url).host);
      } catch {
        /* a malformed entry is no host */
      }
    }
    return hosts;
  }, [worlds]);

  /*
   * The client page's own controls (size, scaling, full screen, screenshot)
   * live in the game pane's menu: on load the page is asked to hide its strip
   * and answers with its settings (`gameCtl`); until it does (a world still on
   * an older page, or the stand-in), the menu leaves them out.
   */
  const [gameFrame, setGameFrame] = useState<HTMLIFrameElement | null>(null);
  const gameOrigin = useMemo(() => {
    if (!gameSrc || typeof window === "undefined") return null;
    try {
      return new URL(gameSrc, window.location.href).origin;
    } catch {
      return null;
    }
  }, [gameSrc]);
  // Kept with the frame it came from: a new world's frame has told nothing yet.
  const [gameSaid, setGameSaid] = useState<{ src: string; ctl: GameCtl } | null>(null);
  const gameCtl = gameSaid && gameSaid.src === gameSrc ? gameSaid.ctl : null;
  const tellGame = useCallback(
    (message: Record<string, unknown>) => {
      const win = gameFrame?.contentWindow;
      if (win && gameOrigin) win.postMessage({ zanarisGame: 1, ...message }, gameOrigin);
    },
    [gameFrame, gameOrigin],
  );
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== gameOrigin || e.source !== gameFrame?.contentWindow) return;
      const m = e.data as { zanarisGame?: number; state?: GameCtl; screenshot?: string } | null;
      if (!m || m.zanarisGame !== 1) return;
      if (m.state && gameSrc) setGameSaid({ src: gameSrc, ctl: m.state });
      if (typeof m.screenshot === "string" && m.screenshot.startsWith("data:image/png")) {
        const a = document.createElement("a");
        a.href = m.screenshot;
        const t = new Date();
        const two = (n: number) => String(n).padStart(2, "0");
        // Named by the player's own clock, the time they will look for.
        a.download = `zanaris-${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}-${two(t.getHours())}${two(t.getMinutes())}${two(t.getSeconds())}.png`;
        a.click();
        say("Saved a screenshot to your downloads.");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [gameFrame, gameOrigin, gameSrc, say]);
  useEffect(() => {
    // Full screen, the frame fits the screen whatever size was chosen, as the client's own button did.
    const onChange = () => tellGame({ do: "fit", on: document.fullscreenElement !== null && document.fullscreenElement === gameFrame });
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [tellGame, gameFrame]);
  const gameFullScreen = useCallback(() => {
    const frame = gameFrame;
    // A phone's browser seldom lets a frame go full screen: there the game covers the app instead.
    if (phone || !frame?.requestFullscreen) setGameFull(true);
    else void frame.requestFullscreen().catch(() => say("Couldn’t go full screen: the browser refused.", "bad"));
  }, [gameFrame, phone, say, setGameFull]);

  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const [rect, setRect] = useState<Box | null>(null);
  /** The app's own size, which the game has when it covers it. */
  const [appSize, setAppSize] = useState<Size>({ width: 0, height: 0 });

  const measure = useCallback(() => {
    const app = appRef.current;
    if (!app || !slot) return;
    const a = app.getBoundingClientRect();
    const r = slot.getBoundingClientRect();
    setAppSize((cur) => (cur.width === a.width && cur.height === a.height ? cur : { width: a.width, height: a.height }));
    const next = { left: r.left - a.left, top: r.top - a.top, width: r.width, height: r.height };
    setRect((cur) =>
      cur && cur.left === next.left && cur.top === next.top && cur.width === next.width && cur.height === next.height ? cur : next,
    );
  }, [slot]);

  useLayoutEffect(measure);
  useEffect(() => {
    if (!slot) return;
    const observer = new ResizeObserver(measure);
    observer.observe(slot);
    if (appRef.current) observer.observe(appRef.current);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [slot, measure]);


  // ---- names, and where things would go

  const nameOf = useCallback(
    (content: Content): string => {
      if (content === "game") return "Game";
      if (content === "empty") return "Empty pane";
      if (content === "you" && !account) return "Welcome";
      const address = addressOfTool(content);
      return address !== null && viewOf(address) ? nameOfView(address) : toolName(content);
    },
    [account],
  );

  /**
   * A page's name on its tab: what its view said it shows ("Dragon Slayer"),
   * else what its address names (a player, an item's words), else its pane's
   * name ("Quests").
   */
  const pageTitle = useCallback(
    (content: Content): string => {
      if (content === "game" || content === "empty") return nameOf(content);
      const address = addressOfTool(content);
      if (address === null) return nameOf(content);
      const view = viewOf(address);
      // A view's own title names one thing ("Dragon Slayer"); a list or a
      // home place keeps its pane's name, so the tab matches the sidebar.
      const said = titles[address];
      if (said && view?.key) return said;
      if (view?.kind === "log" && view.key) return displayName(view.key);
      if (view?.key && !PERSONAL_KINDS.has(view.kind) && !LIST_KEYS.has(view.key)) {
        const words = view.key.split("/").pop()!.replace(/-\d+(\.\d+)?$/, "").replace(/[-_]+/g, " ").trim();
        if (words) return words[0].toUpperCase() + words.slice(1);
      }
      return nameOf(content);
    },
    [titles, nameOf],
  );
  const pageTitleRef = useRef(pageTitle);
  useEffect(() => {
    pageTitleRef.current = pageTitle;
  });

  /** Where a tool would open, in a few words, for menus and tooltips. */
  const placementWords = useCallback(
    (p: Placement): string => {
      switch (p.kind) {
        case "already":
          return "already open";
        case "fill":
          return "into the empty pane";
        case "below": {
          const under = findLeaf(activeTab(state).root, p.leafId);
          return under ? `below ${nameOf(under.content)}` : "below";
        }
        case "column":
          return "as a new column";
        case "split": {
          const beside = findLeaf(activeTab(state).root, p.leafId);
          return `${p.side === "right" ? "beside" : "below"} ${beside ? nameOf(beside.content) : "the page"}`;
        }
        case "full":
          return "in a new tab: no room here";
      }
    },
    [nameOf, state],
  );

  const boxOf = useCallback((r: DOMRect): Box => {
    const b = bodyRef.current?.getBoundingClientRect();
    return { left: r.left - (b?.left ?? 0), top: r.top - (b?.top ?? 0), width: r.width, height: r.height };
  }, []);

  const leafRect = useCallback((id: string): DOMRect | null => rootRef.current?.querySelector(`[data-leaf="${id}"]`)?.getBoundingClientRect() ?? null, []);

  /** The panes touching this one on each side, the one sharing most of the edge on each. */
  const neighboursOf = useCallback((id: string): Neighbour[] => {
    const me = leafRect(id);
    if (!me) return [];
    const others = [...(rootRef.current?.querySelectorAll<HTMLElement>("[data-leaf]") ?? [])].filter((el) => el.dataset.leaf !== id);
    const gap = SEAM + 4;
    const found: Neighbour[] = [];
    for (const side of ["left", "right", "above", "below"] as const) {
      let best: { leafId: string; overlap: number } | null = null;
      for (const el of others) {
        const r = el.getBoundingClientRect();
        const touching =
          side === "left" ? Math.abs(r.right - me.left) <= gap : side === "right" ? Math.abs(r.left - me.right) <= gap : side === "above" ? Math.abs(r.bottom - me.top) <= gap : Math.abs(r.top - me.bottom) <= gap;
        if (!touching) continue;
        const overlap = side === "left" || side === "right" ? Math.min(r.bottom, me.bottom) - Math.max(r.top, me.top) : Math.min(r.right, me.right) - Math.max(r.left, me.left);
        if (overlap > 20 && (!best || overlap > best.overlap)) best = { leafId: el.dataset.leaf!, overlap };
      }
      if (best) found.push({ side, leafId: best.leafId });
    }
    return found;
  }, [leafRect]);

  /** The dashed box for a tool in the bar: the spot a click would open it at, drawn before the click. */
  const ghostFor = useCallback(
    (tool: ToolId, st: State): Ghost | null => {
      const name = nameOf(tool);
      const root = rootRef.current?.getBoundingClientRect();
      if (pageable(tool)) {
        // A place opens as a page: the pane it lands in is the spot.
        const r = openPage(st, tool, sizeNow(), { used: { ...used.current }, you: account?.username ?? null });
        if (r.how === "full") return root ? { box: boxOf(root), label: `No room for another pane here: ${name} opens in a new tab`, tone: "no" } : null;
        const at = r.leafId && root ? rectsOf(activeTab(r.state).root, { x: root.left, y: root.top, width: root.width, height: root.height }).get(r.leafId) : undefined;
        if (!at) return null;
        const label = r.how === "shown" ? `${name} is open here: click to show it` : r.how === "pane" ? `${name} opens here` : `${name} opens as a page here`;
        return { box: boxOf(new DOMRect(at.x, at.y, at.width, at.height)), label, tone: r.how === "shown" ? "here" : "open" };
      }
      const p = openListed(st, tool, sizeNow(), account !== null).placement;
      switch (p.kind) {
        case "already": {
          const r = leafRect(p.leafId);
          return r ? { box: boxOf(r), label: `${name} is already open: click to show it`, tone: "here" } : null;
        }
        case "fill": {
          const r = leafRect(p.leafId);
          return r ? { box: boxOf(r), label: `${name} opens here`, tone: "open" } : null;
        }
        case "below":
        case "column":
        case "split": {
          // Worked out on the tree, then drawn: the box is where it will really be.
          if (!root) return null;
          const r = openListed(st, tool, sizeNow(), account !== null);
          const at = r.leafId ? rectsOf(activeTab(r.state).root, { x: root.left, y: root.top, width: root.width, height: root.height }).get(r.leafId) : undefined;
          return at ? { box: boxOf(new DOMRect(at.x, at.y, at.width, at.height)), label: `${name} opens here`, tone: "open" } : null;
        }
        case "full":
          return root ? { box: boxOf(root), label: `No room for another pane here: ${name} opens in a new tab`, tone: "no" } : null;
      }
    },
    [sizeNow, nameOf, leafRect, boxOf, account],
  );

  // The spot is measured from the panes as drawn, so after they are: and again
  // whenever they change under a pointer that stays put.
  /* eslint-disable react-hooks/set-state-in-effect */
  useLayoutEffect(() => {
    setHoverGhost(hoverTool ? ghostFor(hoverTool, state) : null);
  }, [hoverTool, state, size, ghostFor]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // ---- actions

  /**
   * The address bar follows the app: it shows the place last opened, so
   * copying it shares that place, and Back and Forward step through those
   * places (`popstate` below opens them again). Each step is a same-document
   * entry, so neither the page nor the game ever reloads. A pane's own back
   * and forward, and a pane moving on in place, replace the entry instead.
   */
  const showAddress = useCallback((address: string | null, mode: "push" | "replace") => {
    const url = historyUrl(address);
    if (url === window.location.pathname + window.location.search) {
      window.history.replaceState({ playAt: address }, "", url);
      return;
    }
    if (mode === "push") window.history.pushState({ playAt: address }, "", url);
    // Only our own key: Next's patched history adds its own state and, seeing
    // none passed in, moves its router's idea of the URL along too, so a later
    // router refresh doesn't put the bar back to an older place.
    else window.history.replaceState({ playAt: address }, "", url);
  }, []);

  /**
   * The pane you are reading, where Go to's Enter opens: the place pane last
   * pressed, or the last one a place was opened in (it flashed "Opened here",
   * and that is where you looked).
   */
  const lastPlace = useRef<string | null>(null);

  /** Where a pane's page keeps its back and forward: its pane and kind (`pageKey`), or the pane for the game and its helpers. */
  const you = account?.username ?? null;
  /**
   * A pane's pages as React children: keyed by kind (so a page moving on
   * stays mounted), and in a fixed order, so reordering the tabs never moves
   * a framed page in the document, which would reload it.
   */
  const pageBodies = (pages: readonly ToolId[]) => {
    const seen = new Map<string, number>();
    return pages
      .map((p) => {
        const kind = pageKind(p, you);
        const n = seen.get(kind) ?? 0;
        seen.set(kind, n + 1);
        return { p, key: n ? `${kind}#${n}` : kind };
      })
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  };
  const keyOf = useCallback((leafId: string, content: Content) => (content === "game" || content === "empty" ? leafId : pageKey(leafId, content, you)), [you]);

  /** Opens `tool` in a tab of its own: asked for, or when this tab has no room for another pane. */
  const openInNewTab = useCallback(
    (tool: ToolId, noRoom: boolean) => {
      const next = toolInNewTab(stateRef.current, tool);
      stateRef.current = next;
      setState(next);
      const opened = leafHolding(activeTab(next).root, tool)?.id;
      if (opened && isPlace(tool)) lastPlace.current = opened;
      flashOn(opened, "Opened here");
      if (noRoom) say(<>No room for another pane in that tab, so <b>{nameOf(tool)}</b> opened in a new one.</>);
    },
    [setState, flashOn, say, nameOf],
  );

  /**
   * Opens an address as a pane: a place in the sidebar, and every link
   * inside a native view. `into` moves that pane on, keeping its place on its
   * own trail; otherwise it opens in a pane of its own (`openAddress`). Works
   * from the latest state, so two calls in one event both land.
   */
  /** `openAt` itself, for an answer to its own question to call again. */
  const openAgain = useRef<(address: string, opts: OpenOpts) => void>(() => {});
  const openAt = useCallback(
    (address: string, opts: OpenOpts = {}) => {
      setMenu(null);
      const before = stateRef.current;
      const match = opts.linkFrom ? { from: opts.linkFrom, used: { ...used.current }, you: account?.username ?? null } : undefined;
      const tool = toolForAddress(address);
      const r = openOverStandIn(before, account ? null : "you", tool, (st) => openAddress(st, address, sizeNow(), { ...opts, match }));
      // A pane with a form typed in and not saved is never replaced unasked.
      const replacing = r.placement.kind === "fill" ? r.leafId : null;
      const held = replacing ? findLeaf(activeTab(before).root, replacing)?.content : undefined;
      if (replacing && held !== undefined && isDirtyIn(dirty.current, replacing, held)) {
        const heldName = held !== "game" && held !== "empty" ? nameOf(held) : "that pane";
        const toName = nameOf(toolForAddress(address));
        ask({
          title: "Discard your changes?",
          body: (
            <p>
              <b>{heldName}</b> has changes you haven’t saved. {toName === heldName ? <>Going to another of its pages</> : <>Opening <b>{toName}</b> there</>} loses them.
            </p>
          ),
          actions: [
            { label: "Keep editing", tone: "quiet", run: () => flashOn(replacing, "Unsaved", true) },
            { label: "Open in a new pane", run: () => openAgain.current(address, { near: opts.linkFrom ?? replacing, history: opts.history }) },
            {
              label: "Discard and open",
              tone: "red",
              run: () => {
                clearDirtyIn(dirty.current, replacing, held);
                openAgain.current(address, opts);
              },
            },
          ],
        });
        return;
      }
      if (r.placement.kind === "full") {
        openInNewTab(toolForAddress(address), true);
        if (opts.history !== false) showAddress(addressOfTool(toolForAddress(address)) ?? address, "push");
        return;
      }
      const leafId = r.leafId;
      let after = r.state;
      if (r.placement.kind === "fill" && leafId) {
        const l = findLeaf(activeTab(before).root, leafId);
        const was = l?.content;
        const newTool = toolForAddress(address);
        const from = was && was !== "empty" && was !== "game" ? addressOfTool(was) : null;
        const to = addressOfTool(newTool);
        const fromKey = was ? keyOf(leafId, was) : leafId;
        const toKey = keyOf(leafId, newTool);
        // One page of a kind in a pane: another of the new page's kind gives way to it.
        const you = accountRef.current?.username ?? null;
        const twin = l?.pages?.find((p) => p !== was && p !== newTool && pageKind(p, you) === pageKind(newTool, you));
        if (twin) {
          const root = activeTab(after).root;
          const held = findLeaf(root, leafId);
          if (held?.pages) after = withRoot(after, setPages(root, leafId, newTool, held.pages.filter((p) => p !== twin)));
        }
        if (from && to && from !== to) setViewTrails((t) => rekey(t, fromKey, toKey, pushTrail(t[fromKey], from, to)));
        clearDirtyIn(dirty.current, leafId, was);
      }
      stateRef.current = after;
      setState(after);
      // A link that moved its own pane on needs no flash: the pane changing is
      // the sign, where you are looking. One that changed another pane of its
      // kind glows softly there.
      const ownPane = opts.linkFrom !== undefined && leafId === opts.linkFrom && r.placement.kind === "fill";
      if (ownPane) used.current[leafId] = ++useSeq.current;
      else if (r.placement.kind === "fill" && r.placement.matched) flashOn(leafId, "", true);
      else flashOn(leafId, r.placement.kind === "already" ? "Already open" : "Opened here");
      if (leafId) lastPlace.current = leafId;
      if (opts.history !== false) showAddress(addressOfTool(toolForAddress(address)) ?? address, "push");
    },
    [setState, flashOn, sizeNow, showAddress, openInNewTab, ask, nameOf, account, keyOf],
  );
  useEffect(() => {
    openAgain.current = openAt;
  });

  /** `openPageAt` itself, for an answer to its own question to call again. */
  const openPageAgain = useRef<(tool: ToolId, opts?: { from?: string; behind?: boolean; history?: boolean }) => void>(() => {});
  /**
   * Opens a place as a page (`lib/play/pages.ts`): shown where it is already,
   * a page of its kind moved on to it (which keeps where it was on its own
   * trail), else a new page in the reading pane: `from`, the pane a link was
   * clicked in, else the place pane used last. `behind` leaves the page shown
   * in front. A page with typing not saved is never moved on unasked.
   */
  const openPageAt = useCallback(
    (tool: ToolId, opts: { from?: string; behind?: boolean; history?: boolean } = {}) => {
      setMenu(null);
      setHoverTool(null);
      const before = stateRef.current;
      const you = accountRef.current?.username ?? null;
      const r = openPage(before, tool, sizeNow(), {
        from: opts.from,
        used: { ...used.current },
        you,
        behind: opts.behind,
        keep: (leafId, page) => isDirtyIn(dirty.current, leafId, page),
      });
      const address = addressOfTool(tool);
      if (r.how === "full") {
        openInNewTab(tool, true);
        if (address !== null && opts.history !== false) showAddress(address, "push");
        return;
      }
      const leafId = r.leafId;
      if (r.how === "moved" && leafId) {
        const l = findLeaf(activeTab(before).root, leafId);
        const kind = pageKind(tool, you);
        const was = l ? (l.pages ?? [l.content]).find((p): p is ToolId => p !== "game" && p !== "empty" && pageKind(p, you) === kind) : undefined;
        if (was && isDirtyIn(dirty.current, leafId, was)) {
          ask({
            title: "Discard your changes?",
            body: (
              <p>
                <b>{nameOf(was)}</b> has changes you haven’t saved. Opening <b>{nameOf(tool)}</b> there loses them.
              </p>
            ),
            actions: [
              { label: "Keep editing", tone: "quiet", run: () => flashOn(leafId, "Unsaved", true) },
              { label: "Open in a new pane", run: () => (address !== null ? openAgain.current(address, { near: leafId }) : undefined) },
              {
                label: "Discard and open",
                tone: "red",
                run: () => {
                  clearDirtyIn(dirty.current, leafId, was);
                  openPageAgain.current(tool, opts);
                },
              },
            ],
          });
          return;
        }
        const from = was ? addressOfTool(was) : null;
        if (from && address && from !== address) {
          const k = keyOf(leafId, tool);
          setViewTrails((t) => ({ ...t, [k]: pushTrail(t[k], from, address) }));
        }
      }
      stateRef.current = r.state;
      setState(r.state);
      if (leafId) {
        lastPlace.current = leafId;
        if (!opts.behind) used.current[leafId] = ++useSeq.current;
      }
      // A page opened beside the one clicked needs no flash: its tab lights, where
      // you are looking. Anywhere else, the pane says so.
      const here = opts.from !== undefined && leafId === opts.from;
      if (!here) flashOn(leafId, r.how === "shown" ? "Already open" : opts.behind ? "Opened behind" : "Opened here", r.how === "moved");
      if (address !== null && opts.history !== false && !opts.behind) showAddress(address, "push");
    },
    [setState, sizeNow, openInNewTab, showAddress, ask, nameOf, flashOn, keyOf],
  );
  useEffect(() => {
    openPageAgain.current = openPageAt;
  });

  /**
   * A link clicked in the pane `leafId`: it opens as a page beside the page
   * it was clicked in, a page of its kind moves on to it, or a page open
   * already is shown (`openPageAt`). The layout never changes unasked.
   */
  const followLink = useCallback(
    (leafId: string, _from: string | null, to: string) => {
      openPageAt(toolForAddress(to), { from: leafId });
    },
    [openPageAt],
  );

  /** A framed page's link to a place the app draws: followed as any link in that pane is. */
  const openViewFromPage = useCallback(
    (path: string, leafId: string): boolean => {
      const target = linkTarget(path, "/", window.location.origin);
      if (target.kind !== "pane") return false;
      followLink(leafId, null, target.address);
      return true;
    },
    [followLink],
  );

  /** A native pane shows `address` instead, keeping its place on its own trail. */
  const replaceHere = useCallback(
    (leafId: string, address: string) => {
      const before = stateRef.current;
      const next = replaceContent(before, leafId, toolForAddress(address));
      if (next === before) return;
      const was = findLeaf(activeTab(before).root, leafId)?.content;
      const from = was && was !== "empty" && was !== "game" ? addressOfTool(was) : null;
      const fromKey = was ? keyOf(leafId, was) : leafId;
      const k = keyOf(leafId, toolForAddress(address));
      setViewTrails((ts) => {
        const t = ts[fromKey];
        if (!t || t.stack[t.at] !== from) return ts;
        // In the form the pane's content gives back, so `trailAt` still knows it.
        const shown = addressOfTool(toolForAddress(address)) ?? address;
        return rekey<ViewTrail>(ts, fromKey, k, { stack: t.stack.map((a, i) => (i === t.at ? shown : a)), at: t.at });
      });
      stateRef.current = next;
      setState(next);
      showAddress(addressOfTool(toolForAddress(address)) ?? address, "replace");
    },
    [setState, showAddress, keyOf],
  );

  /** A native pane's back (-1) or forward (+1). */
  const stepTrail = useCallback(
    (leafId: string, delta: number) => {
      const shown = findLeaf(activeTab(stateRef.current).root, leafId)?.content;
      const k = shown ? keyOf(leafId, shown) : leafId;
      const t = trailAt(viewTrails[k], shown && shown !== "game" && shown !== "empty" ? addressOfTool(shown) : null);
      const at = t ? t.at + delta : -1;
      if (!t || at < 0 || at >= t.stack.length) return;
      const tool = toolForAddress(t.stack[at]);
      const before = stateRef.current;
      const next = replaceContent(before, leafId, tool);
      if (next === before) {
        flashOn(leafHolding(activeTab(before).root, tool)?.id, "Already open");
        return;
      }
      stateRef.current = next;
      setState(next);
      const k2 = keyOf(leafId, tool);
      setViewTrails((ts) => rekey(ts, k, k2, { ...t, at }));
      showAddress(t.stack[at], "replace");
    },
    [viewTrails, setState, flashOn, showAddress, keyOf],
  );

  /**
   * Opens a tool: as the sidebar does (`openFromList`), in a new pane
   * (`how: "pane"`, `side`, `near`), in this pane (`into`), or in a new tab.
   */
  const open = useCallback(
    (tool: ToolId, opts: OpenOpts = {}) => {
      setMenu(null);
      // A click ends the preview of where it would open: the pane is there
      // now, and its flash says so. Pointing at the tool again shows it anew.
      setHoverTool(null);
      // The rules are for reading: they open over the window, never in a pane.
      if (tool === "page:/rules") {
        setSheet("rules");
        return;
      }
      // Settings, the worlds and the timers pop over rather than taking a pane,
      // unless one is kept here already or a pane is asked for.
      if (POP_TOOLS.has(tool) && !opts.how && !opts.into && !opts.near && !opts.side) {
        const kept = leafHolding(activeTab(stateRef.current).root, tool);
        if (kept) flashOn(kept.id, "Already open");
        else if (tool === "settings") {
          setSettingsWin((w) => w ?? settingsHome());
        }
        else {
          const kind = tool === "timers" ? "timers" : "worlds";
          setMenu({ kind, ...popAt(kind) });
        }
        return;
      }
      const address = addressOfTool(tool);
      if (opts.how === "tab") {
        openInNewTab(tool, false);
        if (address !== null && opts.history !== false) showAddress(address, "push");
        return;
      }
      if (address !== null && viewOf(address) !== null) {
        openAt(address, opts);
        return;
      }
      const st = stateRef.current;
      let r: Opened;
      if (opts.into) {
        const into = opts.into;
        const next = replaceContent(st, into, tool);
        if (next !== st) {
          const was = findLeaf(activeTab(st).root, into)?.content;
          const from = was && was !== "empty" && was !== "game" ? addressOfTool(was) : null;
          if (from && address && from !== address) {
            const k = keyOf(into, tool);
            setViewTrails((t) => ({ ...t, [k]: pushTrail(t[k], from, address) }));
          }
        }
        r = next === st ? openListed(st, tool, sizeNow(), accountRef.current !== null) : { state: next, placement: { kind: "fill", leafId: into }, leafId: into };
      } else if (opts.how === "pane" || opts.side || opts.near) r = openBeside(st, tool, sizeNow(), { side: opts.side, near: opts.near });
      else r = openListed(st, tool, sizeNow(), accountRef.current !== null);
      if (r.placement.kind === "full") {
        openInNewTab(tool, true);
        return;
      }
      stateRef.current = r.state;
      setState(r.state);
      if (tool === "settings") setSettingsWin(null);
      flashOn(r.leafId, r.placement.kind === "already" ? "Already open" : "Opened here");
      if (address !== null && opts.history !== false) showAddress(address, "push");
    },
    [setState, flashOn, sizeNow, openAt, showAddress, openInNewTab, keyOf],
  );

  /**
   * Opens any address on the site: the place a link or the address bar
   * names. A native place in its pane, any other page framed; the few pages
   * that are part of the window (logging in, the invite box, the rules) open
   * as that part.
   */
  const openPlace = useCallback(
    (address: string, opts: OpenOpts = {}) => {
      const path = address.split(/[?#]/)[0];
      switch (path) {
        case "/":
        case "/play":
          return;
        case "/account/login":
          if (accountRef.current) open("page:/account" as ToolId, opts);
          else setMenu({ kind: "login" });
          return;
        case "/register":
        case "/join":
          open("you", opts);
          return;
        case "/rules":
          setSheet("rules");
          return;
        case "/disclaimer":
          setArrival((cur) => cur ?? { step: "disclaimer", again: true });
          return;
      }
      const normal = normaliseAddress(address);
      const tool = normal === null ? null : pageTool(normal);
      if (tool === null) {
        say("That address doesn’t lead anywhere in Zanaris.", "bad");
        return;
      }
      // A plain open is a page: it never changes the layout. Asking for a
      // pane (Shift, a menu) or a tab, or naming a pane, still does.
      if (normal !== null && !opts.how && !opts.into && !opts.near && !opts.side && !opts.linkFrom && pageable(tool)) {
        openPageAt(tool, { history: opts.history });
        return;
      }
      open(tool, opts);
    },
    [open, openPageAt, say],
  );

  // Next's router refreshing this document asks for /play, never for the
  // site page the address bar names (lib/play/refresh-guard.ts).
  useEffect(() => installRefreshGuard(), []);

  // A log saved anywhere in the app (Edit your log, a reply) is read again
  // wherever a log is open, so what you see is what visitors see.
  const [logStamp, setLogStamp] = useState(0);
  useEffect(
    () =>
      watchLogWrites(
        () => setLogStamp((n) => n + 1),
        // Any save that answered well: the pane used last (where Save was
        // pressed) has nothing unsaved any more.
        () => {
          const last = Object.entries(used.current).sort((a, b) => b[1] - a[1])[0];
          if (last) clearDirtyIn(dirty.current, last[0], findLeaf(activeTab(stateRef.current).root, last[0])?.content);
        },
      ),
    [],
  );

  // Which pane was used last, and which hold a form typed in and not saved.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const leafOfEl = (el: EventTarget | null) => (el instanceof Element ? (el.closest("[data-leaf]")?.getAttribute("data-leaf") ?? null) : null);
    const touch = (id: string | null) => {
      if (id) used.current[id] = ++useSeq.current;
    };
    const onPress = (e: PointerEvent) => touch(leafOfEl(e.target));
    // A press inside a framed page never reaches this document; the window
    // losing focus to that frame says which pane it was.
    const onBlur = () => window.setTimeout(() => touch(leafOfEl(document.activeElement)), 0);
    const onInput = (e: Event) => {
      const t = e.target;
      if (!(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement)) return;
      if (t instanceof HTMLInputElement && (t.type === "search" || t.type === "hidden")) return;
      const id = leafOfEl(t);
      const content = id ? findLeaf(activeTab(stateRef.current).root, id)?.content : undefined;
      const at = content && content !== "game" && content !== "empty" ? addressOfTool(content) : null;
      const kind = at === null ? null : viewOf(at)?.kind;
      if (id && content && kind && EDITING_KINDS.has(kind)) dirty.current.add(`${id}|${content}`);
    };
    const onSubmit = (e: Event) => {
      const id = leafOfEl(e.target);
      if (id) clearDirtyIn(dirty.current, id, findLeaf(activeTab(stateRef.current).root, id)?.content);
    };
    root.addEventListener("pointerdown", onPress, true);
    root.addEventListener("input", onInput, true);
    root.addEventListener("change", onInput, true);
    root.addEventListener("submit", onSubmit, true);
    window.addEventListener("blur", onBlur);
    return () => {
      root.removeEventListener("pointerdown", onPress, true);
      root.removeEventListener("input", onInput, true);
      root.removeEventListener("change", onInput, true);
      root.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [ready]);

  // The address the browser opened opens here, once the window is laid out:
  // a one-off step from the page's own address, like the invite below.
  const startedOnce = useRef(false);
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!ready || startedOnce.current || size.width === 0) return;
    startedOnce.current = true;
    const start = props.start;
    window.history.replaceState({ playAt: start }, "", window.location.href);
    if (start) openPlace(start, { history: false });
  }, [ready, size.width, props.start, openPlace]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Back and Forward open the place they step to; no new entry.
  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      const at = (event.state as { playAt?: unknown } | null)?.playAt;
      if (typeof at !== "string") return;
      // A link that moved a pane on left this entry: that pane steps back to
      // it on its own trail, rather than the place opening in another pane.
      const normal = normaliseAddress(at);
      const want = normal === null ? null : addressOfTool(toolForAddress(normal));
      if (want !== null) {
        // Any page of any pane: one not shown is shown, then stepped.
        for (const leaf of leaves(activeTab(stateRef.current).root)) {
          for (const c of leaf.pages ?? [leaf.content]) {
            if (c === "game" || c === "empty") continue;
            const t = trailAt(viewTrails[keyOf(leaf.id, c)], addressOfTool(c));
            const i = t ? t.stack.lastIndexOf(want) : -1;
            if (t && i >= 0 && i !== t.at) {
              if (c !== leaf.content) {
                const shown = showPage(stateRef.current, leaf.id, c);
                stateRef.current = shown;
                setState(shown);
              }
              stepTrail(leaf.id, i - t.at);
              return;
            }
          }
        }
      }
      openPlace(at, { history: false });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [openPlace, viewTrails, stepTrail, keyOf, setState]);

  /** Puts back what was there before a close, if the game is where it was then. */
  const undoTo = useCallback(
    (before: State) => () => {
      setNote(null);
      if (gameTabOf(stateRef.current)?.id !== gameTabOf(before)?.id) {
        say("Can’t undo that now: the game has moved since.", "bad");
        return;
      }
      setState(before);
    },
    [setState, say],
  );

  const closeAgain = useRef<(leafId: string) => void>(() => {});
  /**
   * Runs `run` at once, or first asks when any of `pages` in the pane has
   * changes not saved: closing or moving a page loses what was typed in it.
   */
  const guardLose = useCallback(
    (leafId: string, pages: readonly Content[], run: () => void) => {
      const lost = dirtyPagesIn(dirty.current, leafId, pages);
      if (lost.length === 0) {
        run();
        return;
      }
      const names = lost.map((p) => (p === "game" || p === "empty" ? p : nameOf(p)));
      ask({
        title: "Discard your changes?",
        body: (
          <p>
            <b>{names.join(", ")}</b> {lost.length === 1 ? "has" : "have"} changes you haven’t saved. This loses them.
          </p>
        ),
        actions: [
          { label: "Keep editing", tone: "quiet", run: () => flashOn(leafId, "Unsaved", true) },
          {
            label: "Discard",
            tone: "red",
            run: () => {
              for (const p of lost) clearDirtyIn(dirty.current, leafId, p);
              run();
            },
          },
        ],
      });
    },
    [ask, nameOf, flashOn],
  );

  const closeThis = useCallback(
    (leafId: string) => {
      setMenu(null);
      const target = findLeaf(tab.root, leafId);
      if (!target || target.content === "game") return;
      const unsaved = dirtyPagesIn(dirty.current, leafId, target.pages ?? [target.content]);
      if (unsaved.length > 0) {
        guardLose(leafId, unsaved, () => closeAgain.current(leafId));
        return;
      }
      const closed = closedFrom(state, leafId);
      setState(closeLeaf(state, leafId));
      if (target.content !== "empty" && closed) {
        say(<>Closed <b>{nameOf(target.content)}</b>.</>, "ok", () => {
          // Back beside what it sat next to; whatever was done since stays done.
          const r = reopen(stateRef.current, closed, sizeNow());
          setNote(null);
          if (!r.leafId) {
            say(<>Couldn’t put <b>{nameOf(closed.content)}</b> back: the window has no room. Open it from the bar.</>, "bad");
            return;
          }
          setState(r.state);
          flashOn(r.leafId, "Back");
        });
      }
    },
    [tab.root, state, setState, say, nameOf, sizeNow, flashOn, guardLose],
  );
  useEffect(() => {
    closeAgain.current = closeThis;
  });

  /** Closes one page of a pane; its only page closes the pane, with Undo. */
  const closePageOf = useCallback(
    (leafId: string, tool: ToolId) => {
      setMenu(null);
      const go = () => {
        const next = closePage(stateRef.current, leafId, tool);
        if (next === null) {
          clearDirtyIn(dirty.current, leafId, tool);
          closeThis(leafId);
          return;
        }
        const before = stateRef.current;
        clearDirtyIn(dirty.current, leafId, tool);
        stateRef.current = next;
        setState(next);
        const shown = findLeaf(activeTab(next).root, leafId)?.content;
        const at = shown && shown !== "game" && shown !== "empty" ? addressOfTool(shown) : null;
        if (at !== null) showAddress(at, "replace");
        say(<>Closed <b>{pageTitleRef.current(tool)}</b>.</>, "ok", () => {
          setNote(null);
          // Back where it was, if that pane is still there; else opened afresh.
          const root = activeTab(stateRef.current).root;
          if (findLeaf(root, leafId) && !leafHolding(root, tool) && activeTab(before).id === activeTab(stateRef.current).id) openPageAgain.current(tool, { from: leafId, history: false });
          else openPageAgain.current(tool, { history: false });
        });
      };
      if (isDirtyIn(dirty.current, leafId, tool)) {
        ask({
          title: "Discard your changes?",
          body: <p>This page has changes you haven’t saved. Closing it loses them.</p>,
          actions: [
            { label: "Keep editing", tone: "quiet" },
            { label: "Discard and close", tone: "red", run: go },
          ],
        });
        return;
      }
      go();
    },
    [closeThis, setState, say, ask, showAddress],
  );

  /** Shows one of a pane's pages, and puts its place in the address bar. */
  const showPageOf = useCallback(
    (leafId: string, tool: ToolId) => {
      const next = showPage(stateRef.current, leafId, tool);
      used.current[leafId] = ++useSeq.current;
      lastPlace.current = leafId;
      if (next === stateRef.current) return;
      stateRef.current = next;
      setState(next);
      const address = addressOfTool(tool);
      if (address !== null) showAddress(address, "replace");
    },
    [setState, showAddress],
  );

  /** A page out of its pane and into a pane of its own beside the others, its back and forward with it. */
  const pageOut = useCallback(
    (leafId: string, tool: ToolId) => {
      setMenu(null);
      guardLose(leafId, [tool], () => {
        const r = pageToPane(stateRef.current, leafId, tool, sizeNow());
        if (!r || !r.leafId) {
          say("No room for another pane here: drag the tab to a pane’s edge, or move it to a new tab.", "bad");
          return;
        }
        const from = keyOf(leafId, tool);
        const to = keyOf(r.leafId, tool);
        setViewTrails((ts) => (ts[from] ? rekey(ts, from, to, ts[from]) : ts));
        stateRef.current = r.state;
        setState(r.state);
        flashOn(r.leafId, "Moved here");
      });
    },
    [sizeNow, say, keyOf, setState, flashOn, guardLose],
  );

  /** Closes every page of a pane but one, asking first for any with changes not saved. */
  const closeOthersOf = useCallback(
    (leafId: string, tool: ToolId) => {
      setMenu(null);
      const l = findLeaf(activeTab(stateRef.current).root, leafId);
      guardLose(leafId, (l?.pages ?? []).filter((p) => p !== tool), () => setState((st) => closeOtherPages(st, leafId, tool)));
    },
    [guardLose, setState],
  );

  /** A page out of its pane and into a tab of its own. */
  const pageToTab = useCallback(
    (leafId: string, tool: ToolId) => {
      setMenu(null);
      guardLose(leafId, [tool], () => {
        const closed = closePage(stateRef.current, leafId, tool);
        if (!closed) return;
        stateRef.current = closed;
        setState(closed);
        openInNewTab(tool, false);
      });
    },
    [setState, openInNewTab, guardLose],
  );

  const requestCloseGame = useCallback(() => {
    ask({
      title: "Close the game?",
      body: (
        <>
          <p>If you’re logged in to the game, you’ll be logged out.</p>
          <p className={s.dim}>Your other panes stay as they are, and the game’s pane stays too, with a button to start it again.</p>
        </>
      ),
      actions: [
        { label: "Keep playing", tone: "quiet" },
        {
          label: "Close the game",
          tone: "red",
          run: () => setState(closeGame),
        },
      ],
    });
  }, [ask, setState]);

  const requestCloseTab = useCallback(
    (id: string) => {
      setMenu(null);
      const target = tabById(state, id);
      if (!target) return;
      if (!canCloseTab(state, id)) {
        say("That’s your only tab. Make another with + first.", "bad");
        return;
      }
      setClosedTabs((c) => [...c, { id, layout: saveLayout(target) }].slice(-10));
      if (!closingTabStopsGame(state, id)) {
        const before = state;
        setState(closeTab(state, id));
        say(<>Closed the <b>{target.name}</b> tab.</>, "ok", undoTo(before));
        return;
      }
      const other = state.tabs.find((t) => t.id !== id)!;
      ask({
        title: `Close “${target.name}”?`,
        body: (
          <>
            <p>
              <b>Your game is running in this tab.</b> Closing the tab closes the game, and you’ll be logged out if you’re logged in.
            </p>
            <p className={s.dim}>Or move the game to “{other.name}” first: moving doesn’t restart it.</p>
          </>
        ),
        actions: [
          { label: "Keep the tab", tone: "quiet" },
          {
            label: `Move game to “${other.name}”, close tab`,
            run: () => {
              const next = closeTab(moveGameHere(switchTab(stateRef.current, other.id)), id);
              setState(next);
              flashOn(gameLeaf(next)?.id, "Moved here, still running");
            },
          },
          {
            label: "Close tab and game",
            tone: "red",
            run: () => setState((st) => closeTab(st, id)),
          },
        ],
      });
    },
    [state, setState, ask, say, flashOn, undoTo],
  );

  const switchWorld = useCallback(
    (id: number, offline = false) => {
      const to = worlds.find((w) => w.id === id);
      if (!to || id === settings.world) return;
      if (!gameRunning) {
        setSettings({ world: id });
        say(<>The game will open on <b>{to.name}</b>.</>);
        return;
      }
      ask({
        title: `Switch to ${to.name}?`,
        body: (
          <>
            <p>The game reloads to change world. If you’re logged in, you’ll be logged out first.</p>
            {offline ? (
              <p className={s.warn}>
                <b>{to.name} isn’t answering right now</b>, so you may not be able to log in there. You can switch back from Worlds.
              </p>
            ) : null}
          </>
        ),
        actions: [
          { label: `Stay on ${world?.name ?? "this world"}`, tone: "quiet" },
          { label: `Switch to ${to.name}`, tone: "red", run: () => setSettings({ world: id }) },
        ],
      });
    },
    [worlds, settings.world, gameRunning, setSettings, ask, say, world],
  );

  const resetLayout = useCallback(() => {
    ask({
      title: "Reset tabs and layout?",
      body: <p>Your tabs go back to one Play tab. {gameRunning ? "Your game keeps running and moves into it." : ""} Saved layouts stay.</p>,
      actions: [
        { label: "Cancel", tone: "quiet" },
        {
          label: "Reset",
          tone: "red",
          run: () => {
            const fresh = initialState();
            // The frame is the page's, not the pane's: a new pane for it doesn't reload it.
            setState(gameLeaf(stateRef.current) ? fitGameExactly(fresh, sizeNow()) : closeGame(fresh));
          },
        },
      ],
    });
  }, [ask, gameRunning, setState, sizeNow]);

  /** Starts the game, or moves it here if it runs in another tab: into `into` when that is an empty pane. */
  const bringGameHere = useCallback(
    (into?: string) => {
      setMenu(null);
      const running = gameLeaf(state) !== null;
      const next = running ? moveGameHere(state, into) : startGame(state, into);
      setState(next);
      flashOn(gameLeaf(next)?.id, running ? "Moved here, still running" : "Starting");
    },
    [state, setState, flashOn],
  );

  /** Shows another tab. Leaving the game's tab says it is still running there, once per move. */
  const goTo = useCallback(
    (next: State) => {
      const now = stateRef.current;
      const where = gameTabOf(next);
      setState(next);
      if (where && now.active === where.id && next.active !== where.id) {
        say(<>The game keeps running in the <b>{where.name}</b> tab (the green dot).</>);
      }
    },
    [setState, say],
  );

  const showGame = useCallback(
    (url?: URL) => {
      setMenu(null);
      const named = url
        ? worlds.find((w) => {
            try {
              return new URL(w.url).host === url.host;
            } catch {
              return false;
            }
          })
        : undefined;
      if (named && named.id !== settings.world) {
        switchWorld(named.id); // asks first when the game is running
        return;
      }
      if (!gameTab || !game) {
        say("The game is closed. Start it from the Zanaris menu, or from any empty pane.", "bad");
        return;
      }
      setState((st) => switchTab(st, gameTab.id));
      flashOn(game.id, "The game, already running");
    },
    [gameTab, game, setState, flashOn, say, worlds, settings.world, switchWorld],
  );

  const onSignedIn = useCallback(async () => {
    const me = await refreshAccount();
    setMenu(null);
    if (!me) say("Signed in, but the account could not be read. Try again shortly.", "bad");
  }, [refreshAccount, say]);

  const signOut = useCallback(async () => {
    setMenu(null);
    await fetch("/api/account/logout", { method: "POST" }).catch(() => null);
    setAccount(null);
    say("Signed out of the website. The game wasn’t touched.");
  }, [say]);

  const newTabFrom = useCallback(
    (layout: { name: string; spec: Spec }) => {
      setMenu(null);
      goTo(newTab(state, layout));
    },
    [state, goTo],
  );

  /** Closes the other tabs, or those right of `id`; never the game's, which it says. */
  const closeOtherTabs = useCallback(
    (id: string, rightOnly: boolean) => {
      setMenu(null);
      const before = stateRef.current;
      const r = closeOthers(before, id, rightOnly);
      const gone = before.tabs.filter((t) => !r.state.tabs.some((k) => k.id === t.id));
      if (gone.length === 0) {
        say(r.keptGame ? <>Nothing else to close: <b>{gameTabOf(before)?.name}</b> holds your game, so it stays.</> : "There are no other tabs to close.");
        return;
      }
      setClosedTabs((c) => [...c, ...gone.map((t) => ({ id: t.id, layout: saveLayout(t) }))].slice(-10));
      setState(r.state);
      say(
        <>
          Closed {gone.length === 1 ? <b>{gone[0].name}</b> : `${gone.length} tabs`}
          {r.keptGame ? <>, and kept <b>{gameTabOf(before)?.name}</b>: your game is in it</> : null}.
        </>,
        "ok",
        undoTo(before),
      );
    },
    [setState, say, undoTo],
  );

  const reopenClosedTab = useCallback(() => {
    setMenu(null);
    const open = new Set(stateRef.current.tabs.map((t) => t.id));
    const left = closedTabs.filter((c) => !open.has(c.id));
    const last = left.at(-1);
    if (!last) return;
    setClosedTabs(left.slice(0, -1));
    goTo(newTab(stateRef.current, last.layout));
  }, [closedTabs, goTo]);

  /** Every split of the tab even again, the game then given its room. */
  const resetSizes = useCallback(() => {
    setMenu(null);
    setState((st) => fitGameExactly(evenAll(st), sizeNow()));
  }, [setState, sizeNow]);

  /** The game's pane back to its client's size, the panes beside it taking up the difference. */
  const fitTheGame = useCallback(() => {
    setMenu(null);
    const before = stateRef.current;
    const next = fitGameExactly(before, sizeNow());
    setState(next);
    if (!gameIsFitted(next, sizeNow())) say("The window is too small to show the whole game beside these panes. Close one, or make the window bigger.", "bad");
    else flashOn(gameLeaf(next)?.id, "Fitted to the game", true);
  }, [setState, sizeNow, say, flashOn]);

  /** A sidebar entry: the game shown or brought here, a helper beside it, a place in a pane of its own. */
  const pickEntry = useCallback(
    (entry: SidebarEntry, how: PickHow) => {
      setMenu(null);
      if (entry.helper === "game") {
        // The game is shown where it runs: its tab comes to the front, and
        // nothing moves. Bringing it to this tab is in its right-click menu.
        const here = gameLeaf(stateRef.current);
        const where = gameTabOf(stateRef.current);
        if (here && where && how !== "tab") {
          if (where.id !== stateRef.current.active) setState((st) => switchTab(st, where.id));
          flashOn(here.id, "Your game");
        } else bringGameHere();
        return;
      }
      if (entry.helper) open(entry.helper, { how: how === "default" ? undefined : how });
      else if (entry.address) {
        // Lit means open: the click shows that pane, whichever mode or page it is on.
        if (how === "default") {
          for (const leaf of leaves(activeTab(stateRef.current).root)) {
            for (const p of leaf.pages ?? [leaf.content]) {
              const at = p !== "game" && p !== "empty" ? addressOfTool(p) : null;
              if (at !== null && litEntry(at, accountRef.current) === entry.id) {
                if (p !== leaf.content && p !== "game" && p !== "empty") showPageOf(leaf.id, p);
                else flashOn(leaf.id, "Already open");
                return;
              }
            }
          }
        }
        openPlace(entry.address, { how: how === "default" ? undefined : how });
      }
    },
    [open, openPlace, flashOn, bringGameHere, showPageOf],
  );

  /**
   * Your log (or clan) in the mode asked for: the pane already showing it
   * switches mode; with none, it opens as any place does.
   */
  const openMode = useCallback(
    (address: string) => {
      setMenu(null);
      for (const leaf of leaves(activeTab(stateRef.current).root)) {
        const at = leaf.content !== "game" && leaf.content !== "empty" ? addressOfTool(leaf.content) : null;
        const m = at === null ? null : modeSwitch(at, accountRef.current);
        if (!m || (m.a.address !== address && m.b.address !== address)) continue;
        if ((m.a.address === address ? "a" : "b") !== m.on) replaceHere(leaf.id, address);
        flashOn(leaf.id, "Here");
        return;
      }
      openPlace(address);
    },
    [openPlace, replaceHere, flashOn],
  );

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onDown = (e: PointerEvent) => {
      const id = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-leaf]")?.dataset.leaf;
      const leaf = id ? findLeaf(activeTab(stateRef.current).root, id) : null;
      if (leaf && isPlace(leaf.content)) lastPlace.current = leaf.id;
    };
    el.addEventListener("pointerdown", onDown, true);
    return () => el.removeEventListener("pointerdown", onDown, true);
  }, [ready]);

  const goFromFind = useCallback(
    (item: GoItem, how: GoHow) => {
      setFinding(false);
      // Enter looks, as a click does; Shift+Enter keeps it as a pane, Ctrl+Enter a tab.
      const address = item.address ?? item.entry?.address;
      if (item.entry) pickEntry(item.entry, how === "here" ? "default" : how);
      else if (address) openPlace(address, { how: how === "here" ? undefined : how });
    },
    [openPlace, pickEntry],
  );


  // The disclaimer and welcome sit over everything: no shortcut opens a box
  // under them, where it would take keys the reader can't see going.
  const arrivalUp = useRef(false);
  useEffect(() => {
    arrivalUp.current = arrival !== null;
  }, [arrival]);

  // Ctrl+K (⌘K) finds anything; ? lists the shortcuts, outside a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (arrivalUp.current) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMenu(null);
        setFinding((f) => !f);
        return;
      }
      // The window or the document can be the target too: neither is a field.
      const t = e.target instanceof Element ? e.target : null;
      if (e.ctrlKey || e.metaKey || e.altKey || t?.closest("input, textarea, select") || (t instanceof HTMLElement && t.isContentEditable)) return;
      if (e.key === "?") {
        e.preventDefault();
        setSheet((sh) => (sh === "keys" ? null : "keys"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---- dragging: seams resize, headers and bar buttons move

  // A drag that just ended swallows the click its release would otherwise make.
  const justDragged = useRef(false);
  const chipRef = useRef<HTMLDivElement>(null);

  const startSeamDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, node: Split, index: number) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const container = e.currentTarget.parentElement;
      if (!container) return;
      // Held by the seam: a quick pull over the game's frame, before the
      // shield is up, would otherwise send the moves into the frame.
      e.currentTarget.setPointerCapture(e.pointerId);
      const cells = [...container.children].filter((el) => el.hasAttribute("data-cell"));
      const across = node.axis === "x";
      const whole = container.getBoundingClientRect();
      const gross = (across ? whole.width : whole.height) - SEAM * (cells.length - 1);
      const cell = cells[index].getBoundingClientRect();
      const startEdge = across ? cell.left : cell.top;
      // Where in the seam it was grabbed, so the seam doesn't jump to the pointer.
      const grab = (across ? e.clientX : e.clientY) - (across ? cell.right : cell.bottom);
      const from = across ? e.clientX : e.clientY;
      setMenu(null);
      // The shield goes up only once the pointer moves, so a double-click still reaches the seam.
      let moved = false;
      const move = (ev: PointerEvent) => {
        if (!moved) {
          if (Math.abs((across ? ev.clientX : ev.clientY) - from) < 2) return;
          moved = true;
          setDragging({ kind: node.axis });
        }
        const at = (across ? ev.clientX : ev.clientY) - grab;
        setState((st) => resize(st, node.id, index, (at - startEdge) / gross, gross));
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
        setDragging(null);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    },
    [setState],
  );

  const seamKey = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>, node: Split, index: number) => {
      const across = node.axis === "x";
      const step = e.key === (across ? "ArrowLeft" : "ArrowUp") ? -1 : e.key === (across ? "ArrowRight" : "ArrowDown") ? 1 : 0;
      if (e.key === "Enter") {
        e.preventDefault();
        setState((st) => evenSplit(st, node.id));
        return;
      }
      if (!step) return;
      e.preventDefault();
      const container = e.currentTarget.parentElement;
      if (!container) return;
      const whole = container.getBoundingClientRect();
      const gross = (across ? whole.width : whole.height) - SEAM * (node.children.length - 1);
      setState((st) => resize(st, node.id, index, node.fractions[index] + step * 0.03, gross));
    },
    [setState],
  );

  /** What is under the pointer during a drag: a pane, the zone of it, and whether a drop there does anything. */
  const hitTest = useCallback(
    (x: number, y: number, source: DragSource, label: string, page?: PageDrag): { leafId: string; zone: Zone; ghost: Ghost | null } | null => {
      const els = rootRef.current?.querySelectorAll<HTMLElement>("[data-leaf]") ?? [];
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
        const leafId = el.dataset.leaf!;
        const zone = zoneAt({ x: r.left, y: r.top, width: r.width, height: r.height }, x, y);
        const st = stateRef.current;
        if (page) {
          // A page dragged out of its pane: onto an edge it is a pane of its own, onto a middle one of that pane's pages.
          if (page.leafId === leafId && zone === "centre") return { leafId, zone, ghost: null };
          const after = movePage(st, page.leafId, page.tool, leafId, zone, { leafId: "p0", splitId: "s0" });
          const there = findLeaf(activeTab(st).root, leafId);
          if (!after || !there) {
            const label = there?.content === "game" ? "Not on the game" : `Not in ${nameOf(there?.content ?? "empty")}: drop on an edge for a pane of its own`;
            return { leafId, zone, ghost: { box: boxOf(r), label, tone: "no" } };
          }
          const ok = gameFitsAfter(st, after.state, sizeNow());
          let box = boxOf(r);
          const root = rootRef.current?.getBoundingClientRect();
          if (zone !== "centre" && root) {
            const landed = rectsOf(activeTab(after.state).root, { x: root.left, y: root.top, width: root.width, height: root.height }).get("p0");
            if (landed) box = boxOf(new DOMRect(landed.x, landed.y, landed.width, landed.height));
          }
          const words = !ok ? "Not here: it would leave the game too small to play" : zone === "centre" ? `${label}: a page of ${nameOf(there.content)}` : `${label} goes here`;
          return { leafId, zone, ghost: { box, label: words, tone: ok ? "open" : "no" } };
        }
        const own = "leafId" in source && source.leafId === leafId;
        if (own) return { leafId, zone, ghost: null };
        const roughly = canDrop(st, source, leafId, zone);
        const ok = roughly && canDrop(st, source, leafId, zone, sizeNow());
        const b = boxOf(r);
        const target = findLeaf(activeTab(st).root, leafId);
        const there = target ? nameOf(target.content) : "";
        // The box is where the pane will really be: the drop worked out on the tree, then drawn.
        let box = b;
        const root = rootRef.current?.getBoundingClientRect();
        if (roughly && root && zone !== "centre") {
          const after = dropOn(st, source, leafId, zone);
          const landed = after.leafId ? rectsOf(activeTab(after.state).root, { x: root.left, y: root.top, width: root.width, height: root.height }).get(after.leafId) : undefined;
          if (landed) box = boxOf(new DOMRect(landed.x, landed.y, landed.width, landed.height));
        }
        const moving = "leafId" in source || leafHolding(activeTab(st).root, source.tool) !== null;
        const words = !ok && roughly
          ? "Not here: it would leave the game too small to play"
          : zone === "centre"
            ? moving
              ? `Swap with ${there}`
              : ok
                ? `${label} goes here`
                : `Drop on an edge to put ${label} beside ${there}`
            : `${label} goes here`;
        return { leafId, zone, ghost: { box, label: words, tone: ok ? "open" : "no" } };
      }
      return null;
    },
    [boxOf, nameOf, sizeNow],
  );

  const startDrag = useCallback(
    (e: React.PointerEvent, source: DragSource, label: string, icon: string | null, dropped?: () => void, page?: PageDrag) => {
      if (e.button !== 0) return;
      const x0 = e.clientX;
      const y0 = e.clientY;
      let started = false;
      let target: ReturnType<typeof hitTest> = null;
      let shown = "";
      const move = (ev: PointerEvent) => {
        if (!started) {
          if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < DRAG_START) return;
          started = true;
          setMenu(null);
          setDragging({ kind: "move", label, icon });
        }
        const chip = chipRef.current;
        if (chip) {
          // Beside the pointer, but turned back inside the window near its edges.
          const x = Math.min(ev.clientX + 14, window.innerWidth - chip.offsetWidth - 4);
          const y = ev.clientY + 12 + chip.offsetHeight > window.innerHeight - 4 ? ev.clientY - chip.offsetHeight - 8 : ev.clientY + 12;
          chip.style.transform = `translate(${x}px, ${y}px)`;
        }
        target = hitTest(ev.clientX, ev.clientY, source, label, page);
        const key = target ? `${target.leafId}:${target.zone}:${target.ghost?.tone ?? ""}` : "";
        if (key !== shown) {
          shown = key;
          setGhost(target?.ghost ?? null);
        }
      };
      const end = (commit: boolean) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        window.removeEventListener("keydown", onKey, true);
        if (!started) return;
        justDragged.current = true;
        window.setTimeout(() => {
          justDragged.current = false;
        }, 0);
        setDragging(null);
        setGhost(null);
        if (!commit || !target || !target.ghost || target.ghost.tone === "no") return;
        if (page) {
          const { leafId: to0, zone } = target;
          guardLose(page.leafId, [page.tool], () => {
            const st = stateRef.current;
            const ids = { leafId: `p${st.nextId}`, splitId: `s${st.nextId + 1}` };
            const moved = movePage(st, page.leafId, page.tool, to0, zone, ids, (p) => isDirtyIn(dirty.current, to0, p));
            if (!moved) return;
            const next = { ...moved.state, nextId: st.nextId + 2 };
            // Its own back and forward go with it.
            const from = keyOf(page.leafId, page.tool);
            const to = keyOf(moved.leafId, page.tool);
            if (from !== to) setViewTrails((ts) => (ts[from] ? rekey(ts, from, to, ts[from]) : ts));
            stateRef.current = next;
            setState(next);
            flashOn(moved.leafId, "Moved here");
          });
          return;
        }
        const result = dropOn(stateRef.current, source, target.leafId, target.zone);
        if (!result.leafId) return;
        setState(result.state);
        const opened = "tool" in source && !leafHolding(activeTab(stateRef.current).root, source.tool);
        flashOn(result.leafId, target.zone === "centre" && "leafId" in source ? "Swapped" : opened ? "Opened here" : "Moved here");
        dropped?.();
      };
      const onUp = () => end(true);
      const onCancel = () => end(false);
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key === "Escape" && started) {
          ev.stopPropagation();
          end(false);
        }
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
      window.addEventListener("keydown", onKey, true);
    },
    [hitTest, setState, flashOn, keyOf, guardLose],
  );


  // ---- the tab strip: keep the current tab in view, and offer the rest when they overflow

  const tabsRef = useRef<HTMLDivElement>(null);
  const [tabsOverflow, setTabsOverflow] = useState(false);
  useEffect(() => {
    const el = tabsRef.current;
    if (!el) return;
    const check = () => setTabsOverflow(el.scrollWidth > el.clientWidth + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [state.tabs.length, ready]);
  useEffect(() => {
    tabsRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [state.active, state.tabs.length]);
  // A page newly shown scrolls its tab into view; a strip the player scrolled stays put otherwise.
  const shownPages = useRef(new Map<string, Content>());
  useEffect(() => {
    for (const l of leaves(tab.root)) {
      if (!l.pages || shownPages.current.get(l.id) === l.content) continue;
      shownPages.current.set(l.id, l.content);
      document.querySelector(`[data-strip="${l.id}"] [aria-selected="true"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [tab.root]);

  const ctx: PlayCtx = {
    say: (text: React.ReactNode) => say(text),
    hint: (tool: ToolId) => placementWords(openListed(state, tool, size, account !== null).placement),
    account,
    invite,
    gameTabName: gameTab?.name ?? null,
    open,
    openLogin: () => setMenu({ kind: "login" }),
    openHelp: () => setSheet("help"),
    openRules: () => setSheet("rules"),
    signOut,
    worlds,
    world: world?.id ?? 1,
    homeWorld: kit ? home : undefined,
    openHomeServer: kit ? () => void kit.openHomeServer() : undefined,
    gameRunning,
    switchWorld,
    chat,
    timers,
    settings,
    setSettings,
    resetLayout,
    look,
    confirmDeleteTheme: (name, wearing, go) =>
      ask({
        title: `Delete ${name}?`,
        body: <p className={s.p}>{wearing ? "The window goes back to 2004 stone. " : ""}This can’t be undone.</p>,
        actions: [{ label: "Cancel", tone: "quiet" }, { label: "Delete", tone: "red", run: go }],
      }),
  };

  // ---- drawing

  if (nested) {
    return (
      <div className={`${s.app} ${s.nested}`} data-play-app="">
        <div className={s.col} style={{ alignItems: "center" }}>
          <h2 className={s.h3}>This window is already open</h2>
          <p className={s.p}>Zanaris is open around this pane, so it won’t open a second game inside itself.</p>
        </div>
      </div>
    );
  }

  // A drag's drop wins over the sidebar's preview.
  const shown = dragging ? ghost : hoverGhost;
  const chatUnread = chatHere ? 0 : Object.values(chat.unread).reduce((a, b) => a + b, 0);

  function previewOf(tool: ToolId) {
    // What pops over opens no pane, so there is nowhere to show.
    if (POP_TOOLS.has(tool)) return undefined;
    return (on: boolean) => setHoverTool((t) => (on ? tool : t === tool ? null : t));
  }

  /** What a native view in `leafId`, showing `address`, may ask of the window. */
  function viewCtxFor(leafId: string, address: string): ViewCtx {
    return {
      address,
      account,
      stamp: viewOf(address)?.kind === "log" ? logStamp : undefined,
      open: (to) => followLink(leafId, address, to),
      openNew: (to) => openPlace(to, { how: "tab" }),
      openPane: (to) => openAt(to, { near: leafId }),
      openBehind: (to) => openPageAt(toolForAddress(to), { from: leafId, behind: true }),
      openChat: () => open("chat"),
      setTitle: (title) =>
        setTitles((t) => {
          if (!title) {
            if (!(address in t)) return t;
            const rest = { ...t };
            delete rest[address];
            return rest;
          }
          return t[address] === title ? t : { ...t, [address]: title.slice(0, 60) };
        }),
      replace: (to) => replaceHere(leafId, to),
      openPage: (to) => {
        if (to === "/play" || to.startsWith("/play/") || to.startsWith("/play?")) {
          showGame();
          return;
        }
        openPlace(to);
      },
      linkMenu: (to, x, y) => setMenu({ kind: "link", address: to, x, y, from: leafId }),
      gameLink: (url) => {
        if (!gameHosts.includes(url.host)) return false;
        showGame(url);
        return true;
      },
      openLogin: () => setMenu({ kind: "login" }),
      say: (text) => say(text),
      go: (to) => {
        // Logging out from your Account pane: the pane reads as signed out
        // and says so; the game is the game's own sign-in.
        if (to.split("?")[0] === "/account/login") {
          setAccount(null);
          say("Signed out of the website. The game wasn’t touched.");
          return;
        }
        if (viewOf(to)) openAt(to, { into: leafId });
        else openPlace(to);
      },
    };
  }

  function renderTool(tool: ToolId, leafId: string) {
    const address = addressOfTool(tool);
    const view = address === null ? null : viewOf(address);
    if (address !== null && view !== null && NATIVE_KINDS.has(view.kind)) {
      return <NativeBody kind={view.kind} ctx={viewCtxFor(leafId, address)} />;
    }
    switch (tool) {
      case "you":
        return <div className={s.pb}><YouPane ctx={ctx} /></div>;
      case "chat":
        return <ChatPane ctx={ctx} />;
      case "worlds":
        return <div className={s.pb}><WorldsPane ctx={ctx} /></div>;
      case "timers":
        return <div className={s.pb}><TimersPane ctx={ctx} /></div>;
      case "settings":
        return <div className={s.pb}><SettingsPane ctx={ctx} /></div>;
      default: {
        const path = pathFor(tool);
        if (!path) return <div className={s.pb}>Nothing to show.</div>;
        return (
          <PagePane
            // A pane that is given another page (a second log replacing the
            // first) is a new frame, and the old page's trail is not its own.
            key={path}
            start={path}
            saved={trails.get(keyOf(leafId, tool))?.stack[0] === path ? trails.get(keyOf(leafId, tool)) : undefined}
            gameHosts={gameHosts}
            onTrail={(t) => {
              // A framed page that moved on is the place the bar shows, so
              // copying the address shares it. Its first report is not a move.
              const was = trails.get(keyOf(leafId, tool));
              trails.set(keyOf(leafId, tool), t);
              const now = t.stack[t.at];
              if (was && now !== undefined && was.stack[was.at] !== now) showAddress(now, "replace");
            }}
            onLoaded={refreshSoon}
            onGameLink={showGame}
            onView={(to) => openViewFromPage(to, leafId)}
          />
        );
      }
    }
  }

  function paneMenuButton(leafId: string, name: string) {
    return (
      <button
        type="button"
        className={s.iconBtn}
        data-menu-trigger
        aria-haspopup="menu"
        aria-expanded={menu?.kind === "pane" && menu.leafId === leafId}
        title="More: split, move, close"
        aria-label={`More for ${name}`}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setMenu((m) => (m?.kind === "pane" && m.leafId === leafId ? null : { kind: "pane", leafId, x: r.right - 250, y: r.bottom, next: neighboursOf(leafId) }));
        }}
      >
        <I.More />
      </button>
    );
  }


  const shape = leaves(tab.root).map((l) => l.id).join(" ");
  const maximised =
    maxLeaf && !phone && tab.root.kind === "split" && maxLeaf.tab === tab.id && maxLeaf.shape === shape ? findLeaf(tab.root, maxLeaf.leaf) : null;
  const toggleFill = (leafId: string) =>
    setMaxLeaf(maximised?.id === leafId ? null : { tab: tab.id, leaf: leafId, shape });

  const gameVisible =
    gameTab !== null &&
    gameTab.id === state.active &&
    slot !== null &&
    rect !== null &&
    (!phone || phoneLeaf?.content === "game") &&
    // Another pane filling the tab covers the game's.
    (maximised === null || maximised.content === "game");
  const gameCovers = gameFull && phone && gameVisible;
  const gameAt = rect ? placeGame(gameCovers ? appSize : rect, shrink) : null;
  const gameStyle: React.CSSProperties | undefined =
    gameAt && gameAt.scale < 1
      ? {
          width: gameAt.width,
          height: gameAt.height,
          transform: `translate(${gameAt.left}px, ${gameAt.top}px) scale(${gameAt.scale})`,
          transformOrigin: "0 0",
        }
      : gameAt?.crop
        ? { width: gameAt.width, height: gameAt.height }
        : undefined;

  const trailMenuAt = (leafId: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    // Not the pane's own menu, which its bar would open next.
    e.stopPropagation();
    setMenu({ kind: "trail", leafId, x: e.clientX, y: e.clientY });
  };

  /** A place's name in a menu: a log by its player, else its pane's name. */
  function placeLabel(address: string): string {
    const view = viewOf(address);
    if (view?.kind === "log" && view.key) return displayName(view.key);
    return nameOf(toolForAddress(address));
  }

  function copy(text: string, what: string) {
    setMenu(null);
    void navigator.clipboard?.writeText(text).then(
      () => say(`Copied the ${what}.`),
      () => say(`Couldn’t copy the ${what}: the browser refused.`, "bad"),
    );
  }

  function renderLeaf(leaf: Leaf) {
    const c = leaf.content;
    const name = nameOf(c);
    const lit = flash?.leafId === leaf.id ? flash : null;
    const onlyPane = tab.root.kind === "leaf";
    const headerProps = {
      "data-open": menu?.kind === "pane" && menu.leafId === leaf.id ? true : undefined,
      onPointerDown: (e: React.PointerEvent) => {
        if ((e.target as HTMLElement).closest("button, a, input")) return;
        if (c === "empty" && onlyPane) return;
        // A phone shows one pane: there is nowhere to drag it.
        if (phone) return;
        startDrag(e, { leafId: leaf.id }, name, c === "game" ? "/play/img/appicon.png" : c === "empty" ? null : iconFor(c));
      },
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        setMenu({ kind: "pane", leafId: leaf.id, x: e.clientX, y: e.clientY, next: neighboursOf(leaf.id) });
      },
      onDoubleClick: (e: React.MouseEvent) => {
        if ((e.target as HTMLElement).closest("button, a, input") || phone || onlyPane) return;
        toggleFill(leaf.id);
      },
    };
    const filling = maximised?.id === leaf.id;
    const restoreBtn = filling ? (
      <button type="button" className={s.paneTextBtn} title="Show the whole tab again (or double-click this bar)" onClick={() => setMaxLeaf(null)}>
        Restore
      </button>
    ) : null;

    if (c === "game") {
      return (
        <Pane leafId={leaf.id} label="Game" flash={lit} filling={filling} offPhone={phoneLeaf !== null && phoneLeaf.id !== leaf.id} header={
          <>
            <span className={s.grip} aria-hidden><I.Grip /></span>
            <img src="/play/img/appicon.png" alt="" />
            <span className={s.pn}>Game</span>
            <span className={s.pm}>{world ? `${world.name} · ${world.region}` : "No world"}</span>
            {account && world && account.onlineWorld === world.id ? (
              <span className={s.pm} title="Your Zanaris account is logged in to the game on this world">
                · as <b>{displayName(account.username)}</b>
              </span>
            ) : null}
            {!shrink && rect && (gameCtl === null || gameCtl.size === "1") && (rect.width < GAME_CLIENT.x - 1 || rect.height < GAME_CLIENT.y - 1.5) ? (
              <button type="button" className={s.cropped} onClick={fitTheGame} title="The game draws at 765×503, so part of it is cut off here. Click to fit this pane to the game, or choose Size › Fit in the pane’s menu to shrink the game to the pane.">
                cropped · fit
              </button>
            ) : null}
            <span className={s.psp} />
            {phone ? (
              <button type="button" className={s.paneTextBtn} title="Show only the game" onClick={() => setGameFull(true)}>
                Full screen
              </button>
            ) : null}
            {timerChips()}
            <button
              type="button"
              className={s.iconBtn}
              data-menu-trigger
              data-pop="timers"
              aria-haspopup="dialog"
              aria-expanded={menu?.kind === "timers"}
              onClick={() => togglePop("timers")}
              title="Timers: start one, see them all"
              aria-label="Timers"
            >
              <img src={iconFor("timers")} alt="" />
            </button>
            <button
              type="button"
              className={s.iconBtn}
              data-menu-trigger
              data-pop="worlds"
              aria-haspopup="dialog"
              aria-expanded={menu?.kind === "worlds"}
              onClick={() => togglePop("worlds")}
              title="Worlds: see them and switch"
              aria-label="Worlds"
            >
              <img src={iconFor("worlds")} alt="" />
            </button>
            {restoreBtn}
            {paneMenuButton(leaf.id, "the game")}
            <button type="button" className={s.iconBtn} onClick={requestCloseGame} title="Close the game (asks first)" aria-label="Close the game">
              <I.Close />
            </button>
          </>
        } headerProps={headerProps}>
          <div className={s.gameSlot} ref={setSlot} />
        </Pane>
      );
    }

    if (c === "empty") {
      const here = new Set(leaves(tab.root).map((l) => l.content));
      return (
        <Pane leafId={leaf.id} label="Empty pane" flash={lit} filling={filling} offPhone={phoneLeaf !== null && phoneLeaf.id !== leaf.id} header={
          <>
            {onlyPane ? null : <span className={s.grip} aria-hidden><I.Grip /></span>}
            <span className={s.phIcon}><I.PaneIcon /></span>
            <span className={`${s.pn} ${s.pnQuiet}`}>Empty pane</span>
            <span className={s.psp} />
            {paneMenuButton(leaf.id, "this empty pane")}
            {onlyPane ? null : (
              <button type="button" className={s.iconBtn} onClick={() => closeThis(leaf.id)} title="Close this pane" aria-label="Close this empty pane">
                <I.Close />
              </button>
            )}
          </>
        } headerProps={headerProps}>
          <div className={s.launch}>
            {here.has("game") ? null : gameTab ? (
              <div className={s.launchGame}>
                <p className={s.p}>
                  Your game is running in <b>{gameTab.name}</b>.
                </p>
                <div className={s.row}>
                  <button type="button" className={s.btn} onClick={() => bringGameHere(leaf.id)}>
                    Move the game here
                  </button>
                  <button type="button" className={s.btnQuietLink} onClick={() => { setState((st) => switchTab(st, gameTab.id)); flashOn(game?.id, "Your game"); }}>
                    Go to {gameTab.name}
                  </button>
                </div>
                <p className={`${s.p} ${s.small} ${s.faint}`}>Moving it doesn’t restart it.</p>
              </div>
            ) : (
              <div className={s.launchGame}>
                <p className={s.p}>The game is closed.</p>
                <div className={s.row}>
                  <button type="button" className={`${s.btn} ${s.btnRed}`} onClick={() => bringGameHere(leaf.id)}>
                    Start the game here
                  </button>
                </div>
                <p className={`${s.p} ${s.small} ${s.faint}`}>It opens on {world?.name ?? "the first world"}, at the login screen.</p>
              </div>
            )}
            <p className={`${s.p} ${s.small} ${s.dim}`}>{here.has("game") ? "Put something here:" : "Or put something here:"}</p>
            <div className={s.launchGrid}>
              {[...BAR_TOOLS, "you" as const].map((tool) => (
                <button key={tool} type="button" className={s.launchItem} onClick={() => { setState((st) => fillPane(st, leaf.id, tool)); flashOn(leaf.id, "Opened here"); }}>
                  <img src={iconFor(tool)} alt="" />
                  <span>{nameOf(tool)}</span>
                  {here.has(tool) ? <span className={s.launchNote}>open: moves it here</span> : null}
                </button>
              ))}
            </div>
          </div>
        </Pane>
      );
    }

    const address = addressOfTool(c);
    const view = address === null ? null : viewOf(address);
    const native = view !== null && NATIVE_KINDS.has(view.kind);
    const trail = native ? trailAt(viewTrails[keyOf(leaf.id, c)], address) : null;
    const modes = address === null ? null : modeSwitch(address, account);
    const clanModes = modes !== null && account?.clan != null && modes.a.address === `/clan/${account.clan.slug}`;
    // Your log (and your clan) is one place in two modes, named the same in both.
    const shownName = modes ? (clanModes ? (account?.clan?.name ?? "Your clan") : "Your log") : name;
    const pages = leaf.pages;
    const title = pageTitle(c);
    const modeSwitcher = modes ? (
      <span className={s.modes} role="group" aria-label={`${shownName}: what visitors see, or changing it`}>
        {(["a", "b"] as const).map((k) => (
          <button
            key={k}
            type="button"
            className={s.mode}
            aria-pressed={modes.on === k}
            onClick={() => {
              if (modes.on === k) return;
              const other = leafHolding(tab.root, toolForAddress(modes[k].address));
              if (other) flashOn(other.id, "Already open");
              else replaceHere(leaf.id, modes[k].address);
            }}
          >
            {modes[k].label}
          </button>
        ))}
      </span>
    ) : null;
    const trailBtns = trail ? (
      <>
        <button type="button" className={s.iconBtn} disabled={trail.at === 0} title="Back, in this page only · right-click for every step" aria-label={`Back in ${title}`} onClick={() => stepTrail(leaf.id, -1)} onContextMenu={trailMenuAt(leaf.id)}>
          <I.NavArrow />
        </button>
        <button type="button" className={s.iconBtn} disabled={trail.at === trail.stack.length - 1} title="Forward, in this page only · right-click for every step" aria-label={`Forward in ${title}`} onClick={() => stepTrail(leaf.id, 1)} onContextMenu={trailMenuAt(leaf.id)}>
          <I.NavArrow forward />
        </button>
      </>
    ) : null;
    return (
      <Pane leafId={leaf.id} label={pages ? `${shownName}: ${title}` : shownName} flash={lit} filling={filling} offPhone={phoneLeaf !== null && phoneLeaf.id !== leaf.id} page={pathFor(c) !== null && !native} address={native ? address : null} header={
        pages ? (
          <>
            <span className={s.grip} aria-hidden><I.Grip /></span>
            <div className={s.pageTabs} role="tablist" aria-label="Pages in this pane" data-strip={leaf.id} onWheel={(e) => {
              // A mouse wheel scrolls a strip of tabs too wide for its pane sideways.
              if (e.deltaY !== 0 && e.currentTarget.scrollWidth > e.currentTarget.clientWidth) e.currentTarget.scrollLeft += e.deltaY;
            }}>
              {pages.map((p) => {
                const on = p === c;
                const label = pageTitle(p);
                return (
                  <div
                    key={p}
                    role="tab"
                    tabIndex={on ? 0 : -1}
                    aria-selected={on}
                    className={s.pageTab}
                    data-open={menu?.kind === "page" && menu.leafId === leaf.id && menu.tool === p ? true : undefined}
                    title={`${label} · drag out to put it beside · middle-click closes · right-click for more`}
                    onClick={() => {
                      if (justDragged.current) return;
                      showPageOf(leaf.id, p);
                    }}
                    onKeyDown={(e) => {
                      // Arrows walk the tabs, as a tab list's do; Delete closes one.
                      const at = pages.indexOf(p);
                      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                        e.preventDefault();
                        const next = pages[(at + (e.key === "ArrowRight" ? 1 : pages.length - 1)) % pages.length];
                        showPageOf(leaf.id, next);
                        window.setTimeout(() => rootRef.current?.querySelector<HTMLElement>(`[data-leaf="${leaf.id}"] [role="tab"][aria-selected="true"]`)?.focus(), 0);
                      } else if (e.key === "Delete") {
                        e.preventDefault();
                        closePageOf(leaf.id, p);
                      } else if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        showPageOf(leaf.id, p);
                      }
                    }}
                    onPointerDown={(e) => {
                      if ((e.target as HTMLElement).closest("button") || phone || e.button !== 0) return;
                      e.stopPropagation();
                      startDrag(e, { tool: p }, label, iconFor(p), undefined, { leafId: leaf.id, tool: p });
                    }}
                    onAuxClick={(e) => {
                      if (e.button !== 1) return;
                      e.preventDefault();
                      closePageOf(leaf.id, p);
                    }}
                    onMouseDown={(e) => {
                      // No autoscroll cursor from the middle button: it closes.
                      if (e.button === 1) e.preventDefault();
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setMenu({ kind: "page", leafId: leaf.id, tool: p, x: e.clientX, y: e.clientY });
                    }}
                    onDoubleClick={(e) => e.stopPropagation()}
                  >
                    <img src={iconFor(p)} alt="" />
                    <span className={s.pageTabName}>{label}</span>
                    <button type="button" className={s.pageTabX} tabIndex={-1} aria-label={`Close ${label}`} title={`Close ${label}`} onClick={(e) => {
                      e.stopPropagation();
                      closePageOf(leaf.id, p);
                    }}>
                      <I.Close size={12} />
                    </button>
                  </div>
                );
              })}
            </div>
            {modeSwitcher}
            {restoreBtn}
            {trailBtns}
            {paneMenuButton(leaf.id, "this pane")}
            <button type="button" className={s.iconBtn} title="Close this pane and its pages" aria-label="Close this pane and its pages" onClick={() => closeThis(leaf.id)}>
              <I.Close />
            </button>
          </>
        ) : (
          <>
            <span className={s.grip} aria-hidden><I.Grip /></span>
            <img src={iconFor(c)} alt="" />
            <span className={s.pn}>{shownName}</span>
            {c === "you" && account ? <span className={s.pm}>{displayName(account.username)}</span> : null}
            {view?.kind === "owner" && !modes ? <span className={s.pm}>{OWNER_PAGE_NAMES[view.key ?? ""] ?? ""}</span> : null}
            {!modes && view?.kind !== "owner" && title !== shownName ? <span className={s.pm}>{title}</span> : null}
            {modeSwitcher}
            <span className={s.psp} />
            {restoreBtn}
            {trailBtns}
            {paneMenuButton(leaf.id, shownName)}
            <button type="button" className={s.iconBtn} title={`Close ${shownName}`} aria-label={`Close ${shownName}`} onClick={() => closeThis(leaf.id)}>
              <I.Close />
            </button>
          </>
        )
      } headerProps={headerProps}>
        {pageBodies(pages ?? [c as ToolId]).map(({ p, key }) => (
          // Every page stays mounted, the one shown drawn: a form keeps its typing, a list its place.
          // One page or several, the same shape, so gaining a second page never remounts the first.
          <div key={key} className={s.pageBody} hidden={p !== c || undefined}>
            {renderTool(p, leaf.id)}
          </div>
        ))}
      </Pane>
    );
  }

  function renderNode(node: Node): React.ReactNode {
    if (node.kind === "leaf") return renderLeaf(node);
    const across = node.axis === "x";
    return (
      <div className={across ? s.splitX : s.splitY}>
        {node.children.map((child, i) => (
          <Fragment key={child.id}>
            {i > 0 ? (
              <div
                className={across ? s.seamX : s.seamY}
                role="separator"
                tabIndex={0}
                aria-orientation={across ? "vertical" : "horizontal"}
                aria-valuenow={Math.round(node.fractions[i - 1] * 100)}
                aria-label="Resize: drag, or use the arrow keys. Double-click or Enter makes them even."
                title="Drag to resize · double-click to make even"
                onPointerDown={(e) => startSeamDrag(e, node, i - 1)}
                onDoubleClick={() => setState((st) => evenSplit(st, node.id))}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenu({ kind: "seam", splitId: node.id, x: e.clientX, y: e.clientY });
                }}
                onKeyDown={(e) => seamKey(e, node, i - 1)}
              />
            ) : null}
            <div data-cell className={s.cell} style={{ flex: `${node.fractions[i]} 1 0px` }}>
              {renderNode(child)}
            </div>
          </Fragment>
        ))}
      </div>
    );
  }

  const hintFor = (tool: ToolId) =>
    POP_TOOLS.has(tool) && !leafHolding(tab.root, tool) ? (tool === "settings" ? "a window" : "pops up") : placementWords(openListed(state, tool, size, account !== null).placement);
  const toolItem = (tool: ToolId, label?: React.ReactNode) =>
    <MenuItem icon={iconFor(tool)} label={label ?? nameOf(tool)} hint={hintFor(tool)} onClick={() => open(tool)} onPreview={previewOf(tool)} />;
  const clampX = (x: number, width: number) => Math.max(6, Math.min(x, (typeof window === "undefined" ? 1200 : window.innerWidth) - width - 6));

  /**
   * The bar's Theme menu, the kit's: each theme with its swatch and a tick on
   * the one the window wears, the player's own after the built-ins, then
   * Customise (or Edit) and All themes. While the editor holds a draft the
   * window wears the draft, so a pick would change nothing on screen: the
   * themes are greyed and Customise becomes Back to editing.
   */
  function themeMenu(x: number) {
    const drafting = look.editing?.draft.name ?? null;
    const item = (theme: (typeof look.themes)[number]) => (
      <MenuItem
        key={theme.id}
        icon={<Swatch colors={theme.colors} />}
        label={theme.name}
        hint={theme.id === look.chosen.id ? <I.Check size={16} /> : undefined}
        disabled={drafting !== null}
        onClick={() => {
          setMenu(null);
          look.choose(theme.id);
        }}
      />
    );
    const builtIns = look.themes.filter((theme) => !theme.id.startsWith("custom-"));
    const own = look.themes.filter((theme) => theme.id.startsWith("custom-"));
    const editLabel = drafting !== null ? `Back to editing ${drafting}…` : `${own.includes(look.chosen) ? "Edit" : "Customise"} ${look.chosen.name}…`;
    return (
      <div className={s.menu} data-menu role="menu" style={{ position: "fixed", left: clampX(x, 240), top: 40, minWidth: 240 }}>
        {builtIns.map(item)}
        {own.length ? <div className={s.menuS} /> : null}
        {own.map(item)}
        <div className={s.menuS} />
        <MenuItem
          icon={<I.Pencil />}
          label={editLabel}
          onClick={() => {
            setMenu(null);
            look.edit(look.chosen);
            open("settings");
          }}
        />
        <MenuItem
          icon={<I.Gear />}
          label="All themes…"
          hint={hintFor("settings")}
          onClick={() => {
            setMenu(null);
            open("settings");
          }}
        />
      </div>
    );
  }

  /** A game-bar button's popover: shut if open, the kept pane shown if there is one, else open under the button. */
  function togglePop(kind: "timers" | "worlds") {
    if (menu?.kind === kind) return setMenu(null);
    const kept = leafHolding(tab.root, kind);
    if (kept) {
      setMenu(null);
      flashOn(kept.id, "Already open");
      return;
    }
    setMenu({ kind, ...popAt(kind) });
  }

  /** The timers, as small clocks in the game pane's bar: finished ones first, then the soonest. A click shows them all. */
  function timerChips() {
    if (timers.timers.length === 0) return null;
    const shown = [...timers.timers].sort((a, b) => Number(b.done) - Number(a.done) || secondsLeft(a, timers.now) - secondsLeft(b, timers.now));
    const room = phone ? 1 : 3;
    const more = shown.length - room;
    const openPop = (e: React.MouseEvent) => {
      e.stopPropagation();
      togglePop("timers");
    };
    return (
      <span className={lk.chips}>
        {shown.slice(0, room).map((timer) => (
          <button
            key={timer.id}
            type="button"
            data-menu-trigger
            aria-haspopup="dialog"
            aria-expanded={menu?.kind === "timers"}
            aria-label={timer.done ? `Timer ${timer.name} finished` : timer.endsAt === null ? `Timer ${timer.name}, paused` : `Timer ${timer.name}, ${formatClock(secondsLeft(timer, timers.now))} left`}
            className={`${lk.chip} ${timer.done ? lk.chipDone : timer.endsAt === null ? lk.chipPaused : ""}`}
            title={timer.done ? `${timer.name} finished` : timer.endsAt === null ? `${timer.name}, paused` : `${timer.name}: ${formatClock(secondsLeft(timer, timers.now))} left`}
            onClick={openPop}
          >
            {phone || /^\d+(\.\d+)? min$/.test(timer.name) ? null : <span className={lk.chipName}>{timer.name}</span>}
            <b>{timer.done ? "done" : formatClock(secondsLeft(timer, timers.now))}</b>
          </button>
        ))}
        {more > 0 ? (
          <button type="button" data-menu-trigger aria-haspopup="dialog" aria-expanded={menu?.kind === "timers"} className={lk.chip} title={`${more} more timer${more === 1 ? "" : "s"}`} onClick={openPop}>
            +{more}
          </button>
        ) : null}
      </span>
    );
  }

  /** The client page's own controls, in the game pane's menu. A choice keeps the menu open, so it shows what it did. */
  function gameMenuPart(ctl: GameCtl) {
    const row = (label: string, choices: readonly (readonly [string, string, string])[], on: string, pick: (value: string) => void) => (
      <div className={s.menuChoice}>
        <span className={s.menuChoiceL}>{label}</span>
        <div className={s.seg} role="group" aria-label={label}>
          {choices.map(([value, text, title]) => (
            <button key={value} type="button" aria-pressed={on === value} title={title} onClick={() => pick(value)}>
              {text}
            </button>
          ))}
        </div>
      </div>
    );
    return (
      <>
        <div className={s.menuS} />
        <div className={s.menuH}>The game</div>
        {row("Size", GAME_SIZES, ctl.size, (size) => tellGame({ do: "size", size }))}
        {row("Scaling", GAME_FILTERS, ctl.filter, (filter) => tellGame({ do: "filter", filter }))}
        {ctl.keyboard !== null
          ? row("Keyboard", GAME_KEYBOARDS, ctl.keyboard, (mode) => {
              tellGame({ do: "keyboard", mode });
              say("The keyboard changes the next time the game loads.");
            })
          : null}
        <MenuItem
          icon={<I.FullScreen />}
          label="Full screen"
          hint="Esc leaves"
          onClick={() => {
            setMenu(null);
            gameFullScreen();
          }}
        />
        <MenuItem icon={<I.Camera />} label="Take a screenshot" hint="to your downloads" onClick={() => { setMenu(null); tellGame({ do: "screenshot" }); }} />
      </>
    );
  }

  function paneMenu(m: Extract<Menu, { kind: "pane" }>) {
    const target = findLeaf(tab.root, m.leafId);
    if (!target) return null;
    const parent = parentOf(tab.root, m.leafId);
    const name = nameOf(target.content);
    const split = (side: "right" | "bottom") => {
      const r = splitPane(state, m.leafId, side);
      setMenu(null);
      setState(r.state);
      flashOn(r.leafId, "New empty pane");
    };
    return (
      <div className={s.menu} data-menu role="menu" style={{ position: "fixed", left: clampX(m.x, 250), top: m.y + 4, minWidth: 250 }}>
        <div className={s.menuH}>{name}</div>
        <MenuItem icon={<I.SplitIcon />} label="Split right" hint="empty pane beside" onClick={() => split("right")} />
        <MenuItem icon={<I.SplitIcon down />} label="Split down" hint="empty pane below" onClick={() => split("bottom")} />
        {m.next.length ? <div className={s.menuH}>Swap with</div> : null}
        {m.next.map((n) => {
          const other = findLeaf(tab.root, n.leafId);
          if (!other) return null;
          return (
            <MenuItem
              key={n.side}
              icon={<I.SwapArrow side={n.side} />}
              label={nameOf(other.content)}
              hint={n.side}
              onClick={() => {
                setMenu(null);
                setState((st) => swapPanes(st, m.leafId, n.leafId));
                flashOn(m.leafId, "Swapped");
              }}
            />
          );
        })}
        {m.next.length ? <div className={s.menuS} /> : null}
        {tab.root.kind === "split" ? (
          <MenuItem icon={<I.ToBig />} label={maximised?.id === m.leafId ? "Restore the layout" : "Fill the tab"} hint="double-click its bar" onClick={() => { setMenu(null); toggleFill(m.leafId); }} />
        ) : null}
        {parent ? <MenuItem icon={<I.EvenOut />} label="Make these even" hint={`${parent.children.length} side by side`} onClick={() => { setMenu(null); setState((st) => evenSplit(st, parent.id)); }} /> : null}
        {tab.root.kind === "split" ? <MenuItem icon={<I.EvenOut />} label="Reset all sizes" hint="the game keeps its room" onClick={resetSizes} /> : null}
        {target.content !== "game" && target.content !== "empty"
          ? <MenuItem icon={<I.ToNewTab />} label="Move to a new tab" onClick={() => {
                setMenu(null);
                goTo(paneToNewTab(state, m.leafId));
                flashOn(m.leafId, "Moved here");
              }} />
          : null}
        {target.content === "game" ? <MenuItem icon={<I.ToBig />} label="Fit to the game" hint="765×503, no scrollbars" onClick={fitTheGame} /> : null}
        {target.content === "game" ? <MenuItem icon={iconFor("worlds")} label="Switch world…" onClick={() => open("worlds")} /> : null}
        {target.content === "game" && gameCtl ? gameMenuPart(gameCtl) : null}
        {target.content !== "game" && target.content !== "empty" && addressOfTool(target.content) !== null ? (
          <MenuItem icon={<I.Copy />} label="Copy link" onClick={() => copy(`${window.location.origin}${historyUrl(addressOfTool(target.content as ToolId))}`, "link")} />
        ) : null}
        <div className={s.menuS} />
        {target.content === "game"
          ? <MenuItem icon={<I.CloseLine />} label="Close the game…" hint="asks first" tone="red" onClick={() => { setMenu(null); requestCloseGame(); }} />
          : <MenuItem icon={<I.CloseLine />} label="Close" disabled={target.content === "empty" && tab.root.kind === "leaf"} onClick={() => closeThis(m.leafId)} />}
      </div>
    );
  }

  /** A page's tab, right-clicked. */
  function pageMenu(m: Extract<Menu, { kind: "page" }>) {
    const l = findLeaf(tab.root, m.leafId);
    if (!l?.pages?.includes(m.tool)) return null;
    const at = l.pages.indexOf(m.tool);
    const address = addressOfTool(m.tool);
    return (
      <div className={s.menu} data-menu role="menu" style={{ position: "fixed", left: clampX(m.x, 250), top: m.y + 4, minWidth: 250 }}>
        <div className={s.menuH}>{pageTitle(m.tool)}</div>
        <MenuItem
          icon={<I.SplitIcon />}
          label="Put it in a pane of its own"
          hint="or drag its tab out"
          onClick={() => pageOut(m.leafId, m.tool)}
        />
        <MenuItem
          icon={<I.ToNewTab />}
          label="Move to a new tab"
          onClick={() => pageToTab(m.leafId, m.tool)}
        />
        <div className={s.menuS} />
        <MenuItem icon={<I.NavArrow size={16} />} label="Move left" disabled={at === 0} onClick={() => { setMenu(null); setState((st) => nudgePage(st, m.leafId, m.tool, -1)); }} />
        <MenuItem icon={<I.NavArrow forward size={16} />} label="Move right" disabled={at === l.pages.length - 1} onClick={() => { setMenu(null); setState((st) => nudgePage(st, m.leafId, m.tool, 1)); }} />
        {address !== null ? <MenuItem icon={<I.Copy />} label="Copy link" onClick={() => copy(`${window.location.origin}${historyUrl(address)}`, "link")} /> : null}
        <div className={s.menuS} />
        <MenuItem icon={<I.CloseLine />} label="Close" hint="middle-click" onClick={() => closePageOf(m.leafId, m.tool)} />
        <MenuItem
          icon={<I.CloseLine />}
          label="Close the other pages"
          onClick={() => closeOthersOf(m.leafId, m.tool)}
        />
      </div>
    );
  }

  function linkMenu(m: Extract<Menu, { kind: "link" }>) {
    const tool = toolForAddress(m.address);
    const view = viewOf(m.address);
    const player = view?.kind === "log" && view.key ? view.key : null;
    const from = m.from && findLeaf(tab.root, m.from) ? m.from : undefined;
    const shownAt = leafHolding(tab.root, tool);
    return (
      <div className={s.menu} data-menu role="menu" style={{ position: "fixed", left: clampX(m.x, 250), top: m.y + 4, minWidth: 250 }}>
        <div className={s.menuH}>{player ? `${displayName(player)}’s log` : placeLabel(m.address)}</div>
        {shownAt ? (
          <MenuItem icon={iconFor(tool)} label="Show it" hint="open already" onClick={() => openPageAt(tool)} />
        ) : (
          <>
            <MenuItem icon={iconFor(tool)} label="Open as a page" hint="click" onClick={() => openPageAt(tool, { from })} />
            <MenuItem icon={<I.PaneIcon size={16} />} label="Open behind" hint="middle-click" onClick={() => openPageAt(tool, { from, behind: true })} />
            {from ? <MenuItem icon={<I.NavArrow forward size={16} />} label="Open instead of this page" hint="it moves on" onClick={() => openPlace(m.address, { into: from })} /> : null}
            <MenuItem icon={<I.SplitIcon />} label="Open in a pane beside" hint="Shift-click" onClick={() => openPlace(m.address, { how: "pane", side: "right", near: from })} onPreview={previewOf(tool)} />
            <MenuItem icon={<I.SplitIcon down />} label="Open in a pane below" onClick={() => openPlace(m.address, { how: "pane", side: "bottom", near: from })} />
          </>
        )}
        <MenuItem icon={<I.ToNewTab />} label="Open in a new tab" hint={`${mod}-click`} onClick={() => openPlace(m.address, { how: "tab" })} />
        <div className={s.menuS} />
        {player ? <MenuItem icon={<I.Copy />} label="Copy their name" onClick={() => copy(displayName(player), "name")} /> : null}
        <MenuItem icon={<I.Copy />} label="Copy link" onClick={() => copy(`${window.location.origin}${historyUrl(m.address)}`, "link")} />
      </div>
    );
  }

  /** The game, or chat, worlds or timers, right-clicked in the sidebar. */
  function entryMenu(m: Extract<Menu, { kind: "entry" }>) {
    const helper = m.entry.helper;
    if (!helper) return null;
    const style = { position: "fixed" as const, left: clampX(m.x, 250), top: m.y + 4, minWidth: 250 };
    if (helper === "game") {
      return (
        <div className={s.menu} data-menu role="menu" style={style}>
          <div className={s.menuH}>The game{world ? `: ${world.name}` : ""}</div>
          {game && gameTab?.id === state.active ? (
            <MenuItem icon={<img src="/play/img/appicon.png" alt="" />} label="Show it" onClick={() => pickEntry(m.entry, "default")} />
          ) : (
            <MenuItem icon={<img src="/play/img/appicon.png" alt="" />} label={game ? "Bring it to this tab" : "Start it in this tab"} hint={game ? "doesn’t restart it" : world?.name} onClick={() => bringGameHere()} />
          )}
          <MenuItem icon={iconFor("worlds")} label="Switch world…" onClick={() => open("worlds")} />
          {game ? (
            <>
              <div className={s.menuS} />
              <MenuItem icon={<I.CloseLine />} label="Close the game…" hint="asks first" tone="red" onClick={() => { setMenu(null); requestCloseGame(); }} />
            </>
          ) : null}
        </div>
      );
    }
    const here = leafHolding(tab.root, helper);
    return (
      <div className={s.menu} data-menu role="menu" style={style}>
        <div className={s.menuH}>{nameOf(helper)}</div>
        <MenuItem icon={iconFor(helper)} label={here ? "Show it" : "Open beside the game"} hint={hintFor(helper)} onClick={() => open(helper)} onPreview={previewOf(helper)} />
        {here ? null : <MenuItem icon={<I.SplitIcon />} label="Open in a new pane" hint="beside a page" onClick={() => open(helper, { how: "pane" })} />}
        <MenuItem icon={<I.ToNewTab />} label="Open in a new tab" onClick={() => open(helper, { how: "tab" })} />
        {here ? (
          <>
            <div className={s.menuS} />
            <MenuItem icon={<I.CloseLine />} label="Close it here" onClick={() => closeThis(here.id)} />
          </>
        ) : null}
      </div>
    );
  }

  /** Every step a pane has been, from its back or forward arrow. */
  function trailMenu(m: Extract<Menu, { kind: "trail" }>) {
    const leaf = findLeaf(tab.root, m.leafId);
    const at = leaf && leaf.content !== "game" && leaf.content !== "empty" ? addressOfTool(leaf.content) : null;
    const t = trailAt(viewTrails[keyOf(m.leafId, leaf?.content ?? "empty")], at);
    if (!t) return null;
    return (
      <div className={s.menu} data-menu role="menu" style={{ position: "fixed", left: clampX(m.x, 240), top: m.y + 4, minWidth: 240 }}>
        <div className={s.menuH}>This pane has been</div>
        {t.stack.map((a, i) => (
          <MenuItem
            key={`${i}-${a}`}
            icon={i === t.at ? <I.Check /> : iconFor(toolForAddress(a))}
            label={placeLabel(a)}
            hint={i === t.at ? "here now" : undefined}
            onClick={() => {
              setMenu(null);
              if (i !== t.at) stepTrail(m.leafId, i - t.at);
            }}
          />
        ))}
      </div>
    );
  }

  function seamMenu(m: Extract<Menu, { kind: "seam" }>) {
    return (
      <div className={s.menu} data-menu role="menu" style={{ position: "fixed", left: clampX(m.x, 230), top: m.y + 4, minWidth: 230 }}>
        <MenuItem icon={<I.EvenOut />} label="Make these even" hint="double-click" onClick={() => { setMenu(null); setState((st) => evenSplit(st, m.splitId)); }} />
        <MenuItem icon={<I.EvenOut />} label="Reset all sizes" hint="the game keeps its room" onClick={resetSizes} />
      </div>
    );
  }

  const sections = sidebarSections(account);
  const lit = new Set<string>();
  for (const l of leaves(tab.root)) for (const c of l.pages ?? [l.content]) {
    if (c === "game" || c === "chat" || c === "worlds" || c === "timers") lit.add(c);
    else if (c !== "empty") {
      const at = addressOfTool(c);
      const id = at === null ? null : litEntry(at, account);
      if (id) lit.add(id);
    }
  }
  const counts: Record<string, number> = { messages: account?.unread ?? 0, chat: chatUnread, timers: doneTimers };
  /** The tool a sidebar entry opens, for the dashed box of where. */
  const entryTool = (entry: SidebarEntry): ToolId | null => {
    if (entry.helper) return entry.helper === "game" ? null : entry.helper;
    const normal = entry.address ? normaliseAddress(entry.address) : null;
    return normal === null ? null : pageTool(normal);
  };
  const sidebarProps = {
    sections,
    lit,
    counts,
    onPick: pickEntry,
    onMenu: (entry: SidebarEntry, x: number, y: number) => {
      setHoverTool(null);
      setMenu(entry.address ? { kind: "link", address: entry.address, x, y } : { kind: "entry", entry, x, y });
    },
    onFind: () => {
      setMenu(null);
      setFinding(true);
    },
  };

  return (
    <div className={`${s.app} ${phone ? s.phone : ""}`} ref={appRef} data-play-app="">
      {/* ---------------- the top row ---------------- */}
      <div className={s.bar}>
        <button type="button" className={`${s.flatBtn} ${s.appbtn}`} data-menu-trigger aria-haspopup="menu" aria-expanded={menu?.kind === "app"} onClick={() => setMenu((m) => (m?.kind === "app" ? null : { kind: "app" }))}>
          <img src="/play/img/appicon.png" alt="" />
          Zanaris
          <I.Caret compact />
        </button>
        <span className={s.vsep} />
        <div className={s.tabsWrap}>
          <div className={s.tabs} role="tablist" aria-label="Your tabs" ref={tabsRef}>
            {state.tabs.map((t) => (
              <TabButton
                key={t.id}
                tab={t}
                active={t.id === state.active}
                menuOpen={menu?.kind === "tab" && menu.id === t.id}
                hasGame={t.id === gameTab?.id}
                only={state.tabs.length === 1}
                renaming={renaming === t.id}
                onSelect={() => goTo(switchTab(stateRef.current, t.id))}
                onClose={() => requestCloseTab(t.id)}
                onMenu={(x) => setMenu({ kind: "tab", id: t.id, x })}
                onRename={(name) => {
                  setRenaming(null);
                  if (name.trim() && name.trim() !== t.name) setState((st) => renameTab(st, t.id, name));
                }}
                onStartRename={() => setRenaming(t.id)}
              />
            ))}
          </div>
          {tabsOverflow ? (
            <button
              type="button"
              className={s.squareBtn}
              data-menu-trigger
              aria-haspopup="menu"
              aria-expanded={menu?.kind === "tabs"}
              title="All your tabs"
              aria-label="All your tabs"
              onClick={(e) => {
                const x = e.currentTarget.getBoundingClientRect().left;
                setMenu((m) => (m?.kind === "tabs" ? null : { kind: "tabs", x }));
              }}
            >
              <I.Caret />
            </button>
          ) : null}
          <button
            type="button"
            className={s.squareBtn}
            data-menu-trigger
            aria-haspopup="menu"
            aria-expanded={menu?.kind === "new"}
            title="New tab"
            aria-label="New tab"
            onClick={(e) => {
              const x = e.currentTarget.getBoundingClientRect().left;
              setMenu((m) => (m?.kind === "new" ? null : { kind: "new", x }));
            }}
          >
            <I.Plus />
          </button>
        </div>
        <span className={s.barGap} />
        {phone ? (
          <button
            type="button"
            className={`${s.flatBtn} ${s.phoneToolsBtn}`}
            data-menu-trigger
            aria-haspopup="menu"
            aria-expanded={menu?.kind === "places"}
            onClick={() => setMenu((m) => (m?.kind === "places" ? null : { kind: "places" }))}
          >
            Open
            <I.Caret compact />
          </button>
        ) : null}
        {kit && kitUpdate ? (
          <button type="button" className={`${s.btn} ${s.updateBtn}`} title={kitUpdate.title} onClick={() => void kit.update?.press()}>
            {kitUpdate.label}
          </button>
        ) : null}
        {phone ? null : (
          <button
            type="button"
            className={s.themeBtn}
            data-menu-trigger
            aria-haspopup="menu"
            aria-label={`Theme: ${look.chosen.name}`}
            aria-expanded={menu?.kind === "theme"}
            onClick={(e) => {
              const x = e.currentTarget.getBoundingClientRect().left;
              setMenu((m) => (m?.kind === "theme" ? null : { kind: "theme", x }));
            }}
          >
            <span className={s.themeBtnText}>
              Theme
              <span className={s.themeBtnName}>{look.chosen.name}</span>
            </span>
            <I.Caret compact />
          </button>
        )}
        {account ? (
          <button
            type="button"
            className={`${s.flatBtn} ${s.who}`}
            aria-label={`You: ${displayName(account.username)}${account.unread ? `, ${account.unread} new messages` : ""}`}
            data-menu-trigger
            aria-haspopup="menu"
            aria-expanded={menu?.kind === "you"}
            onClick={() => setMenu((m) => (m?.kind === "you" ? null : { kind: "you" }))}
          >
            <ChatheadFace look={account.look} size={28} />
            <span className={s.whoName}>{displayName(account.username)}</span>
            {account.unread ? <span className={s.new}>{account.unread} new</span> : null}
            <I.Caret compact />
          </button>
        ) : (
          <button type="button" className={`${s.btn} ${s.btnRed} ${s.login}`} data-menu-trigger aria-haspopup="dialog" aria-expanded={menu?.kind === "login"} onClick={() => setMenu((m) => (m?.kind === "login" ? null : { kind: "login" }))}>
            Log in
          </button>
        )}

        {/* ---------------- menus that hang from the bar ---------------- */}
        {menu?.kind === "app" ? (
          <div className={s.menu} data-menu role="menu" style={{ left: 6, top: 40 }}>
            <MenuItem icon={<I.Search />} label="Go to anything…" hint={`${mod} K`} onClick={() => { setMenu(null); setFinding(true); }} />
            <MenuItem icon={<I.Keyboard />} label="Keyboard shortcuts" hint="?" onClick={() => { setMenu(null); setSheet("keys"); }} />
            <MenuItem icon={<I.Info />} label="How this window works" onClick={() => { setMenu(null); setSheet("help"); }} />
            {toolItem("settings")}
            <MenuItem icon={iconFor("page:/rules")} label="Rules" onClick={() => { setMenu(null); setSheet("rules"); }} />
            <MenuItem icon={<I.Info />} label="About Zanaris" hint="the disclaimer" onClick={() => { setMenu(null); setArrival({ step: "disclaimer", again: true }); }} />
            <div className={s.menuS} />
            {kit ? null : (
              <a role="menuitem" className={s.menuI} href={KIT_RELEASES_URL} target="_blank" rel="noopener" onClick={() => setMenu(null)}>
                <span className={s.menuIcon}><I.Desktop /></span>
                <span className={s.menuL}>Get Zanaris Kit for desktop</span>
                <span className={s.menuR} title="Opens in a new browser tab"><I.OpenExternal size={16} /></span>
              </a>
            )}
            {kit ? <MenuItem icon={<I.Desktop />} label="Home server…" hint="characters, commands, builds" onClick={() => { setMenu(null); void kit.openHomeServer(); }} /> : null}
            <a role="menuitem" className={s.menuI} href="/" target="_blank" rel="noopener" onClick={() => setMenu(null)}>
              <span className={s.menuIcon}><img src="/play/img/appicon.png" alt="" /></span>
              <span className={s.menuL}>The website</span>
              <span className={s.menuR} title="Opens in a new browser tab"><I.OpenExternal size={16} /></span>
            </a>
            <div className={s.menuS} />
            {gameTab && gameTab.id !== state.active ? (
              <MenuItem icon={<img src="/play/img/appicon.png" alt="" />} label="Bring the game to this tab" hint="doesn’t restart it" onClick={() => bringGameHere()} />
            ) : null}
            {!gameTab ? <MenuItem icon={<img src="/play/img/appicon.png" alt="" />} label="Start the game in this tab" onClick={() => bringGameHere()} /> : null}
            <MenuItem icon={<I.Reload />} label="Reset tabs and layout…" hint="asks first" onClick={resetLayout} />
          </div>
        ) : null}

        {menu?.kind === "theme" ? themeMenu(menu.x) : null}

        {menu?.kind === "places" ? (
          <div className={`${s.menu} ${s.phoneToolsMenu}`} data-menu>
            <Sidebar {...sidebarProps} folded={false} foldedForRoom={false} onFold={() => undefined} sheet />
          </div>
        ) : null}

        {menu?.kind === "tabs" ? (
          <div className={s.menu} data-menu role="menu" style={{ left: clampX(menu.x - 200, 270), top: 40 }}>
            <div className={s.menuH}>Your tabs</div>
            {state.tabs.map((t) => (
              <MenuItem
                key={t.id}
                icon={t.id === state.active ? <I.Check /> : <TabIcon tab={t} hasGame={false} />}
                label={t.name}
                hint={t.id === gameTab?.id ? <span className={s.gameDot} title="Your game is here" /> : undefined}
                onClick={() => {
                  setState((st) => switchTab(st, t.id));
                  setMenu(null);
                }}
              />
            ))}
          </div>
        ) : null}

        {menu?.kind === "new" ? (
          <div className={s.menu} data-menu role="menu" style={{ left: clampX(menu.x, 330), top: 40, width: 330 }}>
            <div className={s.menuH}>New tab from a layout</div>
            {LAYOUTS.map((layout) => (
              <button key={layout.id} type="button" role="menuitem" className={`${s.menuI} ${s.layoutRow}`} onClick={() => newTabFrom(layout)}>
                <Mini spec={layout.spec} />
                <span className={s.layoutText}>
                  {layout.name}
                  <small>{layout.holds}</small>
                </span>
              </button>
            ))}
            {stored.saved.length ? <div className={s.menuH}>Your saved layouts</div> : null}
            {stored.saved.map((layout: SavedLayout, i) => (
              <div key={`${layout.name}-${i}`} className={s.menuRow}>
                <button type="button" role="menuitem" className={`${s.menuI} ${s.layoutRow}`} onClick={() => newTabFrom(layout)}>
                  <Mini spec={layout.spec} />
                  <span className={s.layoutText}>
                    {layout.name}
                    <small>{describeLayout(layout)}</small>
                  </span>
                </button>
                <button
                  type="button"
                  className={s.iconBtn}
                  aria-label={`Forget the saved layout ${layout.name}`}
                  title="Forget this saved layout"
                  onClick={() => setStored((st) => ({ ...st, saved: st.saved.filter((_, j) => j !== i) }))}
                >
                  <I.Close />
                </button>
              </div>
            ))}
            <div className={s.menuS} />
            <p className={s.menuNote}>
              Opens as a new tab beside your others.{" "}
              {gameTab ? <>Your game stays in <b>{gameTab.name}</b>; you can move it into the new tab without restarting it.</> : "A layout with the game starts it."}
            </p>
          </div>
        ) : null}

        {menu?.kind === "tab" ? (
          <TabMenu
            tab={tabById(state, menu.id)}
            x={clampX(menu.x - 20, 250)}
            hasGame={menu.id === gameTab?.id}
            last={state.tabs.at(-1)?.id === menu.id}
            only={state.tabs.length === 1}
            closed={closedTabs.filter((c) => !state.tabs.some((t) => t.id === c.id)).at(-1)?.layout.name ?? null}
            onNew={() => newTabFrom({ name: "Community", spec: "community" })}
            onDuplicate={() => {
              setMenu(null);
              goTo(duplicateTab(state, menu.id));
            }}
            onCloseOthers={() => closeOtherTabs(menu.id, false)}
            onCloseRight={() => closeOtherTabs(menu.id, true)}
            onReopen={reopenClosedTab}
            onRename={() => {
              setRenaming(menu.id);
              setMenu(null);
            }}
            onSave={() => {
              const t = tabById(state, menu.id);
              if (!t) return;
              const taken = new Set([...LAYOUTS.map((l) => l.name.toLowerCase()), ...stored.saved.map((l) => l.name.toLowerCase())]);
              let suggestion = `${t.name} (mine)`;
              for (let n = 2; taken.has(suggestion.toLowerCase()); n++) suggestion = `${t.name} (mine ${n})`;
              ask({
                field: true,
                title: "Save this tab as a layout",
                body: (
                  <>
                    <p>
                      It’ll be under <span className={s.kbd}>+</span>, to make new tabs arranged like <b>{t.name}</b>: {describeLayout(saveLayout(t))}.
                    </p>
                    <label className={s.col} style={{ gap: 4 }}>
                      <span className={s.small}>Name</span>
                      <input id="play-save-name" className={s.input} defaultValue={suggestion} maxLength={24} autoFocus />
                    </label>
                  </>
                ),
                actions: [
                  { label: "Cancel", tone: "quiet" },
                  {
                    label: "Save layout",
                    run: () => {
                      const typed = (document.getElementById("play-save-name") as HTMLInputElement | null)?.value.trim().slice(0, 24) || suggestion;
                      let name = typed;
                      for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${typed} ${n}`;
                      setStored((st) => ({ ...st, saved: [...st.saved, { ...saveLayout(t), name }].slice(-12) }));
                      say(<>Saved <b>{name}</b> as a layout. It’s under + now.</>);
                    },
                  },
                ],
              });
            }}
            onClose={() => requestCloseTab(menu.id)}
          />
        ) : null}

        {menu?.kind === "you" && account ? (
          <div className={s.menu} data-menu role="menu" style={{ right: 6, top: 40 }}>
            <div className={s.menuCard}>
              <ChatheadFace look={account.look} size={44} />
              <div className={s.col} style={{ gap: 0 }}>
                <b>{displayName(account.username)}</b>
                <span className={`${s.small} ${s.dim}`}>
                  {account.citizenNumber !== null ? `Citizen #${account.citizenNumber}` : "Citizen"}
                  {account.clan ? ` · ${account.clan.name}` : ""}
                </span>
                <span className={`${s.small} ${account.onlineWorld > 0 ? s.good : s.faint}`}>
                  {account.onlineWorld > 0 ? `In the game, World ${account.onlineWorld}` : "Not in the game: Existing User on its screen"}
                </span>
              </div>
            </div>
            <div className={s.menuS} />
            <MenuItem icon={iconFor("logs")} label="Your log" hint="as visitors see it" onClick={() => openMode(`/adventurer/${account.username}`)} />
            <MenuItem icon={<I.Pencil />} label="Edit your log" onClick={() => openMode("/account/adventurer-log/character")} />
            {account.invitesEnabled ? <MenuItem icon={iconFor("page:/account/invites")} label="Invite a friend" onClick={() => openPlace("/account/invites")} /> : null}
            <MenuItem icon={iconFor("page:/account")} label="Account settings" hint="email, password" onClick={() => openPlace("/account")} />
            <div className={s.menuS} />
            <MenuItem icon={<I.Leave />} label="Sign out of the website" hint="game unaffected" onClick={() => void signOut()} />
          </div>
        ) : null}

        {menu?.kind === "login" && !account ? (
          <div data-menu>
            <LoginMenu style={{ right: 6, top: 40 }} onSignedIn={onSignedIn} onInvite={() => open("you")} />
          </div>
        ) : null}
      </div>

      {/* ---------------- a phone: the tab's panes, one shown ---------------- */}
      {phone ? (
        <nav className={s.strip} aria-label="Panes in this tab" ref={stripRef}>
          {phonePanes(tab).map((leaf) => {
            const c = leaf.content;
            return (
              <button
                key={leaf.id}
                type="button"
                className={s.stripItem}
                aria-current={phoneLeaf?.id === leaf.id ? "true" : undefined}
                onClick={() => askPhone(leaf.id)}
              >
                {c === "empty" ? null : <img src={c === "game" ? "/play/img/appicon.png" : iconFor(c)} alt="" />}
                <span>{nameOf(c)}</span>
                {c === "game" ? <span className={s.gameDot} title="Running" aria-label="running" /> : null}
              </button>
            );
          })}
        </nav>
      ) : null}

      {/* ---------------- the tab’s panes ---------------- */}
      <div className={s.body} ref={bodyRef}>
        {phone ? null : <Sidebar {...sidebarProps} folded={sideFolded || narrow} foldedForRoom={narrow} onFold={setSideFolded} onHover={(entry) => setHoverTool(entry?.helper && entry.helper !== "game" && !POP_TOOLS.has(entry.helper) ? entryTool(entry) : null)} />}
        {/* Filling the tab keeps every pane mounted: a page keeps its place, a form its words. */}
        <div className={s.root} ref={rootRef} data-max={maximised ? true : undefined}>
          {renderNode(tab.root)}
        </div>
        {shown ? (
          <div className={`${s.ghost} ${shown.tone === "here" ? s.ghostHere : shown.tone === "no" ? s.ghostNo : ""}`} style={shown.box}>
            <span>{shown.label}</span>
          </div>
        ) : null}
        <div role="status" aria-live="polite" className={s.noteLive}>
        {note ? (
          <div className={`${s.note} ${note.tone === "bad" ? s.noteBad : ""}`} key={note.id}>
            <span className={s.noteText}>{note.text}</span>
            {note.undo ? (
              <button
                type="button"
                className={s.noteBtn}
                onClick={() => note.undo?.()}
              >
                <I.Undo size={16} /> Undo
              </button>
            ) : null}
            <button type="button" className={s.iconBtn} title="Dismiss" aria-label="Dismiss" onClick={() => setNote(null)}>
              <I.Close size={16} />
            </button>
          </div>
        ) : null}
        </div>
      </div>

      {menu?.kind === "pane" ? paneMenu(menu) : null}
      {menu?.kind === "link" ? linkMenu(menu) : null}
      {menu?.kind === "entry" ? entryMenu(menu) : null}
      {menu?.kind === "trail" ? trailMenu(menu) : null}
      {menu?.kind === "seam" ? seamMenu(menu) : null}
      {menu?.kind === "worlds" ? (
        <div className={`${s.menu} ${lk.worldsPop}`} data-menu data-pop-dialog tabIndex={-1} role="dialog" aria-label="Worlds" style={{ position: "fixed", left: clampX(menu.x, POP_W), top: menu.y + 4, width: POP_W }}>
          <div className={s.menuH}>Worlds</div>
          <div className={lk.worldsPopBody}>
            <WorldsPane ctx={ctx} />
          </div>
          <button type="button" className={s.linkBtn} onClick={() => open("worlds", { how: "pane" })}>
            Put the worlds in a pane
          </button>
        </div>
      ) : null}
      {menu?.kind === "timers" ? (
        <div className={`${s.menu} ${lk.timersPop}`} data-menu data-pop-dialog tabIndex={-1} role="dialog" aria-label="Timers" style={{ position: "fixed", left: clampX(menu.x, POP_W), top: menu.y + 4, width: POP_W }}>
          <div className={s.menuH}>Timers</div>
          <div className={lk.worldsPopBody}>
            <TimersPane ctx={ctx} />
          </div>
          <button type="button" className={s.linkBtn} onClick={() => open("timers", { how: "pane" })}>
            Put the timers in a pane
          </button>
        </div>
      ) : null}
      {settingsWin ? (
        <FloatWindow
          name="Settings"
          icon={iconFor("settings")}
          at={settingsWin}
          width={Math.min(SETTINGS_W, window.innerWidth - 16)}
          onMove={setSettingsWin}
          onKeep={() => open("settings", { how: "pane" })}
          onClose={() => setSettingsWin(null)}
        >
          <div className={s.pb}>
            <SettingsPane ctx={ctx} />
          </div>
        </FloatWindow>
      ) : null}
      {menu?.kind === "page" ? pageMenu(menu) : null}

      {/* ---------------- the game: one frame for the life of the page ---------------- */}
      {ready && !arriving && game && (gameSrc || onHome) ? (
        <div
          className={`${s.gameFrame} ${gameCovers ? s.gameFull : gameAt?.crop ? s.gameCrop : ""}`}
          style={
            gameCovers ? undefined : rect
              ? {
                  left: rect.left,
                  top: rect.top,
                  width: rect.width,
                  height: rect.height,
                  visibility: gameVisible ? "visible" : "hidden",
                  pointerEvents: gameVisible ? "auto" : "none",
                }
              : { visibility: "hidden", left: 0, top: 0, width: 765, height: 503 }
          }
          aria-hidden={!gameVisible}
        >
          {/* Keyed on the address: a world switch is a new frame, never a navigation of this one. */}
          {gameSrc ? (
            <iframe
              key={gameSrc}
              ref={setGameFrame}
              src={gameSrc}
              title="The game"
              allow="autoplay; fullscreen"
              tabIndex={gameVisible ? 0 : -1}
              style={gameStyle}
              onLoad={(e) => (gameOrigin ? e.currentTarget.contentWindow?.postMessage({ zanarisGame: 1, do: "embed" }, gameOrigin) : undefined)}
            />
          ) : (
            <div className={s.homeWait} role="status">
              <b>Your home server</b>
              <span>{homeWorldNote(home)}</span>
              {homeWorldAction(home) === "download" ? (
                <button type="button" className={`${s.btn} ${s.btnRed}`} onClick={() => void kit?.homeWorld.download()}>
                  Download its build
                </button>
              ) : homeWorldAction(home) === "retry" ? (
                <button type="button" className={s.btn} onClick={() => void kit?.homeWorld.download()}>
                  Try again
                </button>
              ) : null}
              <button type="button" className={`${s.btn} ${s.btnQuiet}`} onClick={() => void kit?.openHomeServer()}>
                Characters, commands and builds…
              </button>
            </div>
          )}
          {gameCovers ? (
            <button type="button" className={`${s.btn} ${s.gameFullExit}`} onClick={() => setGameFull(false)}>
              Exit full screen
            </button>
          ) : null}
        </div>
      ) : null}


      {/* While a drag runs, nothing under the pointer (the game, a page) may take it. */}
      {dragging ? (
        <div className={`${s.shield} ${dragging.kind === "x" ? s.shieldX : dragging.kind === "y" ? s.shieldY : ""}`}>
          {dragging.kind === "move" ? (
            <div className={s.dragChip} ref={chipRef}>
              {dragging.icon ? <img src={dragging.icon} alt="" /> : <I.PaneIcon size={16} />}
              {dragging.label}
            </div>
          ) : null}
        </div>
      ) : null}

      {arrival ? (
        <Arrival
          step={arrival.step}
          again={arrival.again}
          onDone={() => {
            if (arrival.again) {
              setArrival(null);
              return;
            }
            const stored = arrivalAfter(arrival.step);
            localStorage.setItem(ARRIVAL_KEY, stored);
            const next = arrivalStep(stored);
            setArrival(next ? { step: next, again: false } : null);
          }}
        />
      ) : null}
      {sheet === "help" ? <HelpOverlay onClose={() => setSheet(null)} resetLayout={resetLayout} /> : null}
      {sheet === "keys" ? <KeysSheet onClose={() => setSheet(null)} /> : null}
      {finding ? <GoTo sections={sections} onGo={goFromFind} onClose={() => setFinding(false)} /> : null}
      {sheet === "rules" ? (
        <RulesOverlay
          onClose={() => setSheet(null)}
          openPage={(path) => {
            const tool = pageTool(path);
            if (tool) open(tool);
          }}
        />
      ) : null}

      {/* ---------------- dialogs ---------------- */}
      {dialog ? (
        <div className={s.scrim} onMouseDown={(e) => e.target === e.currentTarget && setDialog(null)}>
          <div
            className={s.dialog}
            role="alertdialog"
            aria-modal="true"
            aria-label={dialog.title}
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
                e.preventDefault();
                [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button")].at(-1)?.click();
                return;
              }
              if (e.key !== "Tab") return;
              const buttons = [...e.currentTarget.querySelectorAll<HTMLElement>("input, button")];
              if (buttons.length === 0) return;
              const at = buttons.indexOf(document.activeElement as HTMLElement);
              e.preventDefault();
              const next = e.shiftKey ? (at <= 0 ? buttons.length - 1 : at - 1) : (at + 1) % buttons.length;
              buttons[next].focus();
            }}
          >
            <header className={s.dialogHead}>
              <h2>{dialog.title}</h2>
              <button type="button" className={s.iconBtn} onClick={() => setDialog(null)} title="Close (Esc)" aria-label="Close">
                <I.Close />
              </button>
            </header>
            <div className={s.dialogBody}>{dialog.body}</div>
            <div className={s.dialogActions}>
              {dialog.actions.map((a, i) => (
                <button
                  key={a.label}
                  type="button"
                  autoFocus={i === 0 && !dialog.field}
                  className={`${s.btn} ${a.tone === "red" ? s.btnRed : a.tone === "quiet" ? s.btnQuiet : ""}`}
                  onClick={() => {
                    setDialog(null);
                    a.run?.();
                  }}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- pieces

/** Every shortcut, for those who'd rather not reach for the mouse (?). */
function KeysSheet({ onClose }: { onClose: () => void }) {
  const mod = useModKey();
  const rows: [string, React.ReactNode[]][] = [
    ["Finding", []],
    [`${mod} K`, ["Go to anything: a place, a player, a clan"]],
    [`Enter · Shift Enter · ${mod} Enter`, ["…open it as a page · in a pane of its own · in a new tab"]],
    ["?", ["This list"]],
    ["Opening", []],
    ["Click", ["A page beside the one you clicked. A link to the same kind of place (another quest) moves that page on"]],
    ["Shift-click", ["A pane of its own"]],
    ["Middle-click a link", ["A page behind, not shown yet"]],
    [`${mod}-click`, ["A new tab"]],
    ["Right-click", ["Every choice: a page, behind, instead of this one, a pane beside or below, a new tab, copy the link"]],
    ["Pages", []],
    ["Click a page’s tab · ← →", ["Show it · the page beside it"]],
    ["✕ · middle-click · Delete", ["Close it; Undo brings it back"]],
    ["Drag a page’s tab", ["To a pane’s edge for a pane of its own, onto a pane to add it there"]],
    ["Browser Back · Forward", ["Step through the places you opened, in whichever page they are"]],
    ["Panes", []],
    ["Double-click a pane’s bar", ["It fills the tab; again to restore"]],
    ["Right-click ◀ or ▶", ["Every step that pane has been"]],
    ["Double-click a divider", ["The panes beside it even out"]],
    ["Arrow keys on a divider", ["Resize; Enter evens out"]],
    ["Tabs", []],
    ["Double-click · F2", ["Rename"]],
    ["Right-click a tab", ["Duplicate, close others, close to the right, reopen a closed tab"]],
    ["Escape", ["Closes the window on top (a menu, a box, Settings, this sheet), and only that"]],
  ];
  return (
    <div className={sb.goScrim} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={sb.goBox} role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <div className={sb.keysHead}>
          Shortcuts
          <button type="button" className={s.iconBtn} aria-label="Close" autoFocus onClick={onClose}>
            <I.Close />
          </button>
        </div>
        <dl className={sb.keys}>
          {rows.map(([key, what]) =>
            what.length === 0 ? (
              <dt key={key} className={sb.keysGroup}>
                {key}
              </dt>
            ) : (
              <Fragment key={key}>
                <dt>
                  {key.split(" · ").map((k, i) => (
                    <Fragment key={k}>
                      {i ? " · " : null}
                      <kbd>{k}</kbd>
                    </Fragment>
                  ))}
                </dt>
                <dd>{what}</dd>
              </Fragment>
            ),
          )}
        </dl>
      </div>
    </div>
  );
}

type MenuItemProps = {
  icon?: string | React.ReactNode;
  label: React.ReactNode;
  hint?: React.ReactNode;
  onClick: () => void;
  /** A tool whose spot to draw while this item is pointed at. */
  preview?: ToolId;
  onPreview?: (on: boolean) => void;
  disabled?: boolean;
  tone?: "red";
};

function MenuItem({ icon, label, hint, onClick, onPreview, disabled, tone }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      className={`${s.menuI} ${tone === "red" ? s.menuRed : ""}`}
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={onPreview ? () => onPreview(true) : undefined}
      onMouseLeave={onPreview ? () => onPreview(false) : undefined}
      onFocus={onPreview ? () => onPreview(true) : undefined}
      onBlur={onPreview ? () => onPreview(false) : undefined}
    >
      <span className={s.menuIcon}>{typeof icon === "string" ? <img src={icon} alt="" /> : icon}</span>
      <span className={s.menuL}>{label}</span>
      {hint ? <span className={s.menuR}>{hint}</span> : null}
    </button>
  );
}

function Pane({
  leafId,
  label,
  header,
  headerProps,
  children,
  flash,
  page = false,
  offPhone = false,
  filling = false,
  address = null,
}: {
  leafId: string;
  label: string;
  header: React.ReactNode;
  headerProps: { "data-open"?: boolean; onPointerDown: (e: React.PointerEvent) => void; onContextMenu: (e: React.MouseEvent) => void; onDoubleClick: (e: React.MouseEvent) => void };
  children: React.ReactNode;
  flash: Flash | null;
  page?: boolean;
  /** A phone shows another pane: this one stays mounted, undrawn. */
  offPhone?: boolean;
  /** Laid over the whole tab, the other panes undrawn under it. */
  filling?: boolean;
  /** The place a native view shows: its scroll is kept for coming back to it. */
  address?: string | null;
}) {
  const ref = useRef<HTMLElement>(null);
  useKeepScroll(ref, leafId, address);
  const seq = flash?.seq ?? 0;
  const quiet = flash?.quiet ?? false;
  useEffect(() => {
    const el = ref.current;
    if (!el || !seq) return;
    el.classList.remove(s.flash, s.flashQuiet);
    void el.offsetWidth;
    el.classList.add(quiet ? s.flashQuiet : s.flash);
  }, [seq, quiet]);
  return (
    // Off a phone's one shown pane it stays mounted, only undrawn: a page keeps
    // its place and the chat its connection.
    <section className={`${s.pane} ${page ? s.panePage : ""}`} ref={ref} aria-label={label} data-leaf={leafId} data-max={filling || undefined} hidden={offPhone || undefined}>
      <header className={s.ph} title="Drag to move · double-click to fill the tab · right-click for more" {...headerProps}>
        {header}
      </header>
      {children}
      {flash && !flash.quiet && flash.label ? (
        <span className={s.flashTag} key={flash.seq} aria-hidden>
          {flash.label}
        </span>
      ) : null}
    </section>
  );
}

function TabIcon({ tab, hasGame }: { tab: Tab; hasGame: boolean }) {
  const first = leaves(tab.root).find((l) => l.content !== "empty");
  return (
    <span className={s.tabIcon} aria-hidden>
      {leafHolding(tab.root, "game") ? (
        <img src="/play/img/appicon.png" alt="" />
      ) : first ? (
        <img src={iconFor(first.content as ToolId)} alt="" />
      ) : (
        <I.PaneIcon size={16} />
      )}
      {hasGame ? <span className={s.gameDot} /> : null}
    </span>
  );
}

function TabButton({
  tab,
  active,
  menuOpen,
  hasGame,
  only,
  renaming,
  onSelect,
  onClose,
  onMenu,
  onRename,
  onStartRename,
}: {
  tab: Tab;
  active: boolean;
  menuOpen: boolean;
  hasGame: boolean;
  only: boolean;
  renaming: boolean;
  onSelect: () => void;
  onClose: () => void;
  onMenu: (x: number) => void;
  onRename: (name: string) => void;
  onStartRename: () => void;
}) {
  return (
    <div
      className={`${s.tab} ${hasGame ? s.tabGame : ""}`}
      role="tab"
      aria-selected={active}
      data-open={menuOpen || undefined}
      tabIndex={0}
      title={`${tab.name}${hasGame ? " (your game is here)" : ""}. Double-click to rename; right-click for more.`}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (renaming) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
        if (e.key === "F2") onStartRename();
        if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
          e.preventDefault();
          onMenu(e.currentTarget.getBoundingClientRect().left + 20);
        }
      }}
      onDoubleClick={onStartRename}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu(e.clientX);
      }}
      data-menu-trigger
    >
      <TabIcon tab={tab} hasGame={hasGame} />
      {renaming ? (
        <input
          className={s.tabRename}
          autoFocus
          aria-label="Tab name"
          defaultValue={tab.name}
          onFocus={(e) => e.currentTarget.select()}
          maxLength={24}
          onClick={(e) => e.stopPropagation()}
          onBlur={(e) => onRename(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onRename(e.currentTarget.value);
            if (e.key === "Escape") {
              e.preventDefault();
              onRename(tab.name);
            }
          }}
        />
      ) : (
        <span className={s.tabName}>{tab.name}</span>
      )}
      <button
        type="button"
        className={s.tabX}
        aria-label={`Close the ${tab.name} tab${hasGame ? " (asks first: your game is in it)" : ""}`}
        title={only ? "Your only tab: make another with + to close this one" : hasGame ? "Close tab (asks first: your game is in it)" : "Close tab"}
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
      >
        <I.Close size={16} />
      </button>
    </div>
  );
}

type TabMenuProps = {
  tab: Tab | null;
  x: number;
  hasGame: boolean;
  /** It is the rightmost tab: nothing to its right. */
  last: boolean;
  only: boolean;
  /** The last closed tab's name, to reopen; null when none was. */
  closed: string | null;
  onNew: () => void;
  onDuplicate: () => void;
  onRename: () => void;
  onSave: () => void;
  onCloseOthers: () => void;
  onCloseRight: () => void;
  onReopen: () => void;
  onClose: () => void;
};

function TabMenu({ tab, x, hasGame, last, only, closed, onNew, onDuplicate, onRename, onSave, onCloseOthers, onCloseRight, onReopen, onClose }: TabMenuProps) {
  if (!tab) return null;
  return (
    <div className={s.menu} data-menu role="menu" style={{ left: x, top: 40, minWidth: 250 }}>
      <div className={s.menuH}>{tab.name}</div>
      <MenuItem icon={<I.Plus />} label="New tab" hint="the Square" onClick={onNew} />
      <MenuItem icon={<I.ToNewTab />} label="Duplicate" hint={hasGame ? "the game stays here" : undefined} onClick={onDuplicate} />
      <MenuItem icon={<I.Pencil />} label="Rename" hint="F2" onClick={onRename} />
      <MenuItem icon={<I.Bookmark />} label="Save as a layout" hint={<>under&nbsp;<I.Plus size={14} /></>} onClick={onSave} />
      <div className={s.menuS} />
      <MenuItem icon={<I.CloseLine />} label="Close tab" hint={hasGame ? "asks first: game" : undefined} onClick={onClose} />
      <MenuItem icon={<I.CloseLine />} label="Close other tabs" hint="not the game’s" disabled={only} onClick={onCloseOthers} />
      <MenuItem icon={<I.CloseLine />} label="Close tabs to the right" disabled={last} onClick={onCloseRight} />
      <MenuItem icon={<I.Undo />} label="Reopen closed tab" hint={closed ?? undefined} disabled={closed === null} onClick={onReopen} />
    </div>
  );
}

/** A tiny drawing of a layout, the same shape the tab would take. */
function Mini({ spec }: { spec: Spec }) {
  return (
    <span className={s.mini} aria-hidden>
      <MiniNode spec={spec} />
    </span>
  );
}

function MiniNode({ spec }: { spec: Spec }) {
  if (typeof spec === "string") return <i className={spec === "game" ? s.miniGame : spec === "empty" ? s.miniNone : ""} />;
  if ("pages" in spec) return <i />;
  return (
    <span className={spec.axis === "x" ? s.miniX : s.miniY}>
      {spec.children.map(([child, share], i) => (
        <span key={i} className={s.miniCell} style={{ flex: `${share} 1 0px` }}>
          <MiniNode spec={child} />
        </span>
      ))}
    </span>
  );
}

function beep() {
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ac = new AudioCtx();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "square";
    osc.frequency.value = 660;
    gain.gain.value = 0.05;
    osc.connect(gain).connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + 0.25);
    osc.onended = () => void ac.close();
  } catch {
    /* no sound: the note still says it */
  }
}
