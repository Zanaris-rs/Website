"use client";

/* eslint-disable @next/next/no-img-element --
   Kit sprites and chatheads: pixel art at its exact size, a few hundred bytes
   each. `next/image` would re-encode and lazy-load them for nothing; the
   site’s own exemption (components/site/Tile.tsx) is for the same reason. */

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import ChatheadFace from "@/components/game/ChatheadFace";
import { displayName } from "@/lib/hiscores/format";
import type { PlayAccount } from "@/lib/play/account";
import { watchLogWrites } from "@/lib/play/log-writes";
import { installRefreshGuard } from "@/lib/play/refresh-guard";
import { ARRIVAL_KEY, type ArrivalStep, arrivalAfter, arrivalStep } from "@/lib/play/arrival";
import {
  LAYOUTS,
  STORAGE_KEY,
  type DragSource,
  type Placement,
  type SavedLayout,
  type Size,
  type Spec,
  type State,
  type Stored,
  type Tab,
  activeTab,
  canCloseTab,
  canDrop,
  closedFrom,
  fitGame,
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
  isPlace,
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
  whereOpens,
} from "@/lib/play/layout";
import { BAR_GROUPS, BAR_TOOLS, ICON_ONLY, barLabel, pageTool, toolName, type ToolId } from "@/lib/play/tools";
import { addressOfTool, historyUrl, linkTarget, nameOfView, normaliseAddress, pushTrail, toolForAddress, trailAt, viewOf, type Trail as ViewTrail, type ViewKind } from "@/lib/play/views";
import { SEAM, type Content, type Leaf, type Node, type Split, type Zone, findLeaf, leafHolding, leaves, parentOf, rectsOf, zoneAt } from "@/lib/play/tree";
import { KIT_RELEASES_URL } from "@/lib/site";
import { clientUrl, type WorldEntry } from "@/lib/worlds";

import * as I from "./Glyphs";
import { iconFor } from "./icons";
import Arrival from "./Arrival";
import LoginMenu from "./LoginMenu";
import PagePane, { type Trail } from "./PagePane";
import ClansView from "./views/ClansView";
import ClanView from "./views/ClanView";
import CommunityView from "./views/CommunityView";
import HiscoresView from "./views/HiscoresView";
import LogPaneView from "./views/LogPaneView";
import LogsView from "./views/LogsView";
import RecordsView from "./views/RecordsView";
import NativeView, { type ViewCtx } from "./views/NativeView";
import { AccountPane, MessagesPane, OwnerPane, SignInView } from "./views/PersonalView";
import {
  ChatPane,
  HelpOverlay,
  RulesOverlay,
  NewsPane,
  SettingsPane,
  TimersPane,
  WorldsPane,
  YouPane,
  pathFor,
  type NewsItem,
  type PlayCtx,
  type Settings,
} from "./tools";
import { type ChatMode, useChat } from "./useChat";
import { type Timer, useTimers } from "./useTimers";
import s from "./Play.module.css";

/**
 * `/play`: Zanaris Kit’s window, in a browser.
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
 * 2. Nothing replaces anything. Opening, dropping and splitting add a pane;
 *    a drop in a pane’s middle swaps two panes, never covers one.
 * 3. Every action shows where it went: the bar draws the spot before the
 *    click, a drag draws the drop, and the pane flashes after.
 */

type Props = {
  account: PlayAccount | null;
  worlds: readonly WorldEntry[];
  news: readonly NewsItem[];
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
  | { kind: "tool"; tool: ToolId; x: number; y: number }
  | { kind: "link"; address: string; x: number; y: number }
  | { kind: "phoneTools" };

type Action = { label: string; tone?: "red" | "quiet"; run?: () => void };
type Dialog = { title: string; body: React.ReactNode; actions: Action[]; /** The body has a field to type in, which takes focus. */ field?: boolean };
type Note = { id: number; text: React.ReactNode; tone: "ok" | "bad"; undo?: () => void };
type Box = { left: number; top: number; width: number; height: number };
/** A dashed box over the panes: where something would open, or land. */
type Ghost = { box: Box; label: string; tone: "open" | "here" | "no" };
type Flash = { leafId: string; label: string; seq: number };
/** A pane beside another, found from where they are drawn: what "Swap with" offers, for those not dragging. */
type Neighbour = { side: "left" | "right" | "above" | "below"; leafId: string };

const SETTINGS_KEY = "zanaris.play.settings.v1";
/** An invite from the address, kept for this browser tab until it is used, so a reload keeps it. */
const INVITE_KEY = "zanaris.play.invite";
const INVITE_FORMAT = /^[A-Za-z0-9_-]{6,64}$/;
/** How far a press moves before it is a drag rather than a click: the kit’s figure. */
const DRAG_START = 4;

let noteId = 0;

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

/** Below this width the app shows one pane at a time. */
const PHONE_QUERY = "(max-width: 719.98px)";
const isPhoneNow = () => typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches;
function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export default function PlayApp(props: Props) {
  const [stored, setStored] = useState<Stored>(() => ({ state: initialState(), saved: [] }));
  const [ready, setReady] = useState(false);
  const [nested, setNested] = useState(false);
  const [account, setAccount] = useState(props.account);
  const [invite, setInvite] = useState(props.invite);
  const [settings, setSettingsState] = useState<Settings>(() => ({ world: props.worlds[0]?.id ?? 1, nick: "", sound: true }));
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  /** A sheet over the window, for reading: how it works, or the rules. */
  const [sheet, setSheet] = useState<"help" | "rules" | null>(null);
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
  const flashOn = useCallback((leafId: string | null | undefined, label: string) => {
    if (!leafId) return;
    setFlash((f) => ({ leafId, label, seq: (f?.seq ?? 0) + 1 }));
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
    setStored({ ...restored, state: withTitles(restored.state) });
    const where = gameTabOf(restored.state);
    if (where && where.id !== restored.state.active) {
      setNote({ id: ++noteId, tone: "ok", text: <>The game is starting at its login screen in the <b>{where.name}</b> tab (the green dot).</> });
    }
    try {
      const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<Settings> | null;
      if (raw && typeof raw === "object") {
        setSettingsState((cur) => ({
          world: typeof raw.world === "number" && props.worlds.some((w) => w.id === raw.world) ? raw.world : cur.world,
          nick: typeof raw.nick === "string" ? raw.nick.slice(0, 30) : cur.nick,
          sound: typeof raw.sound === "boolean" ? raw.sound : cur.sound,
        }));
      }
    } catch {
      /* first visit, or something unreadable: keep the defaults */
    }
    setReady(true);
  }, [props.worlds, props.invite]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (ready) localStorage.setItem(STORAGE_KEY, store(stored));
  }, [ready, stored]);

  useEffect(() => {
    if (ready) localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [ready, settings]);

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
        setState((st) => fitGame(st, { width: r.width, height: r.height }));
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
  const menuKey = menu ? `${menu.kind}:${"leafId" in menu ? menu.leafId : "tool" in menu ? menu.tool : "id" in menu ? menu.id : ""}` : null;
  useEffect(() => {
    if (!menuKey) {
      if (menuOpener.current && document.activeElement === document.body) menuOpener.current.focus();
      menuOpener.current = null;
      return;
    }
    if (!menuOpener.current && document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      menuOpener.current = document.activeElement;
    }
    const first = document.querySelector<HTMLElement>("[data-menu] [role=menuitem]:not(:disabled), [data-menu] input");
    first?.focus({ preventScroll: true });
  }, [menuKey]);

  // A menu is placed where it was asked for, then kept inside the window: a pane low on
  // the screen opens its menu upward rather than off the bottom.
  useLayoutEffect(() => {
    if (!menuKey) return;
    for (const el of document.querySelectorAll<HTMLElement>("[data-menu][role=menu]")) {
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
      if (e.key !== "Escape") return;
      if (dialog) setDialog(null);
      else if (menu) {
        setMenu(null);
        menuOpener.current?.focus();
        menuOpener.current = null;
      } else if (sheet) setSheet(null);
      else if (renaming) setRenaming(null);
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-menu]") && !target?.closest("[data-menu-trigger]")) setMenu(null);
    };
    const onBlur = () => {
      if (document.activeElement instanceof HTMLIFrameElement) setMenu(null);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("blur", onBlur);
    };
  }, [dialog, menu, sheet, renaming]);

  // ---- chat and timers live here so a pane closing never drops them

  const chat = useChat(props.chatMode);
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

  const world = props.worlds.find((w) => w.id === settings.world) ?? props.worlds[0] ?? null;
  const gameSrc = useMemo(() => {
    if (props.gameUrl) return `${props.gameUrl}${props.gameUrl.includes("?") ? "&" : "?"}world=${world?.id ?? 1}`;
    return world ? clientUrl(world.url, true) : null;
  }, [props.gameUrl, world]);
  const gameHosts = useMemo(() => {
    const hosts: string[] = [];
    for (const w of props.worlds) {
      try {
        hosts.push(new URL(w.url).host);
      } catch {
        /* a malformed entry is no host */
      }
    }
    return hosts;
  }, [props.worlds]);

  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const [rect, setRect] = useState<Box | null>(null);

  const measure = useCallback(() => {
    const app = appRef.current;
    if (!app || !slot) return;
    const a = app.getBoundingClientRect();
    const r = slot.getBoundingClientRect();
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

  const gameVisible =
    gameTab !== null && gameTab.id === state.active && slot !== null && rect !== null && (!phone || phoneLeaf?.content === "game");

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
        case "full":
          return "no room in this window";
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

  /** The dashed box for a tool in the bar: the spot `whereOpens` names, drawn before the click. */
  const ghostFor = useCallback(
    (tool: ToolId, st: State): Ghost | null => {
      const p = whereOpens(st, tool, sizeNow());
      const name = nameOf(tool);
      const root = rootRef.current?.getBoundingClientRect();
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
        case "column": {
          // Worked out on the tree, then drawn: the box is where it will really be.
          if (!root) return null;
          const address = addressOfTool(tool);
          const r = address !== null && isPlace(tool) ? openAddress(st, address, sizeNow()) : openTool(st, tool, sizeNow());
          const at = r.leafId ? rectsOf(activeTab(r.state).root, { x: root.left, y: root.top, width: root.width, height: root.height }).get(r.leafId) : undefined;
          return at ? { box: boxOf(new DOMRect(at.x, at.y, at.width, at.height)), label: `${name} opens here`, tone: "open" } : null;
        }
        case "full":
          return root ? { box: boxOf(root), label: `No room for ${name}: the window is too small for another pane`, tone: "no" } : null;
      }
    },
    [sizeNow, nameOf, leafRect, boxOf],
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
   * Opens an address as a pane: a bar tool with a view, and every link inside
   * a native view. One pane of each kind, so a second log replaces the open
   * one and that pane's back arrow returns to it. Works from the latest state,
   * so two calls in one event (a search that opens a log) both land.
   */
  const openAt = useCallback(
    (address: string, opts: { another?: boolean; into?: string; history?: boolean } = {}) => {
      setMenu(null);
      const before = stateRef.current;
      const r = openAddress(before, address, sizeNow(), opts);
      if (r.placement.kind === "full") {
        say(<>No room for <b>{nameOf(toolForAddress(address))}</b>: the window is too small for another pane. Close one, or right-click it in the bar to open it in a new tab.</>, "bad");
        return;
      }
      const leafId = r.leafId;
      if (r.placement.kind === "fill" && leafId) {
        const was = findLeaf(activeTab(before).root, leafId)?.content;
        const from = was && was !== "empty" && was !== "game" ? addressOfTool(was) : null;
        const to = addressOfTool(toolForAddress(address));
        if (from && to && from !== to) setViewTrails((t) => ({ ...t, [leafId]: pushTrail(t[leafId], from, to) }));
      }
      stateRef.current = r.state;
      setState(r.state);
      flashOn(leafId, r.placement.kind === "already" ? "Already open" : "Opened here");
      if (opts.history !== false) showAddress(addressOfTool(toolForAddress(address)) ?? address, "push");
    },
    [setState, flashOn, say, sizeNow, nameOf, showAddress],
  );

  /** A framed page's link to a place the app draws: opened in its own pane. */
  const openViewFromPage = useCallback(
    (path: string): boolean => {
      const target = linkTarget(path, "/", window.location.origin);
      if (target.kind !== "pane") return false;
      openAt(target.address);
      return true;
    },
    [openAt],
  );

  /** A native pane shows `address` instead, keeping its place on its own trail. */
  const replaceHere = useCallback(
    (leafId: string, address: string) => {
      const before = stateRef.current;
      const next = replaceContent(before, leafId, toolForAddress(address));
      if (next === before) return;
      const was = findLeaf(activeTab(before).root, leafId)?.content;
      const from = was && was !== "empty" && was !== "game" ? addressOfTool(was) : null;
      setViewTrails((ts) => {
        const t = ts[leafId];
        if (!t || t.stack[t.at] !== from) return ts;
        // In the form the pane's content gives back, so `trailAt` still knows it.
        const shown = addressOfTool(toolForAddress(address)) ?? address;
        return { ...ts, [leafId]: { stack: t.stack.map((a, i) => (i === t.at ? shown : a)), at: t.at } };
      });
      stateRef.current = next;
      setState(next);
      showAddress(addressOfTool(toolForAddress(address)) ?? address, "replace");
    },
    [setState, showAddress],
  );

  /** A native pane's back (-1) or forward (+1). */
  const stepTrail = useCallback(
    (leafId: string, delta: number) => {
      const shown = findLeaf(activeTab(stateRef.current).root, leafId)?.content;
      const t = trailAt(viewTrails[leafId], shown && shown !== "game" && shown !== "empty" ? addressOfTool(shown) : null);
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
      setViewTrails((ts) => ({ ...ts, [leafId]: { ...t, at } }));
      showAddress(t.stack[at], "replace");
    },
    [viewTrails, setState, flashOn, showAddress],
  );

  const open = useCallback(
    (tool: ToolId, opts: { history?: boolean } = {}) => {
      setMenu(null);
      // A click ends the preview of where it would open: the pane is there
      // now, and its flash says so. Pointing at the tool again shows it anew.
      setHoverTool(null);
      // The rules are for reading: they open over the window, never in a pane.
      if (tool === "page:/rules") {
        setSheet("rules");
        return;
      }
      const address = addressOfTool(tool);
      // A place opens where places open: the tab's reading pane.
      if (address !== null && isPlace(tool)) {
        openAt(address, opts);
        return;
      }
      const r = openTool(stateRef.current, tool, sizeNow());
      if (r.placement.kind === "full") {
        say(<>No room for <b>{nameOf(tool)}</b>: the window is too small for another pane. Close one, or right-click it in the bar to open it in a new tab.</>, "bad");
        return;
      }
      stateRef.current = r.state;
      setState(r.state);
      flashOn(r.leafId, r.placement.kind === "already" ? "Already open" : "Opened here");
      if (address !== null && opts.history !== false) showAddress(address, "push");
    },
    [setState, flashOn, say, sizeNow, nameOf, openAt, showAddress],
  );

  /**
   * Opens any address on the site: the place a link or the address bar
   * names. A native place in its pane, any other page framed; the few pages
   * that are part of the window (logging in, the invite box, the rules) open
   * as that part.
   */
  const openPlace = useCallback(
    (address: string, opts: { history?: boolean } = {}) => {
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
      open(tool, opts);
    },
    [open, say],
  );

  // Next's router refreshing this document asks for /play, never for the
  // site page the address bar names (lib/play/refresh-guard.ts).
  useEffect(() => installRefreshGuard(), []);

  // A log saved anywhere in the app (Edit your log, a reply) is read again
  // wherever a log is open, so what you see is what visitors see.
  const [logStamp, setLogStamp] = useState(0);
  useEffect(() => watchLogWrites(() => setLogStamp((n) => n + 1)), []);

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
      if (typeof at === "string") openPlace(at, { history: false });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [openPlace]);

  const ask = useCallback((d: Dialog) => {
    setMenu(null);
    setDialog(d);
  }, []);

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

  const closeThis = useCallback(
    (leafId: string) => {
      setMenu(null);
      const target = findLeaf(tab.root, leafId);
      if (!target || target.content === "game") return;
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
    [tab.root, state, setState, say, nameOf, sizeNow, flashOn],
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
      const to = props.worlds.find((w) => w.id === id);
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
    [props.worlds, settings.world, gameRunning, setSettings, ask, say, world],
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
            setState(gameLeaf(stateRef.current) ? fitGame(fresh, sizeNow()) : closeGame(fresh));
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
        ? props.worlds.find((w) => {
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
    [gameTab, game, setState, flashOn, say, props.worlds, settings.world, switchWorld],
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
    (x: number, y: number, source: DragSource, label: string): { leafId: string; zone: Zone; ghost: Ghost | null } | null => {
      const els = rootRef.current?.querySelectorAll<HTMLElement>("[data-leaf]") ?? [];
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
        const leafId = el.dataset.leaf!;
        const zone = zoneAt({ x: r.left, y: r.top, width: r.width, height: r.height }, x, y);
        const st = stateRef.current;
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
    (e: React.PointerEvent, source: DragSource, label: string, icon: string | null) => {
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
        target = hitTest(ev.clientX, ev.clientY, source, label);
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
        const result = dropOn(stateRef.current, source, target.leafId, target.zone);
        if (!result.leafId) return;
        setState(result.state);
        const opened = "tool" in source && !leafHolding(activeTab(stateRef.current).root, source.tool);
        flashOn(result.leafId, target.zone === "centre" && "leafId" in source ? "Swapped" : opened ? "Opened here" : "Moved here");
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
    [hitTest, setState, flashOn],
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

  const ctx: PlayCtx = {
    say: (text: React.ReactNode) => say(text),
    hint: (tool: ToolId) => placementWords(whereOpens(state, tool, size)),
    account,
    invite,
    gameTabName: gameTab?.name ?? null,
    open,
    openLogin: () => setMenu({ kind: "login" }),
    openHelp: () => setSheet("help"),
    openRules: () => setSheet("rules"),
    signOut,
    worlds: props.worlds,
    world: world?.id ?? 1,
    gameRunning,
    switchWorld,
    news: props.news,
    chat,
    timers,
    settings,
    setSettings,
    resetLayout,
  };

  // ---- drawing

  if (nested) {
    return (
      <div className={`${s.app} ${s.nested}`}>
        <div className={s.col} style={{ alignItems: "center" }}>
          <h2 className={s.h3}>This window is already open</h2>
          <p className={s.p}>Zanaris is open around this pane, so it won’t open a second game inside itself.</p>
        </div>
      </div>
    );
  }

  // A drag's drop wins over the bar's preview; a menu opening hides the preview it came from.
  const shown = dragging ? ghost : menu?.kind === "tool" ? null : hoverGhost;
  const chatUnread = chatHere ? 0 : Object.values(chat.unread).reduce((a, b) => a + b, 0);
  const logTool = account ? (`page:/adventurer/${account.username}` as ToolId) : null;

  function previewOf(tool: ToolId) {
    return (on: boolean) => setHoverTool((t) => (on ? tool : t === tool ? null : t));
  }

  function previewProps(tool: ToolId) {
    return {
      onMouseEnter: () => setHoverTool(tool),
      onMouseLeave: () => setHoverTool((t) => (t === tool ? null : t)),
      onFocus: () => setHoverTool(tool),
      onBlur: () => setHoverTool((t) => (t === tool ? null : t)),
    };
  }

  /** What a native view in `leafId`, showing `address`, may ask of the window. */
  function viewCtxFor(leafId: string, address: string): ViewCtx {
    return {
      address,
      account,
      stamp: viewOf(address)?.kind === "log" ? logStamp : undefined,
      open: (to, opts) => openAt(to, { ...opts, into: leafId }),
      replace: (to) => replaceHere(leafId, to),
      openPage: (to) => {
        if (to === "/play" || to.startsWith("/play/") || to.startsWith("/play?")) {
          showGame();
          return;
        }
        openPlace(to);
      },
      linkMenu: (to, x, y) => setMenu({ kind: "link", address: to, x, y }),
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
      case "news":
        return <NewsPane ctx={ctx} />;
      case "settings":
        return <div className={s.pb}><SettingsPane ctx={ctx} /></div>;
      case "map":
        // Just the map, as large as the pane allows: no page bar, no instructions.
        return <iframe className={s.mapFrame} src="/worldmap/full" title="World map" />;
      default: {
        const path = pathFor(tool);
        if (!path) return <div className={s.pb}>Nothing to show.</div>;
        return (
          <PagePane
            // A pane that is given another page (a second log replacing the
            // first) is a new frame, and the old page's trail is not its own.
            key={path}
            start={path}
            saved={trails.get(leafId)?.stack[0] === path ? trails.get(leafId) : undefined}
            gameHosts={gameHosts}
            onTrail={(t) => {
              // A framed page that moved on is the place the bar shows, so
              // copying the address shares it. Its first report is not a move.
              const was = trails.get(leafId);
              trails.set(leafId, t);
              const now = t.stack[t.at];
              if (was && now !== undefined && was.stack[was.at] !== now) showAddress(now, "replace");
            }}
            onLoaded={refreshSoon}
            onGameLink={showGame}
            onView={openViewFromPage}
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
    };

    if (c === "game") {
      return (
        <Pane leafId={leaf.id} label="Game" flash={lit} offPhone={phoneLeaf !== null && phoneLeaf.id !== leaf.id} header={
          <>
            <span className={s.grip} aria-hidden><I.Grip /></span>
            <img src="/play/img/appicon.png" alt="" />
            <span className={s.pn}>Game</span>
            <span className={s.pm}>{world ? `${world.name} · ${world.region}` : "No world"}</span>
            {rect && (rect.width < 765 || rect.height < 525) ? (
              <span className={s.cropped} title="The game draws at 765×503, so part of it is cut off here. Make this pane bigger, or choose Auto Sizing under the game to shrink it to fit.">
                cropped
              </span>
            ) : null}
            <span className={s.psp} />
            <button type="button" className={s.iconBtn} onClick={() => open("worlds")} title="Worlds: see them and switch" aria-label="Worlds">
              <img src={iconFor("worlds")} alt="" />
            </button>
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
        <Pane leafId={leaf.id} label="Empty pane" flash={lit} offPhone={phoneLeaf !== null && phoneLeaf.id !== leaf.id} header={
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
    // The reading pane steps back through every place it showed, framed ones too.
    const trail = native || leaf.reader ? trailAt(viewTrails[leaf.id], address) : null;
    const before = trail && trail.at > 0 ? nameOf(toolForAddress(trail.stack[trail.at - 1])) : null;
    const after = trail && trail.at < trail.stack.length - 1 ? nameOf(toolForAddress(trail.stack[trail.at + 1])) : null;
    return (
      <Pane leafId={leaf.id} label={name} flash={lit} offPhone={phoneLeaf !== null && phoneLeaf.id !== leaf.id} page={pathFor(c) !== null && !native} header={
        <>
          <span className={s.grip} aria-hidden><I.Grip /></span>
          {leaf.reader ? (
            <span className={s.readerMark} title="Reading pane: what you open from the other panes shows here" aria-label="Reading pane">
              <I.OpenBook size={16} />
            </span>
          ) : null}
          <img src={iconFor(c)} alt="" />
          <span className={s.pn}>{name}</span>
          {c === "you" && account ? <span className={s.pm}>{displayName(account.username)}</span> : null}
          {view?.kind === "log" && view.key ? <span className={s.pm}>{displayName(view.key)}</span> : null}
          {view?.kind === "log" && view.key && account && view.key === account.username ? (
            <span className={s.paneYou} title="Your own log, as anyone who opens it sees it">you · as visitors see it</span>
          ) : null}
          {view?.kind === "owner" ? <span className={s.pm}>{OWNER_PAGE_NAMES[view.key ?? ""] ?? ""}</span> : null}
          <span className={s.psp} />
          {view?.kind === "log" && view.key && account && view.key === account.username ? (
            <button type="button" className={s.paneTextBtn} title="Change what your log shows, in Edit your log" onClick={() => openAt("/account/adventurer-log/character")}>
              Edit
            </button>
          ) : null}
          {trail ? (
            <>
              <button type="button" className={s.iconBtn} disabled={trail.at === 0} title={before ? `Back to ${before}, in this pane` : "Back, in this pane only"} aria-label={`Back in ${name}`} onClick={() => stepTrail(leaf.id, -1)}>
                <I.NavArrow />
              </button>
              <button type="button" className={s.iconBtn} disabled={trail.at === trail.stack.length - 1} title={after ? `Forward to ${after}, in this pane` : "Forward, in this pane only"} aria-label={`Forward in ${name}`} onClick={() => stepTrail(leaf.id, 1)}>
                <I.NavArrow forward />
              </button>
            </>
          ) : null}
          {paneMenuButton(leaf.id, name)}
          <button type="button" className={s.iconBtn} title={`Close ${name}`} aria-label={`Close ${name}`} onClick={() => closeThis(leaf.id)}>
            <I.Close />
          </button>
        </>
      } headerProps={headerProps}>
        {renderTool(c, leaf.id)}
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

  const hintFor = (tool: ToolId) => placementWords(whereOpens(state, tool, size));
  const toolItem = (tool: ToolId, label?: React.ReactNode) =>
    <MenuItem icon={iconFor(tool)} label={label ?? nameOf(tool)} hint={hintFor(tool)} onClick={() => open(tool)} onPreview={previewOf(tool)} />;
  const clampX = (x: number, width: number) => Math.max(6, Math.min(x, (typeof window === "undefined" ? 1200 : window.innerWidth) - width - 6));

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
        {parent ? <MenuItem icon={<I.EvenOut />} label="Make these even" hint={`${parent.children.length} side by side`} onClick={() => { setMenu(null); setState((st) => evenSplit(st, parent.id)); }} /> : null}
        {target.content !== "game" && target.content !== "empty"
          ? <MenuItem icon={<I.ToNewTab />} label="Move to a new tab" onClick={() => {
                setMenu(null);
                goTo(paneToNewTab(state, m.leafId));
                flashOn(m.leafId, "Moved here");
              }} />
          : null}
        {target.content === "game" ? <MenuItem icon={iconFor("worlds")} label="Switch world…" onClick={() => open("worlds")} /> : null}
        <div className={s.menuS} />
        {target.content === "game"
          ? <MenuItem icon={<I.CloseLine />} label="Close the game…" hint="asks first" tone="red" onClick={() => { setMenu(null); requestCloseGame(); }} />
          : <MenuItem icon={<I.CloseLine />} label="Close" disabled={target.content === "empty" && tab.root.kind === "leaf"} onClick={() => closeThis(m.leafId)} />}
      </div>
    );
  }

  function toolMenu(m: Extract<Menu, { kind: "tool" }>) {
    const openHere = leafHolding(tab.root, m.tool);
    const name = nameOf(m.tool);
    return (
      <div className={s.menu} data-menu role="menu" style={{ position: "fixed", left: clampX(m.x, 260), top: m.y + 4, minWidth: 260 }}>
        <div className={s.menuH}>{name}</div>
        <MenuItem icon={iconFor(m.tool)} label={openHere ? "Show it" : "Open in this tab"} hint={hintFor(m.tool)} onClick={() => open(m.tool)} onPreview={previewOf(m.tool)} />
        <MenuItem icon={<I.ToNewTab />} label="Open in a new tab" onClick={() => { setMenu(null); const next = toolInNewTab(state, m.tool); goTo(next); flashOn(leafHolding(activeTab(next).root, m.tool)?.id, "Opened here"); }} />
        {openHere ? (
          <>
            <div className={s.menuS} />
            <MenuItem icon={<I.CloseLine />} label="Close it here" onClick={() => closeThis(openHere.id)} />
          </>
        ) : null}
        <p className={s.menuNote}>Or drag it from the bar onto a pane’s edge to put it beside that pane.</p>
      </div>
    );
  }

  return (
    <div className={`${s.app} ${phone ? s.phone : ""}`} ref={appRef}>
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
        <span className={s.vsep} />
        <div className={s.toolGroups} role="toolbar" aria-label="Things you can open in this tab">
          {BAR_GROUPS.map((group, g) => (
            <div key={g} className={s.tools} role="group" aria-label={["The community", "Talk and news", "Game helpers"][g]}>
              {group.map((tool) => {
                const p = whereOpens(state, tool, size);
                const lit = p.kind === "already";
                const name = toolName(tool);
                const badge = tool === "timers" && doneTimers ? `${doneTimers} done` : tool === "chat" && chatUnread ? `${chatUnread} new` : "";
                return (
                  <button
                    key={tool}
                    type="button"
                    className={s.tool}
                    data-menu-trigger
                    aria-label={`${name}${badge ? `, ${badge}` : ""}`}
                    aria-pressed={lit}
                    data-open={menu?.kind === "tool" && menu.tool === tool ? true : undefined}
                    title={lit ? `${name}: open in this tab. Click to show it; right-click for more.` : `${name}: opens ${placementWords(p)}. Or drag it onto a pane; right-click for more.`}
                    onClick={() => {
                      if (!justDragged.current) open(tool);
                    }}
                    onPointerDown={(e) => startDrag(e, { tool }, name, iconFor(tool))}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setHoverTool(null);
                      setMenu({ kind: "tool", tool, x: e.clientX, y: e.clientY });
                    }}
                    {...previewProps(tool)}
                  >
                    <img src={iconFor(tool)} alt="" draggable={false} />
                    {ICON_ONLY.has(tool) ? null : <span className={s.toolName}>{barLabel(tool)}</span>}
                    {badge ? <span className={s.badge}>{badge}</span> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        {phone ? (
          <button
            type="button"
            className={`${s.flatBtn} ${s.phoneToolsBtn}`}
            data-menu-trigger
            aria-haspopup="menu"
            aria-expanded={menu?.kind === "phoneTools"}
            onClick={() => setMenu((m) => (m?.kind === "phoneTools" ? null : { kind: "phoneTools" }))}
          >
            Tools
            <I.Caret compact />
          </button>
        ) : null}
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
            <MenuItem icon={<I.Info />} label="How this window works" onClick={() => { setMenu(null); setSheet("help"); }} />
            {toolItem("settings")}
            <MenuItem icon={iconFor("page:/rules")} label="Rules" onClick={() => { setMenu(null); setSheet("rules"); }} />
            <MenuItem icon={<I.Info />} label="About Zanaris" hint="the disclaimer" onClick={() => { setMenu(null); setArrival({ step: "disclaimer", again: true }); }} />
            <div className={s.menuS} />
            <a role="menuitem" className={s.menuI} href={KIT_RELEASES_URL} target="_blank" rel="noopener" onClick={() => setMenu(null)}>
              <span className={s.menuIcon}><I.Desktop /></span>
              <span className={s.menuL}>Get Zanaris Kit for desktop</span>
              <span className={s.menuR} title="Opens in a new browser tab"><I.OpenExternal size={16} /></span>
            </a>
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

        {menu?.kind === "phoneTools" ? (
          <div className={`${s.menu} ${s.phoneToolsMenu}`} data-menu role="menu">
            {BAR_GROUPS.map((group, g) => (
              <Fragment key={g}>
                <div className={s.menuH}>{["The community", "Talk and news", "Game helpers"][g]}</div>
                {group.map((tool) => (
                  <MenuItem key={tool} icon={iconFor(tool)} label={nameOf(tool)} hint={whereOpens(state, tool, size).kind === "already" ? "open" : undefined} onClick={() => open(tool)} />
                ))}
              </Fragment>
            ))}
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
            x={clampX(menu.x - 20, 230)}
            hasGame={menu.id === gameTab?.id}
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
              </div>
            </div>
            <div className={s.menuS} />
            {toolItem("you")}
            {toolItem("page:/messages", <>Messages{account.unread ? <span className={s.new}> · {account.unread} new</span> : null}</>)}
            {logTool ? toolItem(logTool, "Adventurer Log") : null}
            {toolItem("page:/account/records", "Records")}
            {account.invitesEnabled ? toolItem("page:/account/invites", "Invite a friend") : null}
            {toolItem("page:/account", "Account settings")}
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
        <div className={s.root} ref={rootRef}>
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
      {menu?.kind === "tool" ? toolMenu(menu) : null}
      {menu?.kind === "link" ? (
        <div className={s.menu} data-menu role="menu" style={{ position: "fixed", left: clampX(menu.x, 230), top: menu.y + 4, minWidth: 230 }}>
          <div className={s.menuH}>{nameOf(toolForAddress(menu.address))}{viewOf(menu.address)?.kind === "log" ? `: ${displayName(viewOf(menu.address)!.key!)}` : ""}</div>
          <MenuItem icon={iconFor(toolForAddress(menu.address))} label="Open" onClick={() => openAt(menu.address)} />
          <MenuItem icon={<I.SplitIcon />} label="Open in another pane" onClick={() => openAt(menu.address, { another: true })} />
        </div>
      ) : null}

      {/* ---------------- the game: one frame for the life of the page ---------------- */}
      {ready && !arriving && game && gameSrc ? (
        <div
          className={s.gameFrame}
          style={
            rect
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
          <iframe key={gameSrc} src={gameSrc} title="The game" allow="autoplay; fullscreen" tabIndex={gameVisible ? 0 : -1} />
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

/** The kinds of view the app draws itself; every other address frames its page. */
const NATIVE_KINDS: ReadonlySet<ViewKind> = new Set<ViewKind>([
  "community",
  "logs",
  "clans",
  "clan",
  "log",
  "records",
  "hiscores",
  "account",
  "owner",
  "messages",
]);

/** A native view, by kind. */
function NativeBody({ kind, ctx }: { kind: ViewKind; ctx: ViewCtx }) {
  switch (kind) {
    case "community":
      return <NativeView ctx={ctx} render={({ view }) => (view.kind === "community" ? <CommunityView data={view} ctx={ctx} /> : null)} />;
    case "logs":
      return <NativeView ctx={ctx} render={({ view }) => (view.kind === "logs" ? <LogsView data={view} ctx={ctx} /> : null)} />;
    case "clans":
      return <NativeView ctx={ctx} render={({ view }) => (view.kind === "clans" ? <ClansView data={view} /> : null)} />;
    case "log":
      return <NativeView ctx={ctx} render={({ view }) => (view.kind === "log" ? <LogPaneView data={view} /> : null)} />;
    case "clan":
      return <NativeView ctx={ctx} render={({ view }) => (view.kind === "clan" ? <ClanView data={view} /> : null)} />;
    // The boards ask the APIs the site's own tables ask.
    case "records":
      return <RecordsView ctx={ctx} />;
    case "hiscores":
      return <HiscoresView ctx={ctx} />;
    // Your own places: signed out, each says what it is and offers Log in.
    case "account":
    case "owner":
    case "messages":
      return (
        <NativeView
          ctx={ctx}
          render={({ view }) =>
            view.kind === "signin" ? (
              <SignInView what={view.what} ctx={ctx} />
            ) : view.kind === "account" ? (
              <AccountPane data={view} />
            ) : view.kind === "owner" ? (
              <OwnerPane data={view} />
            ) : view.kind === "messages" ? (
              <MessagesPane data={view} />
            ) : null
          }
        />
      );
    default:
      return null;
  }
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
}: {
  leafId: string;
  label: string;
  header: React.ReactNode;
  headerProps: { "data-open"?: boolean; onPointerDown: (e: React.PointerEvent) => void; onContextMenu: (e: React.MouseEvent) => void };
  children: React.ReactNode;
  flash: Flash | null;
  page?: boolean;
  /** A phone shows another pane: this one stays mounted, undrawn. */
  offPhone?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const seq = flash?.seq ?? 0;
  useEffect(() => {
    const el = ref.current;
    if (!el || !seq) return;
    el.classList.remove(s.flash);
    void el.offsetWidth;
    el.classList.add(s.flash);
  }, [seq]);
  return (
    // Off a phone's one shown pane it stays mounted, only undrawn: a page keeps
    // its place and the chat its connection.
    <section className={`${s.pane} ${page ? s.panePage : ""}`} ref={ref} aria-label={label} data-leaf={leafId} hidden={offPhone || undefined}>
      <header className={s.ph} title="Drag to move · right-click for more" {...headerProps}>
        {header}
      </header>
      {children}
      {flash ? (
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
            if (e.key === "Escape") onRename(tab.name);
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

function TabMenu({ tab, x, hasGame, onRename, onSave, onClose }: { tab: Tab | null; x: number; hasGame: boolean; onRename: () => void; onSave: () => void; onClose: () => void }) {
  if (!tab) return null;
  return (
    <div className={s.menu} data-menu role="menu" style={{ left: x, top: 40, minWidth: 230 }}>
      <div className={s.menuH}>{tab.name}</div>
      <button type="button" role="menuitem" className={s.menuI} onClick={onRename}>
        <span className={s.menuIcon}><I.Pencil /></span>
        <span className={s.menuL}>Rename</span>
        <span className={s.menuR}>F2</span>
      </button>
      <button type="button" role="menuitem" className={s.menuI} onClick={onSave}>
        <span className={s.menuIcon}><I.Bookmark /></span>
        <span className={s.menuL}>Save as a layout</span>
        <span className={s.menuR}>appears under&nbsp;<I.Plus size={14} /></span>
      </button>
      <div className={s.menuS} />
      <button type="button" role="menuitem" className={s.menuI} onClick={onClose}>
        <span className={s.menuIcon}><I.CloseLine /></span>
        <span className={s.menuL}>Close tab</span>
        {hasGame ? <span className={s.menuR}>asks first: game</span> : null}
      </button>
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
