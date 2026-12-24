"use client";

/* eslint-disable @next/next/no-img-element --
   Kit sprites and chatheads: pixel art at its exact size, a few hundred bytes
   each. `next/image` would re-encode and lazy-load them for nothing; the
   site’s own exemption (components/site/Tile.tsx) is for the same reason. */

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import ChatheadFace from "@/components/game/ChatheadFace";
import { displayName } from "@/lib/hiscores/format";
import type { PlayAccount } from "@/lib/play/account";
import {
  BAR_TOOLS,
  LAYOUTS,
  SIDE_MAX,
  STORAGE_KEY,
  type Layout,
  type Placement,
  type Region,
  type SavedLayout,
  type State,
  type Stored,
  type Tab,
  type ToolId,
  activeTab,
  canCloseTab,
  closeGame,
  closeTab,
  closeTool,
  closingTabStopsGame,
  describeLayout,
  initialState,
  moveGameHere,
  moveTool,
  newTab,
  openTool,
  regionOf,
  renameTab,
  reorderSide,
  restore,
  saveLayout,
  startGame,
  store,
  switchTab,
  tabById,
  toolName,
  whereWouldOpen,
} from "@/lib/play/layout";
import { KIT_RELEASES_URL } from "@/lib/site";
import { clientUrl, type WorldEntry } from "@/lib/worlds";

import { iconFor } from "./icons";
import LoginMenu from "./LoginMenu";
import PagePane, { type Trail } from "./PagePane";
import {
  ChatPane,
  HelpPane,
  HiscoresPane,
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
 * Where things go is decided in `lib/play/layout.ts`; this draws it and makes
 * every change say what it did. Three promises hold the whole thing together:
 *
 * 1. The game is one frame for the life of the page. It is mounted here, at
 *    the root, and laid over whichever tab’s game slot is in front. Tabs,
 *    panes and menus come and go around it; none of them can unmount it,
 *    because none of them contain it. Only the game’s own Close, closing its
 *    tab, and switching world end it, and each asks first. A world switch
 *    makes a new frame rather than moving the old one, so the browser’s Back
 *    has no step that could take the game back to the old world.
 * 2. Nothing replaces anything. A tool opens in an empty place or not at all.
 * 3. Every action says where it went: the bar previews the spot before you
 *    click, the pane flashes after, and a note under the bar says it in words
 *    (and keeps saying it in the status line).
 */

type Props = {
  account: PlayAccount | null;
  worlds: readonly WorldEntry[];
  news: readonly NewsItem[];
  invite: string | null;
  /** A stand-in client for local checking; null for the world’s own client. */
  gameUrl: string | null;
  chatMode: ChatMode;
};

type Menu =
  | { kind: "app" }
  | { kind: "new" }
  | { kind: "you" }
  | { kind: "login" }
  | { kind: "tabs" }
  | { kind: "tab"; id: string; x: number }
  | { kind: "pane"; tool: ToolId; region: Region; index: number; x: number; y: number };

type Action = { label: string; tone?: "red" | "quiet"; run?: () => void };
type Dialog = { title: string; body: React.ReactNode; actions: Action[]; /** The body has a field to type in, which takes focus. */ field?: boolean };
type Note = { id: number; text: React.ReactNode; tone: "ok" | "bad"; undo?: () => void };

const SETTINGS_KEY = "zanaris.play.settings.v1";
/** An invite from the address, kept for this browser tab until it is used, so a reload keeps it. */
const INVITE_KEY = "zanaris.play.invite";
const INVITE_FORMAT = /^[A-Za-z0-9_-]{6,64}$/;

const REGION_WORDS: Record<Region, string> = {
  main: "in the big area",
  below: "in the row along the bottom",
  side: "in the right-hand column",
};

/** What the bar and menus say a click will do, before it is made. */
function placementHint(p: Placement): string {
  switch (p.kind) {
    case "already":
      return p.region === "side" ? "open on the right" : p.region === "below" ? "open at the bottom" : "open";
    case "main":
      return "→ big area";
    case "side":
      return "→ right column";
    case "below":
      return "→ bottom row";
    case "full":
      return "no room";
  }
}

function placementTitle(name: string, p: Placement): string {
  switch (p.kind) {
    case "already":
      return `${name}: open in this tab. Click to show it.`;
    case "main":
      return `${name}: opens in the big area`;
    case "side":
      return `${name}: opens in the right-hand column`;
    case "below":
      return `${name}: opens in the row along the bottom`;
    case "full":
      return `${name}: no room in this tab. Close something first.`;
  }
}

let noteId = 0;

export default function PlayApp(props: Props) {
  const [stored, setStored] = useState<Stored>(() => ({ state: initialState(), saved: [] }));
  const [ready, setReady] = useState(false);
  const [nested, setNested] = useState(false);
  const [account, setAccount] = useState(props.account);
  const [invite, setInvite] = useState(props.invite);
  const [settings, setSettingsState] = useState<Settings>(() => ({ world: props.worlds[0]?.id ?? 1, nick: "", sound: true }));
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [preview, setPreview] = useState<ToolId | null>(null);
  const [flash, setFlash] = useState<{ key: string; seq: number }>({ key: "", seq: 0 });
  const [status, setStatus] = useState<Note>({ id: 0, text: "Point at anything in the bar to see where it opens.", tone: "ok" });
  const [toast, setToast] = useState<Note | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  // Each page pane's steps, by tab and tool, so a pane that moves keeps its ← →.
  const [trails] = useState(() => new Map<string, Trail>());

  const state = stored.state;
  const tab = activeTab(state);
  const gameTab = state.gameTab ? tabById(state, state.gameTab) : null;

  const setState = useCallback((next: State | ((prev: State) => State)) => {
    setStored((prev) => ({ ...prev, state: typeof next === "function" ? next(prev.state) : next }));
  }, []);

  /**
   * Says what just happened, in the status line along the bottom: lit for a
   * few seconds (with Undo, for a close), then quiet until the next thing. It
   * never floats over a pane, so it can never cover the game or its buttons.
   */
  const say = useCallback((text: React.ReactNode, tone: Note["tone"] = "ok", undo?: () => void) => {
    const note = { id: ++noteId, text, tone, undo };
    setStatus(note);
    setToast(note);
  }, []);
  const flashOn = useCallback((key: string) => setFlash((f) => ({ key, seq: f.seq + 1 })), []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast((t) => (t?.id === toast.id ? null : t)), toast.undo ? 8000 : 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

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
    const restored = restore(localStorage.getItem(STORAGE_KEY));
    setStored(restored);
    const where = restored.state.gameTab ? tabById(restored.state, restored.state.gameTab) : null;
    if (where && where.id !== restored.state.active) {
      setStatus({ id: ++noteId, tone: "ok", text: <>The game is starting at its login screen in the <b>{where.name}</b> tab (the green dot).</> });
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
  useEffect(() => {
    if (!ready || state.gameTab === null) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [ready, state.gameTab]);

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

  // An invite link lands on the Welcome box.
  const invitedOnce = useRef(false);
  useEffect(() => {
    if (!ready || invitedOnce.current || !invite || account) return;
    invitedOnce.current = true;
    setState((st) => openTool(st, "you").state);
    flashOn("you");
    say("You have an invite: open it from the Welcome pane on the right.");
    // The code stays in the Welcome pane; the address bar needn't keep it.
    if (window.location.search) window.history.replaceState(window.history.state, "", "/play");
  }, [ready, invite, account, setState, flashOn, say]);

  // ---- menus close on Escape, on a click elsewhere, and on a click into the game

  // A menu opened from the keyboard takes focus; Escape gives it back.
  const menuOpener = useRef<HTMLElement | null>(null);
  const menuKind = menu?.kind ?? null;
  useEffect(() => {
    if (!menuKind) {
      if (menuOpener.current && document.activeElement === document.body) menuOpener.current.focus();
      menuOpener.current = null;
      return;
    }
    if (!menuOpener.current && document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      menuOpener.current = document.activeElement;
    }
    const first = document.querySelector<HTMLElement>("[data-menu] [role=menuitem]:not(:disabled), [data-menu] input");
    first?.focus({ preventScroll: true });
  }, [menuKind]);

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
      } else if (renaming) setRenaming(null);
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
  }, [dialog, menu, renaming]);

  // ---- chat and timers live here so a pane closing never drops them

  const chat = useChat(props.chatMode);
  const chatHere = regionOf(tab, "chat") !== null;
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

  const appRef = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const [rect, setRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);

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

  const gameVisible = state.gameTab !== null && state.gameTab === state.active && slot !== null && rect !== null;

  // ---- actions

  const open = useCallback(
    (tool: ToolId) => {
      setMenu(null);
      setPreview(null);
      const name = tool === "you" && !account ? "Welcome" : toolName(tool);
      const placement = whereWouldOpen(state, tool);
      setState(openTool(state, tool).state);
      const untouched = state.gameTab === state.active ? " The game keeps running." : "";
      switch (placement.kind) {
        case "already":
          flashOn(tool);
          say(<><b>{name}</b> is already open {REGION_WORDS[placement.region]}: it’s the highlighted pane.</>);
          break;
        case "main":
          flashOn(tool);
          say(<><b>{name}</b> opened in the big area of this tab.</>);
          break;
        case "side":
          flashOn(tool);
          say(<><b>{name}</b> opened at the bottom of the right-hand column.{untouched}</>);
          break;
        case "below":
          flashOn(tool);
          say(<><b>{name}</b> opened in the row along the bottom{tab.side.length >= SIDE_MAX ? " (the right-hand column is full)" : ", where it was"}.{untouched}</>);
          break;
        case "full":
          flashOn("side");
          say(<>No room for <b>{name}</b> in this tab: the right-hand column and the bottom row are full. Close a pane with × first, or open it in a new tab with +. Nothing was replaced.</>, "bad");
          break;
      }
    },
    [state, setState, flashOn, say, account, tab.side.length],
  );

  const ask = useCallback((d: Dialog) => {
    setMenu(null);
    setDialog(d);
  }, []);

  /** Puts back what was there before a close, if the game is where it was then. */
  const undoTo = useCallback(
    (before: State) => () => {
      setState((now) => (now.gameTab === before.gameTab ? before : now));
      say("Put back.");
    },
    [setState, say],
  );

  const reopenHint = useCallback(
    (tool: ToolId): string => {
      if ((BAR_TOOLS as readonly string[]).includes(tool)) return "Open it again from the bar.";
      if (tool === "settings" || tool === "help") return "Open it again from the Zanaris menu.";
      if (tool === "you") return account ? "Open it again from your name at the top right." : "Open it again from Log in at the top right.";
      return account ? "Open it again from your name at the top right." : "";
    },
    [account],
  );

  const closePane = useCallback(
    (tool: ToolId) => {
      const before = state;
      setState(closeTool(state, tool));
      say(<>Closed <b>{tool === "you" && !account ? "Welcome" : toolName(tool)}</b>. {reopenHint(tool)}</>, "ok", undoTo(before));
    },
    [state, setState, say, reopenHint, undoTo, account],
  );

  const requestCloseGame = useCallback(() => {
    ask({
      title: "Close the game?",
      body: (
        <>
          <p>If you’re logged in to the game, you’ll be logged out.</p>
          <p className={s.dim}>Your tabs and panes stay as they are. You can start the game again from its tab.</p>
        </>
      ),
      actions: [
        { label: "Keep playing", tone: "quiet" },
        {
          label: "Close the game",
          tone: "red",
          run: () => {
            setState(closeGame);
            say("The game is closed. Start it again from its tab.");
          },
        },
      ],
    });
  }, [ask, setState, say]);

  const requestCloseTab = useCallback(
    (id: string) => {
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
              setState((st) => closeTab(moveGameHere(switchTab(st, other.id)), id));
              flashOn("game");
              say(<>Closed <b>{target.name}</b>. Your game moved to <b>{other.name}</b> and kept running.</>);
            },
          },
          {
            label: "Close tab and game",
            tone: "red",
            run: () => {
              setState((st) => closeTab(st, id));
              say(<>Closed <b>{target.name}</b> and the game.</>);
            },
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
      if (state.gameTab === null) {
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
          {
            label: `Switch to ${to.name}`,
            tone: "red",
            run: () => {
              setSettings({ world: id });
              say(<>The game is loading <b>{to.name}</b>.</>);
            },
          },
        ],
      });
    },
    [props.worlds, settings.world, state.gameTab, setSettings, ask, say, world],
  );

  const resetLayout = useCallback(() => {
    ask({
      title: "Reset tabs and layout?",
      body: <p>Your tabs go back to one Play tab. {state.gameTab ? "Your game keeps running and moves into it." : ""} Saved layouts stay.</p>,
      actions: [
        { label: "Cancel", tone: "quiet" },
        {
          label: "Reset",
          tone: "red",
          run: () => {
            const fresh = initialState();
            setState({ ...fresh, gameTab: state.gameTab === null ? null : fresh.active });
            say("Tabs reset.");
          },
        },
      ],
    });
  }, [ask, state.gameTab, setState, say]);

  const bringGameHere = useCallback(() => {
    if (state.gameTab === null) {
      setState(startGame);
      flashOn("game");
      say(<>The game is starting in <b>{tab.name}</b>.</>);
    } else {
      setState(moveGameHere);
      flashOn("game");
      say(<>Your game moved to <b>{tab.name}</b> and kept running.</>);
    }
  }, [state.gameTab, setState, flashOn, say, tab.name]);

  const showGame = useCallback((url?: URL) => {
    setMenu(null);
    const named = url ? props.worlds.find((w) => {
      try {
        return new URL(w.url).host === url.host;
      } catch {
        return false;
      }
    }) : undefined;
    if (named && named.id !== settings.world) {
      switchWorld(named.id); // asks first when the game is running
      return;
    }
    if (state.gameTab === null || !gameTab) {
      say("The game is closed. Start it from a tab with a place for it, or from the status line.", "bad");
      return;
    }
    setState((st) => switchTab(st, gameTab.id));
    flashOn("game");
    say(<>That link is the game, which is already running in <b>{gameTab.name}</b>. Here it is.</>);
  }, [state.gameTab, gameTab, setState, flashOn, say, props.worlds, settings.world, switchWorld]);

  const onSignedIn = useCallback(async () => {
    const me = await refreshAccount();
    setMenu(null);
    if (me) say(<>Signed in to the website as <b>{displayName(me.username)}</b>. To play, choose Existing User on the game screen.</>);
    else say("Signed in, but the account could not be read. Try again shortly.", "bad");
  }, [refreshAccount, say]);

  const signOut = useCallback(async () => {
    setMenu(null);
    await fetch("/api/account/logout", { method: "POST" }).catch(() => null);
    setAccount(null);
    say("Signed out of the website. The game wasn’t touched.");
  }, [say]);

  const newTabFrom = useCallback(
    (layout: Layout | SavedLayout) => {
      setMenu(null);
      const next = newTab(state, layout);
      setState(next);
      const made = activeTab(next);
      if (made.wantsGame && state.gameTab !== null) {
        say(<>New tab <b>{made.name}</b>. Your game is still in <b>{gameTab?.name}</b>: “Move the game here” brings it over without restarting it.</>);
      } else if (made.wantsGame) {
        say(<>New tab <b>{made.name}</b>, with the game starting in it.</>);
      } else {
        say(<>New tab <b>{made.name}</b>.{state.gameTab ? <> Your game is still in <b>{gameTab?.name}</b>.</> : null}</>);
      }
    },
    [state, setState, say, gameTab],
  );

  const moveToolTo = useCallback(
    (tool: ToolId, to: "below" | "side") => {
      setMenu(null);
      const r = moveTool(state, tool, to);
      const name = toolName(tool);
      if (!r.moved) {
        say(to === "side" ? "The right-hand column is full." : "No room to swap: the right-hand column is full.", "bad");
        return;
      }
      setState(r.state);
      flashOn(tool);
      if (to === "side") say(<><b>{name}</b> moved to the bottom of the right-hand column.</>);
      else say(<><b>{name}</b> moved to the row along the bottom.{tab.below && tab.below !== tool ? <> <b>{toolName(tab.below)}</b> went to the right-hand column.</> : null}</>);
    },
    [state, setState, say, flashOn, tab.below],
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
  }, [state.tabs.length]);
  useEffect(() => {
    tabsRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [state.active, state.tabs.length]);

  const ctx: PlayCtx = {
    say: (text: React.ReactNode) => say(text),
    hint: (tool: ToolId) => placementHint(whereWouldOpen(state, tool)),
    account,
    invite,
    gameTabName: gameTab?.name ?? null,
    open,
    openLogin: () => setMenu({ kind: "login" }),
    signOut,
    worlds: props.worlds,
    world: world?.id ?? 1,
    gameRunning: state.gameTab !== null,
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

  const placement = preview ? whereWouldOpen(state, preview) : null;
  const sideShown = tab.side.length > 0;
  const belowShown = tab.below !== null;
  const chatUnread = chatHere ? 0 : Object.values(chat.unread).reduce((a, b) => a + b, 0);

  function previewProps(tool: ToolId) {
    return {
      onMouseEnter: () => setPreview(tool),
      onMouseLeave: () => setPreview((p) => (p === tool ? null : p)),
      onFocus: () => setPreview(tool),
      onBlur: () => setPreview((p) => (p === tool ? null : p)),
    };
  }

  // A pane keeps the name it was opened as, wherever its links take it: the
  // name matches the lit button and the status line. Its toolbar shows where it is.
  function nameOf(tool: ToolId): string {
    if (tool === "you" && !account) return "Welcome";
    return toolName(tool);
  }

  function renderTool(tool: ToolId) {
    switch (tool) {
      case "you":
        return <div className={s.pb}><YouPane ctx={ctx} /></div>;
      case "chat":
        return <ChatPane ctx={ctx} />;
      case "hiscores":
        return <div className={s.pb}><HiscoresPane ctx={ctx} /></div>;
      case "worlds":
        return <div className={s.pb}><WorldsPane ctx={ctx} /></div>;
      case "timers":
        return <div className={s.pb}><TimersPane ctx={ctx} /></div>;
      case "news":
        return <NewsPane ctx={ctx} />;
      case "help":
        return <div className={s.pb}><HelpPane ctx={ctx} /></div>;
      case "settings":
        return <div className={s.pb}><SettingsPane ctx={ctx} /></div>;
      default: {
        const path = pathFor(tool);
        if (!path) return <div className={s.pb}>Nothing to show.</div>;
        return (
          <PagePane
            start={path}
            saved={trails.get(`${tab.id}:${String(tool)}`)}
            gameHosts={gameHosts}
            onTrail={(t) => trails.set(`${tab.id}:${String(tool)}`, t)}
            onLoaded={refreshSoon}
            onGameLink={showGame}
          />
        );
      }
    }
  }

  function renderPane(tool: ToolId, region: Region, index = 0) {
    const name = nameOf(tool);
    const ring = placement?.kind === "already" && preview === tool ? "Already open here: clicking highlights it" : null;
    return (
      <Pane
        key={`${tab.id}:${String(tool)}`}
        label={name}
        page={pathFor(tool) !== null}
        flash={flash.key === tool ? flash.seq : 0}
        ring={ring}
        header={
          <>
            <img src={iconFor(tool)} alt="" />
            <span className={s.pn}>{name}</span>
            {tool === "you" && account ? <span className={s.pm}>{displayName(account.username)}</span> : null}
            <span className={s.psp} />
            <button
              type="button"
              className={s.pbtn}
              data-menu-trigger
              aria-haspopup="menu"
              title="Move this pane"
              aria-label={`Move ${name}`}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setMenu((m) => (m?.kind === "pane" && m.tool === tool ? null : { kind: "pane", tool, region, index, x: r.right, y: r.bottom }));
              }}
            >
              Move ▾
            </button>
            <button type="button" className={s.pbtn} title={`Close ${name}`} aria-label={`Close ${name}`} onClick={() => closePane(tool)}>
              ×
            </button>
          </>
        }
      >
        {renderTool(tool)}
      </Pane>
    );
  }

  function renderMain() {
    if (tab.wantsGame) {
      if (state.gameTab === tab.id) {
        return (
          <Pane
            label="Game"
            page={false}
            flash={flash.key === "game" ? flash.seq : 0}
            ring={null}
            header={
              <>
                <img src="/play/img/appicon.png" alt="" />
                <span className={s.pn}>Game</span>
                <span className={s.pm}>
                  {world ? `${world.name} · ${world.region}` : "No world"} <span className={s.faint}>· keeps running while you open other things</span>
                </span>
                <span className={s.psp} />
                <button type="button" className={s.pbtn} onClick={() => open("worlds")} title="See the worlds and switch">
                  <span className={s.pbtnText}>Worlds</span>
                </button>
                <button type="button" className={s.pbtn} onClick={requestCloseGame} title="Close the game (asks first)" aria-label="Close the game">
                  <span className={s.pbtnText}>Close game</span>
                </button>
              </>
            }
          >
            <div className={s.gameSlot} ref={setSlot} />
          </Pane>
        );
      }
      if (state.gameTab !== null && gameTab) {
        return (
          <Empty title="Your game is in another tab">
            <p>
              It’s running in the <b>{gameTab.name}</b> tab (the one with the green dot). This tab has a place for it: moving it here doesn’t restart it.
            </p>
            <div className={s.row}>
              <button type="button" className={s.btn} onClick={() => { setState((st) => switchTab(st, gameTab.id)); flashOn("game"); }}>
                Go to {gameTab.name}
              </button>
              <button type="button" className={s.btn} onClick={bringGameHere}>
                Move the game here
              </button>
            </div>
          </Empty>
        );
      }
      return (
        <Empty title="The game is closed">
          <p>Start it here. It opens on {world?.name ?? "the first world"}, at the login screen.</p>
          <div className={s.row}>
            <button type="button" className={`${s.btn} ${s.btnRed}`} onClick={bringGameHere}>
              Start the game
            </button>
          </div>
        </Empty>
      );
    }
    if (tab.main) return renderPane(tab.main, "main");
    if (placement?.kind === "main" && preview) return <div className={s.ghost}>{toolName(preview)} will open here</div>;
    return (
      <Empty title="This tab is empty">
        <p>Click anything in the bar above (Chat, Hiscores, Worlds…) and it opens here, in the big area. More go in a column on the right.</p>
        <p className={s.dim}>
          {state.gameTab !== null && gameTab ? <>Your game is running in <b>{gameTab.name}</b>. </> : null}
          <button type="button" className={s.linkBtn} onClick={bringGameHere}>
            {state.gameTab !== null ? "Move the game here" : "Start the game here"}
          </button>
        </p>
      </Empty>
    );
  }

  const menuItem = (opts: { icon?: string; label: React.ReactNode; hint?: string; onClick: () => void; preview?: ToolId; k?: string; disabled?: boolean }) => (
    <button type="button" role="menuitem" className={s.menuI} disabled={opts.disabled} onClick={opts.onClick} {...(opts.preview ? previewProps(opts.preview) : {})}>
      {opts.icon ? <img src={opts.icon} alt="" /> : <span className={s.menuK}>{opts.k ?? ""}</span>}
      <span>{opts.label}</span>
      {opts.hint ? <span className={s.menuR}>{opts.hint}</span> : null}
    </button>
  );
  const hintFor = (tool: ToolId) => placementHint(whereWouldOpen(state, tool));
  const logTool = account ? (`page:/adventurer/${account.username}` as ToolId) : null;

  // Where the dashed box goes when the place it would land is not drawn yet.
  const overlayGhost =
    preview && placement?.kind === "side" && !sideShown ? (
      <div className={`${s.ghost} ${s.ghostSide}`}>{toolName(preview)} will open here</div>
    ) : preview && placement?.kind === "below" && !belowShown ? (
      <div className={`${s.ghost} ${s.ghostBelow}`} style={{ right: sideShown ? "calc(var(--side) + 8px)" : 4 }}>
        {toolName(preview)} will open here
      </div>
    ) : null;

  return (
    <div className={s.app} ref={appRef}>
      {/* ---------------- the top row ---------------- */}
      <div className={s.bar}>
        <button type="button" className={s.appbtn} data-menu-trigger aria-haspopup="menu" aria-expanded={menu?.kind === "app"} onClick={() => setMenu((m) => (m?.kind === "app" ? null : { kind: "app" }))}>
          <img src="/play/img/appicon.png" alt="" />
          Zanaris <span className={s.caret}>▼</span>
        </button>
        <span className={s.vsep} />
        <div className={s.tabsWrap}>
          <div className={s.tabs} role="tablist" aria-label="Your tabs" ref={tabsRef}>
            {state.tabs.map((t) => (
              <TabButton
                key={t.id}
                tab={t}
                active={t.id === state.active}
                hasGame={t.id === state.gameTab}
                only={state.tabs.length === 1}
                renaming={renaming === t.id}
                onSelect={() => {
                  setState((st) => switchTab(st, t.id));
                  if (t.id === state.gameTab && t.id !== state.active) say(<>Back to <b>{t.name}</b>, where your game is.</>);
                }}
                onClose={() => requestCloseTab(t.id)}
                onMenu={(x) => setMenu({ kind: "tab", id: t.id, x })}
                onRename={(name) => {
                  setRenaming(null);
                  if (name.trim() && name.trim() !== t.name) {
                    setState((st) => renameTab(st, t.id, name));
                    say(<>Renamed the tab to <b>{name.trim().slice(0, 24)}</b>.</>);
                  }
                }}
                onStartRename={() => setRenaming(t.id)}
              />
            ))}
          </div>
          {tabsOverflow ? (
            <button type="button" className={s.plus} data-menu-trigger aria-haspopup="menu" aria-expanded={menu?.kind === "tabs"} title="All your tabs" aria-label="All your tabs" onClick={() => setMenu((m) => (m?.kind === "tabs" ? null : { kind: "tabs" }))}>
              ▾
            </button>
          ) : null}
          <button type="button" className={s.plus} data-menu-trigger aria-haspopup="menu" aria-expanded={menu?.kind === "new"} title="New tab" aria-label="New tab" onClick={() => setMenu((m) => (m?.kind === "new" ? null : { kind: "new" }))}>
            +
          </button>
        </div>
        <span className={s.vsep} />
        <span className={s.stripLabel}>{tab.wantsGame ? "Beside the game:" : "In this tab:"}</span>
        <div className={s.tools} role="toolbar" aria-label="What you can open in this tab">
          {BAR_TOOLS.map((tool) => {
            const p = whereWouldOpen(state, tool);
            const lit = p.kind === "already";
            const badge = tool === "timers" && doneTimers ? `${doneTimers} done` : tool === "chat" && chatUnread ? `${chatUnread} new` : "";
            return (
              <button key={tool} type="button" className={s.tool} aria-label={`${toolName(tool)}${badge ? `, ${badge}` : ""}`} aria-pressed={lit} title={placementTitle(toolName(tool), p)} onClick={() => open(tool)} {...previewProps(tool)}>
                <img src={iconFor(tool)} alt="" />
                <span className={s.toolName}>{toolName(tool)}</span>
                {badge ? <span className={s.badge}>{badge}</span> : null}
              </button>
            );
          })}
        </div>
        {account ? (
          <button type="button" className={s.who} aria-label={`You: ${displayName(account.username)}${account.unread ? `, ${account.unread} new messages` : ""}`} data-menu-trigger aria-haspopup="menu" aria-expanded={menu?.kind === "you"} onClick={() => setMenu((m) => (m?.kind === "you" ? null : { kind: "you" }))}>
            <ChatheadFace look={account.look} size={28} />
            <span className={s.whoName}>{displayName(account.username)}</span>
            {account.unread ? <span className={s.new}>{account.unread} new</span> : null}
            <span className={s.caret}>▼</span>
          </button>
        ) : (
          <button type="button" className={s.login} data-menu-trigger aria-haspopup="dialog" aria-expanded={menu?.kind === "login"} onClick={() => setMenu((m) => (m?.kind === "login" ? null : { kind: "login" }))}>
            Log in
          </button>
        )}

        {/* ---------------- menus that hang from the bar ---------------- */}
        {menu?.kind === "app" ? (
          <div className={s.menu} data-menu role="menu" style={{ left: 6, top: 40 }}>
            {menuItem({ icon: iconFor("help"), label: "How this window works", hint: hintFor("help"), onClick: () => open("help"), preview: "help" })}
            {menuItem({ icon: iconFor("settings"), label: "Settings", hint: hintFor("settings"), onClick: () => open("settings"), preview: "settings" })}
            {menuItem({ icon: iconFor("page:/rules"), label: "Rules", hint: hintFor("page:/rules"), onClick: () => open("page:/rules"), preview: "page:/rules" })}
            <div className={s.menuS} />
            <a role="menuitem" className={s.menuI} href={KIT_RELEASES_URL} target="_blank" rel="noopener" onClick={() => setMenu(null)}>
              <span className={s.menuK}>⇩</span>
              <span>Get Zanaris Kit for desktop</span>
              <span className={s.menuR}>↗ new browser tab</span>
            </a>
            <a role="menuitem" className={s.menuI} href="/" target="_blank" rel="noopener" onClick={() => setMenu(null)}>
              <span className={s.menuK}>⌂</span>
              <span>The website</span>
              <span className={s.menuR}>↗ new browser tab</span>
            </a>
            <div className={s.menuS} />
            {menuItem({ k: "↺", label: "Reset tabs and layout…", hint: "asks first", onClick: resetLayout })}
          </div>
        ) : null}

        {menu?.kind === "tabs" ? (
          <div className={s.menu} data-menu role="menu" style={{ left: 120, top: 40 }}>
            <div className={s.menuH}>Your tabs</div>
            {state.tabs.map((t) => (
              <Fragment key={t.id}>
              {menuItem({
                k: t.id === state.active ? "✓" : "",
                label: (
                  <>
                    {t.name} {t.id === state.gameTab ? <span className={s.gameDot} title="Your game is here" /> : null}
                  </>
                ),
                hint: t.id === state.gameTab ? "game" : undefined,
                onClick: () => {
                  setState((st) => switchTab(st, t.id));
                  setMenu(null);
                },
              })}
              </Fragment>
            ))}
          </div>
        ) : null}

        {menu?.kind === "new" ? (
          <div className={s.menu} data-menu role="menu" style={{ right: account ? 640 : 560, top: 40, width: 330 }}>
            <div className={s.menuH}>New tab from a layout</div>
            {LAYOUTS.map((layout) => (
              <button key={layout.id} type="button" role="menuitem" className={`${s.menuI} ${s.layoutRow}`} onClick={() => newTabFrom(layout)}>
                <Mini layout={layout} />
                <span className={s.layoutText}>
                  {layout.name}
                  <small>{layout.holds}</small>
                </span>
              </button>
            ))}
            {stored.saved.length ? <div className={s.menuH}>Your saved layouts</div> : null}
            {stored.saved.map((layout, i) => (
              <div key={`${layout.name}-${i}`} className={s.row} style={{ paddingRight: 8 }}>
                <button type="button" role="menuitem" className={`${s.menuI} ${s.layoutRow}`} onClick={() => newTabFrom(layout)}>
                  <Mini layout={layout} />
                  <span className={s.layoutText}>
                    {layout.name}
                    <small>{describeLayout(layout)}</small>
                  </span>
                </button>
                <button
                  type="button"
                  className={s.pbtn}
                  aria-label={`Forget the saved layout ${layout.name}`}
                  title="Forget this saved layout"
                  onClick={() => setStored((st) => ({ ...st, saved: st.saved.filter((_, j) => j !== i) }))}
                >
                  ×
                </button>
              </div>
            ))}
            <div className={s.menuS} />
            <p className={s.menuNote}>
              Opens as a new tab beside your others.{" "}
              {state.gameTab && gameTab ? <>Your game stays in <b>{gameTab.name}</b>; you can move it into the new tab without restarting it.</> : "A layout with the game starts it."}
            </p>
          </div>
        ) : null}

        {menu?.kind === "tab" ? (
          <TabMenu
            tab={tabById(state, menu.id)}
            x={menu.x}
            hasGame={menu.id === state.gameTab}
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
            onClose={() => {
              setMenu(null);
              requestCloseTab(menu.id);
            }}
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
            {menuItem({ icon: iconFor("you"), label: "You", hint: hintFor("you"), onClick: () => open("you"), preview: "you" })}
            {menuItem({ icon: iconFor("page:/messages"), label: <>Messages{account.unread ? <span className={s.new}> · {account.unread} new</span> : null}</>, hint: hintFor("page:/messages"), onClick: () => open("page:/messages"), preview: "page:/messages" })}
            {logTool ? menuItem({ icon: iconFor(logTool), label: "Adventurer Log", hint: hintFor(logTool), onClick: () => open(logTool), preview: logTool }) : null}
            {menuItem({ icon: iconFor("page:/account/records"), label: "Records", hint: hintFor("page:/account/records"), onClick: () => open("page:/account/records"), preview: "page:/account/records" })}
            {account.invitesEnabled ? menuItem({ icon: iconFor("page:/account/invites"), label: "Invite a friend", hint: hintFor("page:/account/invites"), onClick: () => open("page:/account/invites"), preview: "page:/account/invites" }) : null}
            {menuItem({ icon: iconFor("page:/account"), label: "Account settings", hint: hintFor("page:/account"), onClick: () => open("page:/account"), preview: "page:/account" })}
            <div className={s.menuS} />
            {menuItem({ k: "⎋", label: "Sign out of the website", hint: "game unaffected", onClick: () => void signOut() })}
          </div>
        ) : null}

        {menu?.kind === "login" && !account ? (
          <div data-menu>
            <LoginMenu style={{ right: 6, top: 40 }} onSignedIn={onSignedIn} onInvite={() => open("you")} />
          </div>
        ) : null}
      </div>

      {/* ---------------- the tab’s body ---------------- */}
      <div className={`${s.body} ${belowShown ? "" : s.noBelow} ${sideShown ? "" : s.noSide}`}>
        <div className={s.mainArea}>{renderMain()}</div>
        {belowShown && tab.below ? <div className={s.belowArea}>{renderPane(tab.below, "below")}</div> : null}
        {sideShown ? (
          <div className={s.sideArea}>
            {tab.side.map((tool, i) => renderPane(tool, "side", i))}
            {placement?.kind === "side" && preview ? <div className={s.ghost}>{toolName(preview)} will open here</div> : null}
            {placement?.kind === "full" ? (
              <div className={s.ghostRing}>
                <span>No room: close one (×) first</span>
              </div>
            ) : null}
            <FlashBox on={flash.key === "side"} seq={flash.seq} />
          </div>
        ) : null}
        {overlayGhost}
      </div>

      {/* ---------------- the status line ---------------- */}
      <div className={s.status}>
        <span className={`${s.statusMsg} ${status.tone === "bad" ? s.bad : ""} ${toast?.id === status.id ? s.statusNew : ""}`} role="status" aria-live="polite" key={status.id}>
          {status.text}
        </span>
        {toast?.undo && toast.id === status.id ? (
          <button
            type="button"
            className={s.statusUndo}
            onClick={() => {
              toast.undo?.();
              setToast(null);
            }}
          >
            Undo
          </button>
        ) : null}
        <span className={s.statusGame}>
          {state.gameTab !== null && gameTab ? (
            <>
              <span className={s.gameDot} />
              Game running in{" "}
              {state.gameTab === state.active ? (
                <b>this tab</b>
              ) : (
                <>
                  <button type="button" className={s.linkBtn} onClick={() => { setState((st) => switchTab(st, gameTab.id)); flashOn("game"); }}>
                    {gameTab.name}
                  </button>
                  {" · "}
                  <button type="button" className={s.linkBtn} onClick={bringGameHere}>
                    move it here
                  </button>
                </>
              )}
              {world ? <> · {world.name}</> : null}
            </>
          ) : (
            <>
              <span className={s.faint}>Game closed</span>
              {" · "}
              <button type="button" className={s.linkBtn} onClick={bringGameHere}>
                start it here
              </button>
            </>
          )}
        </span>
      </div>

      {/* ---------------- a pane’s Move menu ---------------- */}
      {menu?.kind === "pane" ? (
        <div className={s.menu} data-menu role="menu" style={{ position: "fixed", left: Math.max(8, Math.min(menu.x - 250, window.innerWidth - 270)), top: menu.y + 4, minWidth: 250 }}>
          <div className={s.menuH}>{nameOf(menu.tool)}</div>
          {menu.region === "side" ? (
            <>
              {menuItem({ k: "▲", label: "Up the column", disabled: menu.index === 0, onClick: () => { setState((st) => reorderSide(st, menu.tool, -1)); setMenu(null); } })}
              {menuItem({ k: "▼", label: "Down the column", disabled: menu.index >= tab.side.length - 1, onClick: () => { setState((st) => reorderSide(st, menu.tool, 1)); setMenu(null); } })}
              {menuItem({
                k: "⬓",
                label: "To the row along the bottom",
                hint: tab.below ? `swaps with ${toolName(tab.below)}` : undefined,
                onClick: () => moveToolTo(menu.tool, "below"),
              })}
            </>
          ) : (
            menuItem({ k: "◨", label: "To the right-hand column", hint: tab.side.length >= SIDE_MAX ? "column full" : undefined, disabled: tab.side.length >= SIDE_MAX, onClick: () => moveToolTo(menu.tool, "side") })
          )}
          <div className={s.menuS} />
          {menuItem({ k: "×", label: "Close", onClick: () => { setMenu(null); closePane(menu.tool); } })}
        </div>
      ) : null}

      {/* ---------------- the game: one frame for the life of the page ---------------- */}
      {ready && state.gameTab !== null && gameSrc ? (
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
            <h2>{dialog.title}</h2>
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

function Pane({ label, header, children, flash, ring, page }: { label: string; header: React.ReactNode; children: React.ReactNode; flash: number; ring: string | null; page: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !flash) return;
    el.scrollIntoView({ block: "nearest" });
    el.classList.remove(s.flash);
    void el.offsetWidth;
    el.classList.add(s.flash);
  }, [flash]);
  return (
    <section className={`${s.pane} ${page ? s.panePage : ""}`} ref={ref} aria-label={label}>
      <header className={s.ph}>{header}</header>
      {children}
      {ring ? (
        <div className={s.ghostRing}>
          <span>{ring}</span>
        </div>
      ) : null}
    </section>
  );
}

function FlashBox({ on, seq }: { on: boolean; seq: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    el.classList.remove(s.flash);
    void el.offsetWidth;
    el.classList.add(s.flash);
  }, [on, seq]);
  return <div ref={ref} className={s.flashBox} aria-hidden />;
}

function Empty({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={s.pane}>
      <div className={s.empty}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

function TabButton({
  tab,
  active,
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
      {hasGame ? <span className={s.gameDot} title="Your game is in this tab" /> : null}
      {renaming ? (
        <input
          className={s.tabRename}
          autoFocus
          aria-label="Tab name"
          defaultValue={tab.name}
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
        ✕
      </button>
    </div>
  );
}

function TabMenu({ tab, x, hasGame, onRename, onSave, onClose }: { tab: Tab | null; x: number; hasGame: boolean; onRename: () => void; onSave: () => void; onClose: () => void }) {
  if (!tab) return null;
  return (
    <div className={s.menu} data-menu role="menu" style={{ left: Math.max(6, x - 20), top: 40, minWidth: 230 }}>
      <div className={s.menuH}>{tab.name}</div>
      <button type="button" role="menuitem" className={s.menuI} onClick={onRename}>
        <span className={s.menuK}>✎</span>
        <span>Rename</span>
      </button>
      <button type="button" role="menuitem" className={s.menuI} onClick={onSave}>
        <span className={s.menuK}>★</span>
        <span>Save as a layout</span>
        <span className={s.menuR}>appears under +</span>
      </button>
      <div className={s.menuS} />
      <button type="button" role="menuitem" className={s.menuI} onClick={onClose}>
        <span className={s.menuK}>✕</span>
        <span>Close tab</span>
        {hasGame ? <span className={s.menuR}>asks first: game</span> : null}
      </button>
    </div>
  );
}

function Mini({ layout }: { layout: { wantsGame: boolean; main: ToolId | null; below: ToolId | null; side: readonly ToolId[] } }) {
  const hasMain = layout.wantsGame || layout.main !== null;
  return (
    <span className={s.mini} aria-hidden>
      <i className={layout.wantsGame ? s.miniGame : hasMain ? "" : s.miniNone} />
      <i className={layout.side.length ? "" : s.miniNone} style={{ gridRow: "1 / span 2", gridColumn: 2 }} />
      <i className={layout.below ? "" : s.miniNone} />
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
    /* no sound: the note under the bar still says it */
  }
}
