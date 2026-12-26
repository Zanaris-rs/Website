"use client";

/* eslint-disable @next/next/no-img-element --
   Kit sprites and chatheads: pixel art at its exact size, a few hundred bytes
   each. `next/image` would re-encode and lazy-load them for nothing; the
   site’s own exemption (components/site/Tile.tsx) is for the same reason. */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import ChatheadFace from "@/components/game/ChatheadFace";
import { displayName } from "@/lib/hiscores/format";
import type { PlayAccount } from "@/lib/play/account";
import { ARRIVAL_KEY, type ArrivalStep, arrivalAfter, arrivalStep } from "@/lib/play/arrival";
import {
  type Box,
  type GameState,
  type Side,
  DOCK_MAX,
  DOCK_MIN,
  DRAWER_W,
  FLOAT_MAX,
  FLOAT_MIN,
  GAME_DEFAULT,
  GAME_EDGE,
  SIDEBAR_ICONS,
  clampBox,
  dropFloat,
  floatRect,
  gameOnAtStart,
  nearEdge,
  readGame,
  widthsFor,
} from "@/lib/play/dock";
import { watchLogWrites } from "@/lib/play/log-writes";
import { installRefreshGuard } from "@/lib/play/refresh-guard";
import { type SidebarEntry, litEntry, modeSwitch, sidebarSections } from "@/lib/play/sidebar";
import { type DrawerTab, FRAME_H, FRAME_W, GAME_HEAD_H, HOME, pageName, placeFrame } from "@/lib/play/stage";
import {
  type PlaceTab,
  type Tabs,
  TAB_MAX,
  activeOf,
  closeTab,
  freshTabs,
  keepTabs,
  moveOn,
  openTab,
  placeOf,
  popTo,
  readTabs,
  recentAfter,
  reorderTab,
  replaceStep,
  stepTrail,
  switchTab,
  tabShowing,
} from "@/lib/play/tabs";
import { type ToolId, toolName } from "@/lib/play/tools";
import { addressOfTool, historyUrl, linkTarget, nameOfView, normaliseAddress, toolForAddress, viewOf } from "@/lib/play/views";
import { KIT_RELEASES_URL } from "@/lib/site";
import { clientUrl, type WorldEntry } from "@/lib/worlds";

import Arrival from "./Arrival";
import * as I from "./Glyphs";
import { iconFor } from "./icons";
import LoginMenu from "./LoginMenu";
import PagePane, { type Trail } from "./PagePane";
import StageSidebar from "./StageSidebar";
import StageTabs from "./StageTabs";
import {
  ChatPane,
  NewsPane,
  RulesOverlay,
  SettingsPane,
  Sheet,
  TimersPane,
  WorldsPane,
  YouPane,
  type NewsItem,
  type PlayCtx,
  type Settings,
} from "./tools";
import { type ChatMode, useChat } from "./useChat";
import { type Timer, useTimers } from "./useTimers";
import NativeBody, { NATIVE_KINDS } from "./views/NativeBody";
import type { ViewCtx } from "./views/NativeView";
import s from "./Play.module.css";
import st from "./Stage.module.css";

/**
 * `/play`, community first: places in tabs, as a browser has them, and the
 * game beside them, where you put it (`lib/play/tabs.ts`, `lib/play/dock.ts`
 * and `lib/play/sidebar.ts` have the rules).
 *
 * - **Tabs.** Each tab is one place (the Community, a log, a clan, a framed
 *   site page) with its own trail and ◀ ▶. A link moves its tab on; ctrl-,
 *   ⌘- or middle-click opens a new tab beside. The sidebar lists every place.
 *   The address bar names the tab shown, and the browser's Back and Forward
 *   walk one line of history across the tabs.
 * - **The game** is one frame for the life of the page, mounted at the root
 *   and laid over a measured slot: its docked column, or the floating
 *   window's picture. Moving between them moves and scales the frame (CSS
 *   `transform`); it is never resized, reparented, remounted or navigated, and
 *   it moves only when the player moves it. Only closing the game and
 *   switching world end it, and each asks first.
 * - **The drawer** holds chat and the kit's small tools. It takes its room
 *   from the page, never from the game.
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

type Menu = { kind: "app" } | { kind: "you" } | { kind: "login" } | { kind: "link"; address: string; tab: string; x: number; y: number };
type Action = { label: string; tone?: "red" | "quiet"; run?: () => void };
type Dialog = { title: string; body: React.ReactNode; actions: Action[] };
type Note = { id: number; text: React.ReactNode; tone: "ok" | "bad" };
/** Our own entries in the window's history: the tab, its step, and this page load (tab names start again on a reload). */
type Entry = { tab: string; at: number; load: string };
/** Something being dragged: the divider, the floating game, or its grip. */
type Drag = { kind: "divider" } | { kind: "resize" } | { kind: "float"; box: Box; near: Side | null };

const STAGE_KEY = "zanaris.stage.v2";
const SETTINGS_KEY = "zanaris.play.settings.v1";
/** An invite from the address, kept for this browser tab until it is used, so a reload keeps it. */
const INVITE_KEY = "zanaris.play.invite";
const INVITE_FORMAT = /^[A-Za-z0-9_-]{6,64}$/;
const DRAWERS: readonly DrawerTab[] = ["chat", "worlds", "timers", "settings"];
const DRAWER_NAMES: Record<DrawerTab, string> = { chat: "Chat", worlds: "Worlds", timers: "Timers", settings: "Settings" };

/** Addresses that are a part of the window, not a place: they open over the page. */
const OVERLAYS = new Set(["/account/login", "/rules", "/disclaimer"]);
/** A pointer must travel this far before a press is a drag. */
const DRAG_START = 4;

const PHONE_QUERY = "(max-width: 719.98px)";
const isPhoneNow = () => typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches;
function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

let noteId = 0;
const LOAD = Math.random().toString(36).slice(2, 10);

const pathOf = (address: string) => address.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
const tabNumber = (id: string) => Number(id.slice(1)) || 0;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** A place's name, for its tab and its head. */
function placeName(address: string, account: PlayAccount | null): string {
  const path = pathOf(address);
  if (path === "/register") return account ? "You" : "Welcome";
  if (path === HOME) return "The Square";
  // Your log and your clan are each one place, whichever mode it is in.
  if (path === "/account/adventurer-log/clan" || path.startsWith("/account/adventurer-log/clan/")) return account?.clan?.name ?? "Your clan";
  if (path === "/account/adventurer-log" || path.startsWith("/account/adventurer-log/")) return "Your log";
  const view = viewOf(address);
  if (view?.kind === "log" && view.key && account && view.key.toLowerCase() === account.username.toLowerCase()) return "Your log";
  if (view?.kind === "log" && view.key) return displayName(view.key);
  if (view?.kind === "clan" && view.key && account?.clan?.slug === view.key) return account.clan.name;
  if (view?.kind === "clan" && view.key) {
    const words = view.key.replace(/[-_]+/g, " ");
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  return view ? nameOfView(address) : pageName(address, toolName(toolForAddress(address)));
}

/** A kept place, as a tab can show it: the front door is The Square, and a part of the window is no place. */
function keptPlace(address: string): string | null {
  const path = pathOf(address);
  if (path === "/" || path === "/play" || path === "/title") return HOME;
  if (OVERLAYS.has(path)) return null;
  return normaliseAddress(path === "/join" ? "/register" : address);
}

function readKeptStage(raw: string | null) {
  let v: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? "null");
    if (typeof parsed === "object" && parsed !== null) v = parsed as Record<string, unknown>;
  } catch {
    /* nothing kept, or something unreadable: the defaults */
  }
  return {
    tabs: readTabs(v.tabs, HOME, keptPlace),
    game: readGame(v.game),
    drawer: DRAWERS.includes(v.drawer as DrawerTab) ? (v.drawer as DrawerTab) : null,
    sidebarOpen: typeof v.sidebarOpen === "boolean" ? v.sidebarOpen : true,
  };
}

export default function StageApp(props: Props) {
  const [ready, setReady] = useState(false);
  const [nested, setNested] = useState(false);
  const [account, setAccount] = useState(props.account);
  const [invite, setInvite] = useState(props.invite);
  const [settings, setSettingsState] = useState<Settings>(() => ({ world: props.worlds[0]?.id ?? 1, nick: "", sound: true }));
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [sheet, setSheet] = useState<"help" | "rules" | null>(null);
  const [arrival, setArrival] = useState<{ step: ArrivalStep; again: boolean } | null>(null);
  const arriving = arrival !== null && !arrival.again;
  const [note, setNote] = useState<Note | null>(null);

  const [tabs, setTabsState] = useState<Tabs>(() => freshTabs(HOME));
  /** The tabs shown most recently, first: they stay drawn, hidden, so they keep their place. */
  const [recent, setRecent] = useState<string[]>([]);
  const [gameState, setGameState] = useState<GameState>({ ...GAME_DEFAULT, on: false });
  const [drawer, setDrawer] = useState<DrawerTab | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  /** A phone's list of places, over the page. */
  const [placesSheet, setPlacesSheet] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** The card offering Play while the game is off; closed for this visit with its ×. */
  const [offerPlay, setOfferPlay] = useState(true);
  /** Set once the tabs the browser kept are back: nothing is drawn before, so nothing else is fetched. */
  const [begun, setBegun] = useState(false);

  const phone = useSyncExternalStore(subscribePhone, isPhoneNow, () => false);
  const gameOn = gameState.on;
  const setGame = useCallback((change: Partial<GameState>) => setGameState((g) => ({ ...g, ...change })), []);

  const say = useCallback((text: React.ReactNode, tone: Note["tone"] = "ok") => {
    setNote({ id: ++noteId, text, tone });
  }, []);
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote((n) => (n?.id === note.id ? null : n)), 5000);
    return () => window.clearTimeout(timer);
  }, [note]);

  // ---- the tabs, and the window's history: one entry per step, naming its tab

  const tabsRef = useRef(tabs);
  /** Shows `next`; false when nothing changed. */
  const apply = useCallback((next: Tabs) => {
    if (next === tabsRef.current) return false;
    tabsRef.current = next;
    setTabsState(next);
    setRecent((r) => recentAfter(r.filter((id) => next.tabs.some((x) => x.id === id)), next.active));
    return true;
  }, []);

  /** The window's history for the tab `t` shows: a new step, or this one. */
  const writeEntry = useCallback((t: Tabs, mode: "push" | "replace") => {
    const tab = activeOf(t);
    const url = historyUrl(placeOf(tab));
    const entry: Entry = { tab: tab.id, at: tab.trail.at, load: LOAD };
    // The same address again is no new step: Back would seem to do nothing.
    // Only our own key: Next's patched history adds its own state and, seeing
    // none passed in, moves its router's idea of the URL along too.
    if (mode === "push" && url !== window.location.pathname + window.location.search) window.history.pushState(entry, "", url);
    else window.history.replaceState(entry, "", url);
  }, []);

  const accountRef = useRef(account);
  useEffect(() => {
    accountRef.current = account;
  }, [account]);

  /** An address asked for, as a place a tab can show; null when it is a part of the window (opened over it) or leads nowhere. */
  const resolve = useCallback(
    (address: string): string | null => {
      setMenu(null);
      switch (pathOf(address)) {
        case "/":
        case "/play":
        case "/title":
          return HOME;
        case "/account/login":
          if (accountRef.current) return "/account";
          setMenu({ kind: "login" });
          return null;
        case "/rules":
          setSheet("rules");
          return null;
        case "/disclaimer":
          setArrival((cur) => cur ?? { step: "disclaimer", again: true });
          return null;
        case "/join":
          address = "/register";
          break;
      }
      const normal = normaliseAddress(address);
      if (normal === null) say("That address doesn’t lead anywhere in Zanaris.", "bad");
      return normal;
    },
    [say],
  );

  /** Tab `id` moves on to `address`, and is shown: a link inside it, or a place picked for it. */
  const moveIn = useCallback(
    (id: string, address: string) => {
      const to = resolve(address);
      if (to === null) return;
      const next = switchTab(moveOn(tabsRef.current, id, to), id);
      if (apply(next)) writeEntry(next, "push");
    },
    [resolve, apply, writeEntry],
  );

  /** A new tab beside tab `after` (the one shown), on `address`. */
  const openNew = useCallback(
    (address: string, after?: string) => {
      const to = resolve(address);
      if (to === null) return;
      const t = tabsRef.current;
      const next = openTab(t, to, after);
      if (next === t) {
        say(`That’s ${TAB_MAX} tabs, the most there can be. Close one to open another.`, "bad");
        return;
      }
      apply(next);
      writeEntry(next, "push");
    },
    [resolve, apply, writeEntry, say],
  );

  const switchTo = useCallback(
    (id: string) => {
      const next = switchTab(tabsRef.current, id);
      if (apply(next)) writeEntry(next, "replace");
    },
    [apply, writeEntry],
  );

  /**
   * A place picked from the sidebar or a menu: the tab already showing it, if
   * one does, else the tab shown moves on to it.
   */
  const pick = useCallback(
    (address: string) => {
      const to = resolve(address);
      if (to === null) return;
      const showing = tabShowing(tabsRef.current, to);
      if (showing) switchTo(showing);
      else moveIn(tabsRef.current.active, to);
    },
    [resolve, switchTo, moveIn],
  );

  const stepIn = useCallback(
    (id: string, delta: number) => {
      const next = stepTrail(tabsRef.current, id, delta);
      if (apply(next) && next.active === id) writeEntry(next, "replace");
    },
    [apply, writeEntry],
  );

  /** Tab `id` shows `address` in place of its step: a form that finished, a view that moved itself. */
  const replaceIn = useCallback(
    (id: string, address: string) => {
      const to = resolve(address);
      if (to === null) return;
      const t = tabsRef.current;
      const tab = t.tabs.find((x) => x.id === id);
      if (!tab) return;
      const next = replaceStep(t, id, to, placeOf(tab) !== to);
      if (apply(next) && next.active === id) writeEntry(next, "replace");
    },
    [resolve, apply, writeEntry],
  );

  const closeOne = useCallback(
    (id: string) => {
      const next = closeTab(tabsRef.current, id, HOME);
      if (apply(next)) writeEntry(next, "replace");
    },
    [apply, writeEntry],
  );

  const reorder = useCallback((id: string, index: number) => void apply(reorderTab(tabsRef.current, id, index)), [apply]);

  // ---- load what this browser kept; refuse to run inside a frame of ourselves

  /* eslint-disable react-hooks/set-state-in-effect -- what the browser kept is readable only after hydration */
  const startedOnce = useRef(false);
  useEffect(() => {
    // Once: new props from a refetched /play tree must not rebuild the tabs or end the game.
    if (startedOnce.current) return;
    startedOnce.current = true;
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
    const kept = readKeptStage(localStorage.getItem(STAGE_KEY));
    // A phone's drawer covers the page: it starts closed there.
    setDrawer(isPhoneNow() ? null : kept.drawer);
    setSidebarOpen(kept.sidebarOpen);
    // The front door docks the game, unless it was closed when the page was last left.
    const on = gameOnAtStart(props.start, kept.game.on);
    setGameState({ ...kept.game, on, floating: on ? false : kept.game.floating });

    // The tabs this browser kept come back. A link to a place adds a tab for
    // it, unless one already shows it.
    const start = props.start;
    const front = start === null || start === "/" || start === "/play" || start === "/title";
    const overlay = start !== null && OVERLAYS.has(pathOf(start)) ? start : null;
    let t = kept.tabs;
    if (!front && !overlay) {
      const to = resolve(start);
      if (to !== null) {
        const showing = tabShowing(t, to);
        const added = showing ? switchTab(t, showing) : openTab(t, to, t.tabs[t.tabs.length - 1].id);
        if (added === t && !showing) {
          say(`You had ${TAB_MAX} tabs, the most there can be, so this one opened in place of the tab you were on.`);
          t = moveOn(t, t.active, to);
        } else t = added;
      }
    }
    tabsRef.current = t;
    setTabsState(t);
    setRecent([t.active]);
    writeEntry(t, "replace");
    if (overlay) resolve(overlay);
    setBegun(true);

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
  }, [props.worlds, props.invite, props.start, resolve, writeEntry, say]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(STAGE_KEY, JSON.stringify({ tabs: keepTabs(tabs), game: gameState, drawer, sidebarOpen }));
  }, [ready, tabs, gameState, drawer, sidebarOpen]);

  useEffect(() => {
    if (ready) localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [ready, settings]);

  const setSettings = useCallback((next: Partial<Settings>) => setSettingsState((cur) => ({ ...cur, ...next })), []);

  // Leaving the page ends the game; the browser asks first while it runs.
  useEffect(() => {
    if (!ready || !gameOn) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [ready, gameOn]);

  // ---- the website account: read again whenever it may have changed elsewhere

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

  // Next's router refreshing this document asks for /play, never for the
  // site page the address bar names (lib/play/refresh-guard.ts).
  useEffect(() => installRefreshGuard(), []);

  // A log saved anywhere in the app is read again wherever it is shown.
  const [logStamp, setLogStamp] = useState(0);
  useEffect(() => watchLogWrites(() => setLogStamp((n) => n + 1)), []);

  // An invite link lands on the Welcome page.
  const invitedOnce = useRef(false);
  useEffect(() => {
    if (!ready || invitedOnce.current || !invite || account) return;
    invitedOnce.current = true;
    pick("/register");
  }, [ready, invite, account, pick]);

  // Back and Forward go to the tab and step they name; no new entry.
  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      const raw = event.state as Partial<Entry> | null;
      // An entry from before a reload names tabs that are gone; Next's router
      // rewrites the first entry's state after it hydrates, dropping ours.
      // Either way the address is what counts.
      const entry = raw && raw.load === LOAD ? raw : null;
      const to = resolve(window.location.pathname + window.location.search);
      if (to === null) return;
      const next = popTo(tabsRef.current, entry, to);
      apply(next);
      // An entry whose tab or step is gone is rewritten as where it led, so a later visit lands exactly.
      const shown = activeOf(next);
      if (!entry || entry.tab !== shown.id || entry.at !== shown.trail.at) writeEntry(next, "replace");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [resolve, apply, writeEntry]);

  // ---- menus close on Escape, on a click elsewhere, and on a click into the game

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (dialog) setDialog(null);
      else if (menu) setMenu(null);
      else if (sheet) setSheet(null);
      else setPlacesSheet(false);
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
  }, [dialog, menu, sheet]);

  // ---- chat and timers live here so the drawer closing never drops them

  const chat = useChat(props.chatMode);
  const { setVisible: setChatVisible } = chat;
  useEffect(() => setChatVisible(drawer === "chat"), [drawer, setChatVisible]);
  const chatUnread = drawer === "chat" ? 0 : Object.values(chat.unread).reduce((a, b) => a + b, 0);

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

  const ask = useCallback((d: Dialog) => {
    setMenu(null);
    setDialog(d);
  }, []);

  const requestCloseGame = useCallback(() => {
    ask({
      title: "Close the game?",
      body: (
        <>
          <p>If you’re logged in to the game, you’ll be logged out.</p>
          <p className={s.dim}>Your tabs stay as they are. Play starts the game again, at its login screen.</p>
        </>
      ),
      actions: [
        { label: "Keep playing", tone: "quiet" },
        { label: "Close the game", tone: "red", run: () => setGame({ on: false }) },
      ],
    });
  }, [ask, setGame]);

  const switchWorld = useCallback(
    (id: number, offline = false) => {
      const to = props.worlds.find((w) => w.id === id);
      if (!to || id === settings.world) return;
      if (!gameOn) {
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
    [props.worlds, settings.world, gameOn, setSettings, ask, say, world],
  );

  /** A link to the game (a world's client, or /play): the game it names, started if it was off. It stays where you put it. */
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
      setGameState((g) => (g.on ? g : { ...g, on: true, floating: false }));
    },
    [props.worlds, settings.world, switchWorld],
  );

  // ---- the window's size, which decides each column's room

  const appRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const [main, setMain] = useState({ width: 1200, height: 700 });
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const read = () => {
      const r = el.getBoundingClientRect();
      setMain((cur) => (cur.width === r.width && cur.height === r.height ? cur : { width: r.width, height: r.height }));
    };
    // Read now, too: an observer's first answer waits for a frame, which a background tab may never draw.
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ready, nested]);

  const docked = gameOn && !gameState.floating;
  const widths = widthsFor({ width: main.width, game: gameState, sidebarOpen, drawer: drawer !== null });
  const phoneGame = phone && docked ? Math.min(GAME_HEAD_H + Math.floor((main.width * FRAME_H) / FRAME_W), Math.floor(main.height * 0.7)) : 0;
  // A phone with the game docked on top: whatever is open goes under it, the drawer or the page.
  const drawerUnder = phone && docked && drawer !== null;
  const full = !phone && docked && widths.full;
  const floatBox = drag?.kind === "float" ? drag.box : floatRect(gameState.corner, phone ? FLOAT_MIN : gameState.floatWidth, main);

  // The frame is laid over whichever slot shows the game.
  const [dockSlot, setDockSlot] = useState<HTMLElement | null>(null);
  const [floatSlot, setFloatSlot] = useState<HTMLElement | null>(null);
  const slot = !gameOn ? null : gameState.floating ? floatSlot : dockSlot;
  const [rect, setRect] = useState<Box | null>(null);

  const measure = useCallback(() => {
    const app = appRef.current;
    if (!app || !slot) {
      setRect((cur) => (cur === null ? cur : null));
      return;
    }
    const a = app.getBoundingClientRect();
    const r = slot.getBoundingClientRect();
    const next = { left: r.left - a.left, top: r.top - a.top, width: r.width, height: r.height };
    setRect((cur) => (cur && cur.left === next.left && cur.top === next.top && cur.width === next.width && cur.height === next.height ? cur : next));
  }, [slot]);

  // Every drawing: a drag moves the slot without resizing it.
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

  const gameVisible = gameOn && rect !== null && rect.width > 0 && rect.height > 0;
  const placed = rect ? placeFrame(rect) : { scale: 0, x: 0, y: 0 };
  // Docked, the game sits at the top of its column, by its head; taking the window, it is centred like a game screen.
  const frameAt = docked && !full ? { ...placed, y: 0 } : placed;

  // ---- dragging: the divider, the floating game and its grip

  /**
   * The press being dragged, kept in a ref: a fast release can arrive before
   * the drawing that its last move asked for, so the handlers never read the
   * drawn `drag`.
   */
  const press = useRef<{ kind: Drag["kind"]; x: number; y: number; box: Box; width: number; moved: boolean } | null>(null);
  const release = () => {
    press.current = null;
    setDrag(null);
  };
  /** Ends a drag however the pointer goes: let go, cancelled, or its capture lost. */
  const ending = { onPointerCancel: release, onLostPointerCapture: release };
  const capture = (e: React.PointerEvent<HTMLElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer already gone: the drag ends on its own */
    }
  };

  const dividerHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      capture(e);
      press.current = { kind: "divider", x: e.clientX, y: e.clientY, box: floatBox, width: 0, moved: true };
      setDrag({ kind: "divider" });
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (press.current?.kind !== "divider" || !mainRef.current) return;
      const r = mainRef.current.getBoundingClientRect();
      const width = gameState.side === "right" ? r.right - e.clientX : e.clientX - r.left;
      setGame({ dockWidth: Math.round(clamp(width, DOCK_MIN, DOCK_MAX)) });
    },
    onPointerUp: release,
    ...ending,
    onDoubleClick: () => setGame({ dockWidth: DOCK_MAX }),
  };

  const floatHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
      capture(e);
      press.current = { kind: "float", x: e.clientX, y: e.clientY, box: floatBox, width: 0, moved: false };
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const p = press.current;
      if (p?.kind !== "float") return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      if (!p.moved && Math.hypot(dx, dy) < DRAG_START) return;
      p.moved = true;
      const box = clampBox({ ...p.box, left: p.box.left + dx, top: p.box.top + dy }, main);
      setDrag({ kind: "float", box, near: phone ? null : nearEdge(box, main) });
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      const p = press.current;
      if (p?.kind === "float" && p.moved) {
        const box = clampBox({ ...p.box, left: p.box.left + e.clientX - p.x, top: p.box.top + e.clientY - p.y }, main);
        const where = dropFloat(box, main, phone);
        if ("dock" in where) setGame({ floating: false, side: where.dock });
        else setGame({ corner: where.corner });
      }
      release();
    },
    ...ending,
  };

  const gripHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      capture(e);
      press.current = { kind: "resize", x: e.clientX, y: e.clientY, box: floatBox, width: floatBox.width, moved: true };
      setDrag({ kind: "resize" });
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const p = press.current;
      if (p?.kind !== "resize") return;
      // The grip faces the page: pulled towards it, the game grows from its corner.
      const sign = gameState.corner === "tr" || gameState.corner === "br" ? -1 : 1;
      setGame({ floatWidth: Math.round(clamp(p.width + sign * (e.clientX - p.x), FLOAT_MIN, FLOAT_MAX)) });
    },
    onPointerUp: release,
    ...ending,
  };

  // ---- the tab shown

  const shownTab = activeOf(tabs);
  const shownAddress = placeOf(shownTab);
  const shownName = placeName(shownAddress, account);
  const lit = litEntry(shownAddress, account);

  // The browser tab's name follows the tab shown. Set once the page has
  // settled, after the page's own metadata, which would otherwise put
  // "Zanaris" back.
  useEffect(() => {
    if (!ready) return;
    const title = `${doneTimers ? `(${doneTimers}) Timer done · ` : ""}${shownName} · Zanaris`;
    document.title = title;
    const later = window.setTimeout(() => {
      document.title = title;
    }, 300);
    return () => window.clearTimeout(later);
  }, [ready, doneTimers, shownName]);

  // A framed page's own moves, as steps on its tab's trail.
  const frameTrails = useRef(new Map<string, { n: number; trail: Trail }>());
  const onFrameTrail = useCallback(
    (id: string, n: number, t: Trail) => {
      const kept = frameTrails.current.get(id);
      const was = kept?.n === n ? kept.trail : null;
      frameTrails.current.set(id, { n, trail: t });
      const now = t.stack[t.at];
      if (!was || now === undefined || was.stack[was.at] === now) return;
      const tabsNow = tabsRef.current;
      if (tabsNow.tabs.find((x) => x.id === id)?.n !== n) return;
      // A link clicked in the page is a step; a redirect is the same step.
      const grew = t.stack.length > was.stack.length && t.at === was.at + 1;
      const next = grew ? moveOn(tabsNow, id, now, false) : replaceStep(tabsNow, id, now);
      if (apply(next) && next.active === id) writeEntry(next, grew ? "push" : "replace");
    },
    [apply, writeEntry],
  );

  /** Opens a tool, as the old panes named them: a place, or a tab of the drawer. */
  const openTool = useCallback(
    (tool: ToolId) => {
      setMenu(null);
      if (tool === "chat" || tool === "worlds" || tool === "timers" || tool === "settings") {
        setDrawer(tool);
        return;
      }
      if (tool === "you") {
        pick(accountRef.current ? "/account" : "/register");
        return;
      }
      if (tool === "page:/rules") {
        setSheet("rules");
        return;
      }
      const address = addressOfTool(tool);
      if (address !== null) pick(address);
    },
    [pick],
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

  const pickEntry = (entry: SidebarEntry, newTab: boolean) => {
    setPlacesSheet(false);
    if (entry.drawer) {
      const tab = entry.drawer;
      setDrawer((d) => (d === tab ? null : tab));
      return;
    }
    if (entry.id === "login") {
      setMenu({ kind: "login" });
      return;
    }
    if (!entry.address) return;
    if (newTab) openNew(entry.address);
    else pick(entry.address);
  };

  const ctx: PlayCtx = {
    say: (text: React.ReactNode) => say(text),
    hint: () => "",
    account,
    invite,
    gameTabName: null,
    open: openTool,
    openLogin: () => setMenu({ kind: "login" }),
    openHelp: () => setSheet("help"),
    openRules: () => setSheet("rules"),
    signOut,
    worlds: props.worlds,
    world: world?.id ?? 1,
    gameRunning: gameOn,
    switchWorld,
    news: props.news,
    chat,
    timers,
    settings,
    setSettings,
  };

  /** What a native view may ask of the window, bound to its own tab. */
  function viewCtxFor(tab: PlaceTab): ViewCtx {
    const address = placeOf(tab);
    return {
      address,
      account,
      stamp: viewOf(address)?.kind === "log" ? logStamp : undefined,
      open: (to) => moveIn(tab.id, to),
      openNew: (to) => openNew(to, tab.id),
      replace: (to) => replaceIn(tab.id, to),
      openPage: (to) => {
        if (to === "/play" || to.startsWith("/play/") || to.startsWith("/play?")) {
          showGame();
          return;
        }
        moveIn(tab.id, to);
      },
      linkMenu: (to, x, y) => setMenu({ kind: "link", address: to, tab: tab.id, x, y }),
      gameLink: (url) => {
        if (!gameHosts.includes(url.host)) return false;
        showGame(url);
        return true;
      },
      openLogin: () => setMenu({ kind: "login" }),
      say: (text) => say(text),
      go: (to) => {
        // Logging out from your Account page: it reads as signed out and says
        // so; the game is the game's own sign-in.
        if (to.split("?")[0] === "/account/login") {
          setAccount(null);
          say("Signed out of the website. The game wasn’t touched.");
          return;
        }
        moveIn(tab.id, to);
      },
    };
  }

  // ---- drawing

  if (nested) {
    return (
      <div className={`${s.app} ${s.nested}`}>
        <div className={s.col} style={{ alignItems: "center" }}>
          <h2 className={s.h3}>This window is already open</h2>
          <p className={s.p}>Zanaris is open around this page, so it won’t open a second game inside itself.</p>
        </div>
      </div>
    );
  }

  function renderPlace(tab: PlaceTab) {
    const address = placeOf(tab);
    const path = pathOf(address);
    const view = viewOf(address);
    if (path === "/register") {
      return (
        <div className={`${s.pb} ${st.reading}`}>
          <div className={st.readingInner}>
            <YouPane ctx={ctx} />
          </div>
        </div>
      );
    }
    if (path === "/news") return <NewsPane ctx={ctx} />;
    if (path === "/worldmap") return <iframe className={s.mapFrame} src="/worldmap/full" title="World map" />;
    if (view && NATIVE_KINDS.has(view.kind)) {
      return (
        <div className={st.native}>
          <NativeBody kind={view.kind} ctx={viewCtxFor(tab)} />
        </div>
      );
    }
    return (
      <PagePane
        // A place the app moved the tab to is a new frame; the page's own moves keep it.
        key={`${tab.id}:${tab.n}`}
        start={address}
        saved={undefined}
        nav={false}
        gameHosts={gameHosts}
        onTrail={(t) => onFrameTrail(tab.id, tab.n, t)}
        onLoaded={refreshSoon}
        onGameLink={showGame}
        onView={(to) => {
          const target = linkTarget(to, "/", window.location.origin);
          if (target.kind !== "pane") return false;
          moveIn(tab.id, target.address);
          return true;
        }}
      />
    );
  }

  /** One tab's page: its head (◀ ▶, its name, the switch between its modes) and the place. */
  function renderStage(tab: PlaceTab) {
    const address = placeOf(tab);
    const name = placeName(address, account);
    const modes = modeSwitch(address, account);
    const shown = tab.id === tabs.active;
    return (
      <section key={tab.id} className={`${st.stage} ${shown ? "" : st.stageHidden}`} aria-label={name} aria-hidden={!shown}>
        <header className={st.stageHead}>
          <button type="button" className={s.iconBtn} disabled={tab.trail.at <= 0} title="Back, in this tab" aria-label="Back" onClick={() => stepIn(tab.id, -1)}>
            <I.NavArrow />
          </button>
          <button
            type="button"
            className={s.iconBtn}
            disabled={tab.trail.at >= tab.trail.stack.length - 1}
            title="Forward, in this tab"
            aria-label="Forward"
            onClick={() => stepIn(tab.id, 1)}
          >
            <I.NavArrow forward />
          </button>
          <img src={iconFor(toolForAddress(address))} alt="" />
          <h1 className={st.stageName}>{name}</h1>
          <span className={s.psp} />
          {modes ? (
            <div className={st.modes} role="group" aria-label="Show it as">
              {(["a", "b"] as const).map((k) => (
                <button key={k} type="button" className={st.mode} aria-pressed={modes.on === k} onClick={() => modes.on !== k && moveIn(tab.id, modes[k].address)}>
                  {modes[k].label}
                </button>
              ))}
            </div>
          ) : null}
        </header>
        <div className={st.stageBody}>{renderPlace(tab)}</div>
      </section>
    );
  }

  function renderDrawer() {
    if (drawer === null) return null;
    const floats = !phone && widths.drawerFloats;
    return (
      <aside
        className={`${st.drawer} ${phone && !drawerUnder ? st.drawerSheet : ""} ${floats ? st.drawerFloat : ""}`}
        style={phone ? undefined : floats ? { width: DRAWER_W, right: docked && !full && gameState.side === "right" ? widths.game + GAME_EDGE : 0 } : { width: widths.drawer }}
        aria-label={DRAWER_NAMES[drawer]}
      >
        <div className={st.drawerTabs} role="tablist" aria-label="Chat and tools">
          {DRAWERS.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={drawer === tab}
              className={st.drawerTab}
              title={DRAWER_NAMES[tab]}
              onClick={() => setDrawer(tab)}
            >
              <img src={iconFor(tab)} alt="" />
              {tab === "chat" || drawer === tab ? <span>{DRAWER_NAMES[tab]}</span> : null}
              {tab === "timers" && doneTimers ? <span className={s.badge}>{doneTimers} done</span> : null}
            </button>
          ))}
          <span className={s.psp} />
          <button type="button" className={s.iconBtn} title="Close the drawer" aria-label="Close the drawer" onClick={() => setDrawer(null)}>
            <I.Close />
          </button>
        </div>
        <div className={st.drawerBody}>
          {drawer === "chat" ? <ChatPane ctx={ctx} /> : null}
          {drawer === "worlds" ? <div className={s.pb}><WorldsPane ctx={ctx} /></div> : null}
          {drawer === "timers" ? <div className={s.pb}><TimersPane ctx={ctx} /></div> : null}
          {drawer === "settings" ? <div className={s.pb}><SettingsPane ctx={ctx} /></div> : null}
        </div>
      </aside>
    );
  }

  const worldWords = world ? `${world.name} · ${world.region}` : "No world";
  const scaled = docked && rect !== null && frameAt.scale > 0 && frameAt.scale < 0.995 ? Math.round(frameAt.scale * 100) : null;
  const sections = sidebarSections(account);
  const counts = { messages: account?.unread ?? 0, chat: chatUnread, timers: doneTimers };
  const faces = tabs.tabs.map((t) => ({ id: t.id, name: placeName(placeOf(t), account), icon: iconFor(toolForAddress(placeOf(t))) }));
  // Drawn in the order they were opened, never the strip's: moving a frame in the page would reload it.
  const mounted = tabs.tabs.filter((t) => t.id === tabs.active || recent.includes(t.id)).sort((a, b) => tabNumber(a.id) - tabNumber(b.id));
  const tabStrip = (
    <StageTabs tabs={faces} active={tabs.active} onSwitch={switchTo} onClose={closeOne} onReorder={reorder} onNew={() => openNew(HOME)} />
  );

  const gameColumn = docked ? (
    <section
      className={`${st.gameCol} ${gameState.side === "left" && !phone ? st.gameLeft : ""}`}
      style={phone ? { height: phoneGame } : { width: widths.game, borderLeft: gameState.side === "right" && !full ? "2px solid var(--ed)" : undefined, borderRight: gameState.side === "left" && !full ? "2px solid var(--ed)" : 0 }}
      aria-label="The game"
    >
      <header className={st.gameHead}>
        <img src="/play/img/appicon.png" alt="" />
        <span className={s.pn}>Game</span>
        <span className={s.pm}>{worldWords}</span>
        {scaled !== null ? (
          <span className={st.scaled} title="The game draws at 765×503; here it is drawn smaller to fit. Clicks still land where you point.">
            {scaled}%
          </span>
        ) : null}
        <span className={s.psp} />
        {full ? (
          // No room for the page beside it: the tab you were reading is one click away, never lost.
          <button type="button" className={s.paneTextBtn} title="Read it: the game floats small over the page, still running" onClick={() => setGame({ floating: true })}>
            {shownName}
          </button>
        ) : null}
        <button type="button" className={s.iconBtn} onClick={() => setDrawer("worlds")} title="Worlds: see them and switch" aria-label="Worlds">
          <img src={iconFor("worlds")} alt="" />
        </button>
        {phone ? null : (
          <button
            type="button"
            className={s.iconBtn}
            title={gameState.side === "right" ? "Dock it on the left" : "Dock it on the right"}
            aria-label={gameState.side === "right" ? "Dock on the left" : "Dock on the right"}
            onClick={() => setGame({ side: gameState.side === "right" ? "left" : "right" })}
          >
            <I.SwapArrow side={gameState.side === "right" ? "left" : "right"} />
          </button>
        )}
        <button type="button" className={s.iconBtn} title="Minimise: the game floats small over the page, still running. Drag it anywhere." aria-label="Minimise the game" onClick={() => setGame({ floating: true })}>
          <I.ToCorner />
        </button>
        <button type="button" className={s.iconBtn} onClick={requestCloseGame} title="Close the game (asks first)" aria-label="Close the game">
          <I.Close />
        </button>
      </header>
      <div className={st.gameSlot} ref={setDockSlot} />
    </section>
  ) : null;
  const divider = docked && !phone && !full ? <div className={st.divider} role="separator" aria-orientation="vertical" aria-label="The game's width: drag to change, double-click for full size" title="Drag to size the game · double-click: full size" {...dividerHandlers} /> : null;

  return (
    <div className={`${s.app} ${st.stageApp} ${phone ? st.phone : ""} ${drag ? st.dragging : ""}`} ref={appRef}>
      {/* ---------------- the top row ---------------- */}
      <div className={s.bar}>
        <button
          type="button"
          className={`${s.flatBtn} ${s.appbtn}`}
          data-menu-trigger
          aria-haspopup="menu"
          aria-expanded={menu?.kind === "app"}
          onClick={() => setMenu((m) => (m?.kind === "app" ? null : { kind: "app" }))}
        >
          <img src="/play/img/appicon.png" alt="" />
          Zanaris
          <I.Caret compact />
        </button>
        {phone ? <span className={s.psp} /> : tabStrip}
        <button
          type="button"
          className={`${st.playBtn} ${gameOn ? "" : st.playBtnOff}`}
          aria-pressed={docked}
          title={!gameOn ? `Start the game on ${world?.name ?? "the first world"}` : docked ? "The game: click to type in it" : "Dock the game beside the page"}
          onClick={() => {
            if (!gameOn || gameState.floating) setGame({ on: true, floating: false });
            else document.querySelector<HTMLIFrameElement>('iframe[title="The game"]')?.focus();
          }}
        >
          {gameOn ? <span className={s.gameDot} aria-hidden /> : <I.Play size={16} />}
          {gameOn ? "Game" : "Play"}
        </button>
        <button
          type="button"
          className={st.barBtn}
          aria-pressed={drawer === "chat"}
          aria-label={`Chat${chatUnread ? `, ${chatUnread} new` : ""}`}
          title={drawer === "chat" ? "Close chat" : "Chat: opens at the side, never over the game"}
          onClick={() => setDrawer((d) => (d === "chat" ? null : "chat"))}
        >
          <img src={iconFor("chat")} alt="" />
          {phone ? null : <span>Chat</span>}
          {chatUnread ? <span className={s.badge}>{chatUnread} new</span> : null}
        </button>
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
            {account.unread ? <span className={s.new}>{account.unread} new</span> : null}
            <I.Caret compact />
          </button>
        ) : (
          <button
            type="button"
            className={`${s.btn} ${s.btnRed} ${s.login}`}
            data-menu-trigger
            aria-haspopup="dialog"
            aria-expanded={menu?.kind === "login"}
            onClick={() => setMenu((m) => (m?.kind === "login" ? null : { kind: "login" }))}
          >
            Log in
          </button>
        )}

        {/* ---------------- menus that hang from the bar ---------------- */}
        {menu?.kind === "app" ? (
          <div className={s.menu} data-menu role="menu" style={{ left: 6, top: 40 }}>
            {phone ? <MenuItem icon={iconFor("community")} label="All places" onClick={() => { setMenu(null); setPlacesSheet(true); }} /> : null}
            <MenuItem icon={<I.Info />} label="How this window works" onClick={() => { setMenu(null); setSheet("help"); }} />
            <MenuItem icon={iconFor("settings")} label="Settings" onClick={() => openTool("settings")} />
            <MenuItem icon={iconFor("page:/rules")} label="Rules" onClick={() => { setMenu(null); setSheet("rules"); }} />
            <MenuItem icon={<I.Info />} label="About Zanaris" hint="the disclaimer" onClick={() => { setMenu(null); setArrival({ step: "disclaimer", again: true }); }} />
            <div className={s.menuS} />
            <a role="menuitem" className={s.menuI} href={KIT_RELEASES_URL} target="_blank" rel="noopener" onClick={() => setMenu(null)}>
              <span className={s.menuIcon}><I.Desktop /></span>
              <span className={s.menuL}>Get Zanaris Kit for desktop</span>
              <span className={s.menuR} title="Opens in a new browser tab"><I.OpenExternal size={16} /></span>
            </a>
            <div className={s.menuS} />
            {gameOn ? (
              <MenuItem icon={<I.CloseLine />} label="Close the game…" hint="asks first" tone="red" onClick={() => { setMenu(null); requestCloseGame(); }} />
            ) : (
              <MenuItem icon={<img src="/play/img/appicon.png" alt="" />} label="Start the game" hint={world?.name} onClick={() => { setMenu(null); setGame({ on: true, floating: false }); }} />
            )}
          </div>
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
            {account.invitesEnabled ? <MenuItem icon={iconFor("page:/account/invites")} label="Invite a friend" onClick={() => pick("/account/invites")} /> : null}
            <MenuItem icon={iconFor("page:/account")} label="Account settings" onClick={() => pick("/account")} />
            <div className={s.menuS} />
            <MenuItem icon={<I.Leave />} label="Sign out of the website" hint="game unaffected" onClick={() => void signOut()} />
          </div>
        ) : null}

        {menu?.kind === "login" && !account ? (
          <div data-menu>
            <LoginMenu style={{ right: 6, top: 40 }} onSignedIn={onSignedIn} onInvite={() => pick("/register")} />
          </div>
        ) : null}
      </div>

      {/* ---------------- a phone: the tabs, under the bar ---------------- */}
      {phone ? <div className={st.tabRow}>{tabStrip}</div> : null}

      {/* ---------------- the game, the sidebar, the page and the drawer ---------------- */}
      <div className={st.main} ref={mainRef}>
        {docked && (phone || gameState.side === "left") ? (
          <>
            {gameColumn}
            {divider}
          </>
        ) : null}

        {!phone && widths.sidebar > 0 ? (
          <StageSidebar
            sections={sections}
            lit={lit}
            width={widths.sidebar}
            folded={widths.sidebar === SIDEBAR_ICONS}
            foldedForRoom={widths.sidebarAuto}
            counts={counts}
            drawer={drawer}
            onPick={pickEntry}
            onFold={(folded) => setSidebarOpen(!folded)}
          />
        ) : null}

        {drawerUnder ? renderDrawer() : null}

        {/* Each tab drawn is never unmounted while it is among the recent ones, only hidden, so it keeps its place. */}
        <div
          className={st.pageCol}
          style={phone ? { display: drawerUnder ? "none" : undefined } : { width: widths.page, display: widths.page === 0 ? "none" : undefined }}
        >
          {begun ? mounted.map(renderStage) : null}

          {/* The game not started: one quiet card offering it. */}
          {!gameOn && ready && !arriving && offerPlay ? (
            <div className={st.offer}>
              <img src="/play/img/appicon.png" alt="" />
              <div className={st.offerText}>
                <b>The game</b>
                <span>{world?.name ?? "World 1"}, at its login screen</span>
              </div>
              <button type="button" className={`${s.btn} ${s.btnRed}`} onClick={() => setGame({ on: true, floating: false })}>
                Play
              </button>
              <button type="button" className={s.iconBtn} title="Hide this card (Play stays in the bar)" aria-label="Hide" onClick={() => setOfferPlay(false)}>
                <I.Close size={16} />
              </button>
            </div>
          ) : null}
        </div>

        {drawerUnder || widths.drawerFloats ? null : renderDrawer()}

        {docked && !phone && gameState.side === "right" ? (
          <>
            {divider}
            {gameColumn}
          </>
        ) : null}

        {!drawerUnder && !phone && widths.drawerFloats ? renderDrawer() : null}

        {/* The floating game: small and live, wherever it was put. A click docks it. */}
        {gameOn && gameState.floating ? (
          <div className={st.float} style={{ left: floatBox.left, top: floatBox.top, width: floatBox.width, height: floatBox.height }}>
            <div className={st.floatHead} title="Drag it anywhere; near a side, it docks there" {...floatHandlers}>
              <span className={s.gameDot} aria-hidden />
              <span className={st.miniText} title="The game keeps running here. If you’re logged in, you stay logged in.">
                <b>Still running</b>
                {floatBox.width >= 280 ? <> · still logged in</> : null}
              </span>
              <span className={s.psp} />
              <button type="button" className={st.miniBtn} title="Dock it beside the page" aria-label="Dock the game" onClick={() => setGame({ floating: false })}>
                <I.SideBySide size={16} />
              </button>
              <button type="button" className={st.miniBtn} title="Close the game (asks first)" aria-label="Close the game" onClick={requestCloseGame}>
                <I.Close size={16} />
              </button>
            </div>
            <button
              type="button"
              className={st.floatPicture}
              ref={setFloatSlot}
              title="Click to dock it and play"
              aria-label="The game, still running. Click to dock it and play."
              onClick={() => setGame({ floating: false })}
            />
            <div className={`${st.floatGrip} ${st[`grip_${gameState.corner}`]}`} title="Drag to size it" aria-hidden {...gripHandlers} />
          </div>
        ) : null}

        {drag?.kind === "float" && drag.near ? (
          <div className={st.dockHint} style={{ [drag.near]: 0, width: clamp(gameState.dockWidth, DOCK_MIN, Math.max(DOCK_MIN, main.width / 2)) }} />
        ) : null}

        {/* A phone: every place, from the Zanaris menu. */}
        {phone && placesSheet ? (
          <div className={st.sidebarSheetWrap}>
            <div className={st.drawerTabs}>
              <span className={s.pn} style={{ paddingLeft: 6 }}>All places</span>
              <span className={s.psp} />
              <button type="button" className={s.iconBtn} title="Close" aria-label="Close the list" onClick={() => setPlacesSheet(false)}>
                <I.Close />
              </button>
            </div>
            <StageSidebar sections={sections} lit={lit} folded={false} foldedForRoom={false} counts={counts} drawer={drawer} onPick={pickEntry} onFold={() => undefined} sheet />
          </div>
        ) : null}

        <div role="status" aria-live="polite" className={s.noteLive}>
          {note ? (
            <div className={`${s.note} ${note.tone === "bad" ? s.noteBad : ""}`} key={note.id}>
              <span className={s.noteText}>{note.text}</span>
              <button type="button" className={s.iconBtn} title="Dismiss" aria-label="Dismiss" onClick={() => setNote(null)}>
                <I.Close size={16} />
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {menu?.kind === "link" ? (
        <div className={s.menu} data-menu role="menu" style={{ position: "fixed", left: Math.max(6, Math.min(menu.x, (typeof window === "undefined" ? 1200 : window.innerWidth) - 236)), top: menu.y + 4, minWidth: 230 }}>
          <div className={s.menuH}>{placeName(menu.address, account)}</div>
          <MenuItem icon={iconFor(toolForAddress(menu.address))} label="Open" onClick={() => moveIn(menu.tab, menu.address)} />
          <MenuItem icon={<I.ToNewTab />} label="Open in a new tab" onClick={() => openNew(menu.address, menu.tab)} />
          <MenuItem
            icon={<I.Bookmark />}
            label="Copy its address"
            onClick={() => {
              const address = menu.address;
              setMenu(null);
              void navigator.clipboard?.writeText(window.location.origin + address).then(
                () => say("Copied. Anyone who opens it lands on that place."),
                () => say("Couldn’t copy that here.", "bad"),
              );
            }}
          />
        </div>
      ) : null}

      {/* ---------------- the game: one frame for the life of the page ---------------- */}
      {ready && !arriving && gameOn && gameSrc ? (
        <div
          className={`${st.frame} ${gameState.floating ? st.frameMini : ""}`}
          style={
            rect
              ? {
                  left: rect.left,
                  top: rect.top,
                  width: rect.width,
                  height: rect.height,
                  visibility: gameVisible ? "visible" : "hidden",
                }
              : { visibility: "hidden", left: 0, top: 0, width: FRAME_W, height: FRAME_H }
          }
          aria-hidden={!gameVisible || gameState.floating}
        >
          {/* Keyed on the address: a world switch is a new frame, never a navigation of this one. */}
          <iframe
            key={gameSrc}
            src={gameSrc}
            title="The game"
            allow="autoplay; fullscreen"
            tabIndex={gameVisible && !gameState.floating ? 0 : -1}
            style={{ width: FRAME_W, height: FRAME_H, transform: `translate(${frameAt.x}px, ${frameAt.y}px) scale(${frameAt.scale || 0.01})` }}
          />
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
            const kept = arrivalAfter(arrival.step);
            localStorage.setItem(ARRIVAL_KEY, kept);
            const next = arrivalStep(kept);
            setArrival(next ? { step: next, again: false } : null);
          }}
        />
      ) : null}
      {sheet === "help" ? <StageHelp onClose={() => setSheet(null)} /> : null}
      {sheet === "rules" ? (
        <RulesOverlay
          onClose={() => setSheet(null)}
          openPage={(path) => {
            setSheet(null);
            pick(path);
          }}
        />
      ) : null}

      {/* ---------------- dialogs ---------------- */}
      {dialog ? (
        <div className={s.scrim} onMouseDown={(e) => e.target === e.currentTarget && setDialog(null)}>
          <div className={s.dialog} role="alertdialog" aria-modal="true" aria-label={dialog.title}>
            <header className={s.dialogHead}>
              <h2>{dialog.title}</h2>
            </header>
            <div className={s.dialogBody}>{dialog.body}</div>
            <div className={s.dialogActions}>
              {dialog.actions.map((a, i) => (
                <button
                  key={a.label}
                  type="button"
                  autoFocus={i === 0}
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

function StageHelp({ onClose }: { onClose(): void }) {
  return (
    <Sheet title="How this window works" onClose={onClose}>
      <div className={`${s.dialogBody} ${s.help}`}>
        <ol>
          <li>
            <b>Tabs, as a browser has them.</b> Each tab is one place: the Square, a log, a clan, the hiscores. A link moves its tab on, and its own ◀ ▶ step back through it. Ctrl-click, ⌘-click or middle-click a link (or right-click it) to open it in a new tab. Drag tabs to put them in your order. The browser’s Back and Forward walk through everything, across tabs, and the address bar always names the tab shown, so you can copy it and share it.
          </li>
          <li>
            <b>Every place is in the list on the left.</b> Your own things first: your log, your clan, your records, messages. Your log has two modes at the top: <b>Visitor view</b>, as others see it, and <b>Edit</b>.
          </li>
          <li>
            <b>The game stays where you put it.</b> It’s one game for as long as this page is open. Docked, it sits at the side: drag the edge to size it. <b>Minimise</b> floats it small over the page, still running: drag it anywhere, or near a side to dock it there, and click it to play again. Opening places, switching tabs and chat never move it.
          </li>
          <li>
            <b>Nothing you read can stop it.</b> Only closing it, or switching world, ends the game, and each asks first.
          </li>
          <li>
            <b>Chat</b> opens at the side and takes its room from the page, never from the game. Worlds and Timers are beside it.
          </li>
          <li>
            <b>Two sign-ins.</b> The game has its own login screen (choose Existing User). <span className={s.kbd}>Log in</span> at the top right signs you in to the website, for messages, invites and your log.
          </li>
        </ol>
      </div>
    </Sheet>
  );
}

type MenuItemProps = {
  icon?: string | React.ReactNode;
  label: React.ReactNode;
  hint?: React.ReactNode;
  onClick: () => void;
  tone?: "red";
};

function MenuItem({ icon, label, hint, onClick, tone }: MenuItemProps) {
  return (
    <button type="button" role="menuitem" className={`${s.menuI} ${tone === "red" ? s.menuRed : ""}`} onClick={onClick}>
      <span className={s.menuIcon}>{typeof icon === "string" ? <img src={icon} alt="" /> : icon}</span>
      <span className={s.menuL}>{label}</span>
      {hint ? <span className={s.menuR}>{hint}</span> : null}
    </button>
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
