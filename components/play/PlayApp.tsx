"use client";

/* eslint-disable @next/next/no-img-element --
   Kit sprites and chatheads: pixel art at its exact size, a few hundred bytes
   each. `next/image` would re-encode and lazy-load them for nothing; the
   site’s own exemption (components/site/Tile.tsx) is for the same reason. */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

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
import {
  ChatPane,
  HelpPane,
  HiscoresPane,
  NewsPane,
  PagePane,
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
 *    tab, and switching world end it, and each asks first.
 * 2. Nothing replaces anything. A tool opens in an empty place or not at all.
 * 3. Every action says where it went: the bar previews the spot before you
 *    click, the pane flashes after, and the status line says it in words.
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
  | { kind: "tab"; id: string; x: number; y: number };

type Action = { label: string; tone?: "red" | "quiet"; run?: () => void };
type Dialog = { title: string; body: React.ReactNode; actions: Action[] };
type Status = { text: React.ReactNode; tone: "ok" | "bad" };

const SETTINGS_KEY = "zanaris.play.settings.v1";

const REGION_WORDS: Record<Region, string> = {
  main: "in the big area",
  below: "along the bottom",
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
    case "full":
      return "column full";
  }
}

export default function PlayApp(props: Props) {
  const [stored, setStored] = useState<Stored>(() => ({ state: initialState(), saved: [] }));
  const [ready, setReady] = useState(false);
  const [nested, setNested] = useState(false);
  const [account, setAccount] = useState(props.account);
  const [settings, setSettingsState] = useState<Settings>(() => ({ world: props.worlds[0]?.id ?? 1, nick: "", sound: true }));
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [preview, setPreview] = useState<ToolId | null>(null);
  const [flash, setFlash] = useState<{ key: string; seq: number }>({ key: "", seq: 0 });
  const [status, setStatus] = useState<Status>({ text: "Welcome. Point at anything in the bar to see where it opens.", tone: "ok" });
  const [renaming, setRenaming] = useState<string | null>(null);
  const [pagePaths, setPagePaths] = useState<Record<string, string>>({});
  const [frames] = useState(() => new Map<string, { current: HTMLIFrameElement | null }>());

  const state = stored.state;
  const tab = activeTab(state);
  const gameTab = state.gameTab ? tabById(state, state.gameTab) : null;

  const setState = useCallback((next: State | ((prev: State) => State)) => {
    setStored((prev) => ({ ...prev, state: typeof next === "function" ? next(prev.state) : next }));
  }, []);

  const say = useCallback((text: React.ReactNode, tone: Status["tone"] = "ok") => setStatus({ text, tone }), []);
  const flashOn = useCallback((key: string) => setFlash((f) => ({ key, seq: f.seq + 1 })), []);

  // ---- load what this browser kept; refuse to run inside a frame of ourselves

  // What the browser kept is only readable after hydration, so the first
  // render is always the default and this effect replaces it.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (window.top !== window.self) {
      setNested(true);
      return;
    }
    setStored(restore(localStorage.getItem(STORAGE_KEY)));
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
  }, [props.worlds]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (ready) localStorage.setItem(STORAGE_KEY, store(stored));
  }, [ready, stored]);

  useEffect(() => {
    if (ready) localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [ready, settings]);

  const setSettings = useCallback((next: Partial<Settings>) => setSettingsState((cur) => ({ ...cur, ...next })), []);

  // An invite link lands on the Welcome box.
  const invitedOnce = useRef(false);
  useEffect(() => {
    if (!ready || invitedOnce.current || !props.invite || account) return;
    invitedOnce.current = true;
    setState((st) => openTool(st, "you").state);
    flashOn("you");
    say("You have an invite: it’s in the You pane on the right.");
  }, [ready, props.invite, account, setState, flashOn, say]);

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

  // ---- menus close on Escape, on a click elsewhere, and on a click into the game

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (dialog) setDialog(null);
      else if (menu) setMenu(null);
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
  }, [dialog, menu, renaming]);

  // ---- chat and timers live here so a pane closing never drops them

  const chat = useChat(props.chatMode);
  const timers = useTimers(
    useCallback(
      (timer: Timer) => {
        say(<>Timer <b>{timer.name}</b> finished.</>);
        if (settings.sound) beep();
      },
      [say, settings.sound],
    ),
  );

  // ---- the game

  const world = props.worlds.find((w) => w.id === settings.world) ?? props.worlds[0] ?? null;
  const gameSrc = useMemo(() => {
    if (props.gameUrl) return `${props.gameUrl}${props.gameUrl.includes("?") ? "&" : "?"}world=${world?.id ?? 1}`;
    return world ? clientUrl(world.url, true) : null;
  }, [props.gameUrl, world]);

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
      const name = toolName(tool);
      const placement = whereWouldOpen(state, tool);
      const { state: next } = openTool(state, tool);
      setState(next);
      const inGameTab = state.gameTab === state.active;
      const untouched = inGameTab ? " Your game wasn’t touched." : "";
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
        case "full":
          flashOn("side");
          say(<>The right-hand column is full ({SIDE_MAX}). Close a pane with × to make room for <b>{name}</b>: nothing was replaced.</>, "bad");
          break;
      }
    },
    [state, setState, flashOn, say],
  );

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
        setState((st) => closeTab(st, id));
        say(<>Closed the <b>{target.name}</b> tab.</>);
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
    [state, setState, ask, say, flashOn],
  );

  const switchWorld = useCallback(
    (id: number) => {
      const to = props.worlds.find((w) => w.id === id);
      if (!to || id === settings.world) return;
      if (state.gameTab === null) {
        setSettings({ world: id });
        say(<>The game will open on <b>{to.name}</b>.</>);
        return;
      }
      ask({
        title: `Switch to ${to.name}?`,
        body: <p>The game reloads to change world. If you’re logged in, you’ll be logged out first.</p>,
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

  const refreshAccount = useCallback(async () => {
    const response = await fetch("/api/play/me", { cache: "no-store" });
    const body = (await response.json().catch(() => null)) as { account: PlayAccount | null } | null;
    setAccount(body?.account ?? null);
    return body?.account ?? null;
  }, []);

  const onSignedIn = useCallback(async () => {
    const me = await refreshAccount();
    setMenu(null);
    if (me) say(<>Signed in to the website as <b>{displayName(me.username)}</b>. The game has its own login, so it wasn’t touched.</>);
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

  const ctx: PlayCtx = {
    account,
    invite: props.invite,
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
  const sideShown = tab.side.length > 0 || placement?.kind === "side";
  const belowShown = tab.below !== null;
  const doneTimers = timers.timers.filter((t) => t.done).length;
  const chatHere = regionOf(tab, "chat") !== null;
  const chatUnread = chatHere ? 0 : Object.values(chat.unread).reduce((a, b) => a + b, 0);

  function previewProps(tool: ToolId) {
    return {
      onMouseEnter: () => setPreview(tool),
      onMouseLeave: () => setPreview((p) => (p === tool ? null : p)),
      onFocus: () => setPreview(tool),
      onBlur: () => setPreview((p) => (p === tool ? null : p)),
    };
  }

  function frameFor(tool: ToolId) {
    const key = String(tool);
    let ref = frames.get(key);
    if (!ref) {
      ref = { current: null };
      frames.set(key, ref);
    }
    return ref;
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
          <div className={s.pbFlush}>
            <PagePane path={path} frameRef={frameFor(tool)} onPath={(p) => setPagePaths((cur) => ({ ...cur, [String(tool)]: p }))} />
          </div>
        );
      }
    }
  }

  function renderPane(tool: ToolId, region: Region, index = 0) {
    const name = toolName(tool);
    const isPage = pathFor(tool) !== null;
    const current = pagePaths[String(tool)] ?? pathFor(tool) ?? "";
    const frame = isPage ? frameFor(tool) : null;
    const step = (go: "back" | "forward" | "reload") => {
      const w = frame?.current?.contentWindow;
      if (!w) return;
      try {
        if (go === "reload") w.location.reload();
        else w.history[go]();
      } catch {
        /* not ours to steer */
      }
    };
    const ring =
      placement?.kind === "already" && preview === tool ? "Already open here: clicking highlights it" : null;
    const lastSide = index === tab.side.length - 1;
    return (
      <Pane
        key={String(tool)}
        label={name}
        flash={flash.key === tool ? flash.seq : 0}
        ring={ring}
        header={
          <>
            <img src={iconFor(tool)} alt="" />
            <span className={s.pn}>{name}</span>
            {isPage ? <span className={s.pm}>{current}</span> : null}
            {tool === "you" && account ? <span className={s.pm}>{displayName(account.username)}</span> : null}
            <span className={s.psp} />
            {isPage ? (
              <>
                <button type="button" className={s.pbtn} title="Back, in this pane" aria-label={`Back in ${name}`} onClick={() => step("back")}>←</button>
                <button type="button" className={s.pbtn} title="Forward, in this pane" aria-label={`Forward in ${name}`} onClick={() => step("forward")}>→</button>
                <button type="button" className={s.pbtn} title="Reload this pane" aria-label={`Reload ${name}`} onClick={() => step("reload")}>↻</button>
                <a className={s.pbtn} href={current} target="_blank" rel="noopener" title="Open this page in a new browser tab" aria-label={`Open ${name} in a new browser tab`}>↗</a>
              </>
            ) : null}
            {region === "side" ? (
              <>
                <button type="button" className={s.pbtn} disabled={index === 0} title="Move up the column" aria-label={`Move ${name} up`} onClick={() => setState((st) => reorderSide(st, tool, -1))}>▲</button>
                <button type="button" className={s.pbtn} disabled={lastSide} title="Move down the column" aria-label={`Move ${name} down`} onClick={() => setState((st) => reorderSide(st, tool, 1))}>▼</button>
                <button
                  type="button"
                  className={s.pbtn}
                  title={tab.wantsGame ? "Move under the game" : "Move to the bottom row"}
                  aria-label={`Move ${name} to the bottom row`}
                  onClick={() => {
                    const r = moveTool(state, tool, "below");
                    if (!r.moved) return say("No room to swap: the column is full.", "bad");
                    setState(r.state);
                    flashOn(tool);
                    say(<><b>{name}</b> moved {REGION_WORDS.below}.{tab.below ? <> <b>{toolName(tab.below)}</b> went to the right-hand column.</> : null}</>);
                  }}
                >
                  ⤓
                </button>
              </>
            ) : (
              <button
                type="button"
                className={s.pbtn}
                disabled={tab.side.length >= SIDE_MAX}
                title={tab.side.length >= SIDE_MAX ? "The right-hand column is full" : "Move to the right-hand column"}
                aria-label={`Move ${name} to the right-hand column`}
                onClick={() => {
                  const r = moveTool(state, tool, "side");
                  if (!r.moved) return say("The right-hand column is full.", "bad");
                  setState(r.state);
                  flashOn(tool);
                  say(<><b>{name}</b> moved to the bottom of the right-hand column.</>);
                }}
              >
                ⇥
              </button>
            )}
            <button
              type="button"
              className={s.pbtn}
              title={`Close ${name}`}
              aria-label={`Close ${name}`}
              onClick={() => {
                setState((st) => closeTool(st, tool));
                say(<>Closed <b>{name}</b>. Open it again from the bar.</>);
              }}
            >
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
            flash={flash.key === "game" ? flash.seq : 0}
            ring={null}
            header={
              <>
                <img src="/play/img/appicon.png" alt="" />
                <span className={s.pn}>Game</span>
                <span className={s.pm}>
                  {world ? `${world.name} · ${world.region}` : "No world"} <span className={s.faint}>· nothing you open replaces it</span>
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
              It’s running in the <b>{gameTab.name}</b> tab. This tab has a place for it: moving it here doesn’t restart it.
            </p>
            <div className={s.row}>
              <button type="button" className={s.btn} onClick={() => { setState((st) => switchTab(st, gameTab.id)); flashOn("game"); }}>
                Go to {gameTab.name}
              </button>
              <button type="button" className={`${s.btn} ${s.btnRed}`} onClick={() => { setState(moveGameHere); flashOn("game"); say(<>Your game moved to <b>{tab.name}</b> and kept running.</>); }}>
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
            <button type="button" className={`${s.btn} ${s.btnRed}`} onClick={() => { setState(startGame); flashOn("game"); say("The game is starting."); }}>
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
        <p>
          Click anything in the bar above (Chat, Hiscores, Worlds…) and it opens here, in the big area. More go in a column on the right.
        </p>
        {state.gameTab !== null && gameTab ? (
          <p className={s.dim}>
            Your game is still running in <b>{gameTab.name}</b>.{" "}
            <button type="button" className={s.linkBtn} onClick={() => { setState(moveGameHere); flashOn("game"); say(<>Your game moved to <b>{tab.name}</b> and kept running.</>); }}>
              Move it here
            </button>
          </p>
        ) : (
          <button type="button" className={s.btn} onClick={() => { setState(startGame); flashOn("game"); say("The game is starting."); }}>
            Start the game here
          </button>
        )}
      </Empty>
    );
  }

  const menuItem = (opts: { icon?: string; label: React.ReactNode; hint?: string; onClick: () => void; preview?: ToolId; k?: string }) => (
    <button type="button" className={s.menuI} onClick={opts.onClick} {...(opts.preview ? previewProps(opts.preview) : {})}>
      {opts.icon ? <img src={opts.icon} alt="" /> : <span className={s.menuK}>{opts.k ?? ""}</span>}
      <span>{opts.label}</span>
      {opts.hint ? <span className={s.menuR}>{opts.hint}</span> : null}
    </button>
  );
  const hintFor = (tool: ToolId) => placementHint(whereWouldOpen(state, tool));

  return (
    <div className={s.app} ref={appRef}>
      {/* ---------------- the top row ---------------- */}
      <div className={s.bar}>
        <button type="button" className={s.appbtn} data-menu-trigger aria-haspopup="menu" aria-expanded={menu?.kind === "app"} onClick={() => setMenu((m) => (m?.kind === "app" ? null : { kind: "app" }))}>
          <img src="/play/img/appicon.png" alt="" />
          Zanaris <span className={s.caret}>▼</span>
        </button>
        <span className={s.vsep} />
        <div className={s.tabs} role="tablist" aria-label="Your tabs">
          {state.tabs.map((t) => (
            <TabButton
              key={t.id}
              tab={t}
              active={t.id === state.active}
              hasGame={t.id === state.gameTab}
              renaming={renaming === t.id}
              onSelect={() => {
                setState((st) => switchTab(st, t.id));
                if (t.id === state.gameTab && t.id !== state.active) say(<>Back to <b>{t.name}</b>, where your game is.</>);
              }}
              onClose={() => requestCloseTab(t.id)}
              onMenu={(x, y) => setMenu({ kind: "tab", id: t.id, x, y })}
              onRename={(name) => {
                setState((st) => renameTab(st, t.id, name));
                setRenaming(null);
              }}
              onStartRename={() => setRenaming(t.id)}
            />
          ))}
        </div>
        <button type="button" className={s.plus} data-menu-trigger aria-haspopup="menu" aria-expanded={menu?.kind === "new"} title="New tab" aria-label="New tab" onClick={() => setMenu((m) => (m?.kind === "new" ? null : { kind: "new" }))}>
          +
        </button>
        <span className={s.vsep} />
        <span className={s.stripLabel}>In this tab:</span>
        <div className={s.tools} role="toolbar" aria-label="What’s open in this tab">
          {BAR_TOOLS.map((tool) => {
            const p = whereWouldOpen(state, tool);
            const lit = p.kind === "already";
            const badge = tool === "timers" && doneTimers ? ` (${doneTimers})` : tool === "chat" && chatUnread ? ` (${chatUnread})` : "";
            return (
              <button
                key={tool}
                type="button"
                className={s.tool}
                aria-pressed={lit}
                title={`${toolName(tool)}: ${lit ? "open in this tab (click to show it)" : p.kind === "full" ? "the right-hand column is full" : p.kind === "main" ? "opens in the big area" : "opens in the right-hand column"}`}
                onClick={() => open(tool)}
                {...previewProps(tool)}
              >
                <img src={iconFor(tool)} alt="" />
                <span>
                  {toolName(tool)}
                  {badge}
                </span>
              </button>
            );
          })}
        </div>
        <span className={s.spacer} />
        {account ? (
          <button type="button" className={s.who} data-menu-trigger aria-haspopup="menu" aria-expanded={menu?.kind === "you"} onClick={() => setMenu((m) => (m?.kind === "you" ? null : { kind: "you" }))}>
            <ChatheadFace look={account.look} size={28} />
            {displayName(account.username)}
            {account.unread ? <span className={s.new}>{account.unread} new</span> : null}
            <span className={s.caret}>▼</span>
          </button>
        ) : (
          <button type="button" className={s.login} data-menu-trigger aria-haspopup="dialog" aria-expanded={menu?.kind === "login"} onClick={() => setMenu((m) => (m?.kind === "login" ? null : { kind: "login" }))}>
            Log in
          </button>
        )}

        {/* ---------------- menus ---------------- */}
        {menu?.kind === "app" ? (
          <div className={s.menu} data-menu role="menu" style={{ left: 6, top: 40 }}>
            {menuItem({ icon: iconFor("settings"), label: "Settings", hint: hintFor("settings"), onClick: () => open("settings"), preview: "settings" })}
            {menuItem({ icon: iconFor("help"), label: "How this window works", hint: hintFor("help"), onClick: () => open("help"), preview: "help" })}
            {menuItem({ icon: iconFor("page:/rules"), label: "Rules", hint: hintFor("page:/rules"), onClick: () => open("page:/rules"), preview: "page:/rules" })}
            <div className={s.menuS} />
            <a className={s.menuI} href={KIT_RELEASES_URL} target="_blank" rel="noopener" onClick={() => setMenu(null)}>
              <span className={s.menuK}>⇩</span>
              <span>Get Zanaris Kit for desktop</span>
              <span className={s.menuR}>↗ new browser tab</span>
            </a>
            <a className={s.menuI} href="/" target="_blank" rel="noopener" onClick={() => setMenu(null)}>
              <span className={s.menuK}>⌂</span>
              <span>The website</span>
              <span className={s.menuR}>↗ new browser tab</span>
            </a>
            <div className={s.menuS} />
            {menuItem({ k: "↺", label: "Reset tabs and layout…", onClick: resetLayout })}
          </div>
        ) : null}

        {menu?.kind === "new" ? (
          <div className={s.menu} data-menu role="menu" style={{ left: newMenuLeft(state.tabs.length), top: 40, width: 330 }}>
            <div className={s.menuH}>New tab from a layout</div>
            {LAYOUTS.map((layout) => (
              <button key={layout.id} type="button" className={`${s.menuI} ${s.layoutRow}`} onClick={() => newTabFrom(layout)}>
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
                <button type="button" className={`${s.menuI} ${s.layoutRow}`} onClick={() => newTabFrom(layout)}>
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
              {state.gameTab && gameTab ? <>Your game stays in <b>{gameTab.name}</b>; a layout with a game place offers to move it.</> : "A layout with the game starts it."}
            </p>
          </div>
        ) : null}

        {menu?.kind === "tab" ? (
          <TabMenu
            tab={tabById(state, menu.id)}
            x={menu.x}
            y={menu.y}
            hasGame={menu.id === state.gameTab}
            onRename={() => {
              setRenaming(menu.id);
              setMenu(null);
            }}
            onSave={() => {
              const t = tabById(state, menu.id);
              if (!t) return;
              setStored((st) => ({ ...st, saved: [...st.saved, saveLayout(t)].slice(-12) }));
              setMenu(null);
              say(<>Saved <b>{t.name}</b> as a layout. It’s under + now.</>);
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
            {menuItem({ icon: iconFor(`page:/adventurer/${account.username}` as ToolId), label: "Adventurer Log", hint: hintFor(`page:/adventurer/${account.username}` as ToolId), onClick: () => open(`page:/adventurer/${account.username}` as ToolId), preview: `page:/adventurer/${account.username}` as ToolId })}
            {account.invitesEnabled ? menuItem({ icon: iconFor("page:/account/invites"), label: "Invite a friend", hint: hintFor("page:/account/invites"), onClick: () => open("page:/account/invites"), preview: "page:/account/invites" }) : null}
            {menuItem({ icon: iconFor("page:/account"), label: "Account settings", hint: hintFor("page:/account"), onClick: () => open("page:/account"), preview: "page:/account" })}
            <div className={s.menuS} />
            {menuItem({ k: "⎋", label: "Sign out of the website", hint: "game unaffected", onClick: () => void signOut() })}
          </div>
        ) : null}

        {menu?.kind === "login" && !account ? (
          <div data-menu>
            <LoginMenu
              style={{ right: 6, top: 40 }}
              onSignedIn={onSignedIn}
              onInvite={() => {
                open("you");
              }}
            />
          </div>
        ) : null}
      </div>

      {/* ---------------- the tab’s body ---------------- */}
      <div className={`${s.body} ${belowShown ? "" : s.noBelow} ${sideShown ? "" : s.noSide}`}>
        <div className={s.mainArea}>{renderMain()}</div>
        {belowShown && tab.below ? <div className={s.belowArea}>{renderPane(tab.below, "below")}</div> : null}
        {sideShown ? (
          <div className={`${s.sideArea}`} style={{ position: "relative" }}>
            {tab.side.map((tool, i) => renderPane(tool, "side", i))}
            {placement?.kind === "side" && preview ? <div className={s.ghost}>{toolName(preview)} will open here</div> : null}
            {placement?.kind === "full" ? (
              <div className={s.ghostRing}>
                <span>Column full: close one (×) first</span>
              </div>
            ) : null}
            <FlashBox on={flash.key === "side"} seq={flash.seq} />
          </div>
        ) : null}
      </div>

      {/* ---------------- the status line ---------------- */}
      <div className={s.status}>
        <span className={`${s.statusMsg} ${status.tone === "bad" ? s.bad : ""}`} role="status" aria-live="polite">
          {status.text}
        </span>
        <span className={s.statusGame}>
          {state.gameTab !== null && gameTab ? (
            <>
              <span className={s.gameDot} />
              Game running in{" "}
              {state.gameTab === state.active ? (
                <b>this tab</b>
              ) : (
                <button type="button" className={s.linkBtn} onClick={() => setState((st) => switchTab(st, gameTab.id))}>
                  {gameTab.name}
                </button>
              )}
              {world ? <> · {world.name}</> : null}
            </>
          ) : (
            <span className={s.faint}>Game closed</span>
          )}
        </span>
      </div>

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
          <iframe src={gameSrc} title="The game" allow="autoplay; fullscreen" tabIndex={gameVisible ? 0 : -1} />
        </div>
      ) : null}

      {/* ---------------- dialogs ---------------- */}
      {dialog ? (
        <div className={s.scrim} onMouseDown={(e) => e.target === e.currentTarget && setDialog(null)}>
          <div className={s.dialog} role="alertdialog" aria-modal="true" aria-label={dialog.title}>
            <h2>{dialog.title}</h2>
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

function Pane({ label, header, children, flash, ring }: { label: string; header: React.ReactNode; children: React.ReactNode; flash: number; ring: string | null }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !flash) return;
    el.classList.remove(s.flash);
    void el.offsetWidth;
    el.classList.add(s.flash);
  }, [flash]);
  return (
    <section className={s.pane} ref={ref} aria-label={label}>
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
  return <div ref={ref} style={{ position: "absolute", inset: 0, pointerEvents: "none", minHeight: 0 }} aria-hidden />;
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
  renaming: boolean;
  onSelect: () => void;
  onClose: () => void;
  onMenu: (x: number, y: number) => void;
  onRename: (name: string) => void;
  onStartRename: () => void;
}) {
  return (
    <div
      className={s.tab}
      role="tab"
      aria-selected={active}
      tabIndex={0}
      title={`${tab.name}${hasGame ? " (your game is here)" : ""}. Right-click to rename, save or close.`}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (renaming) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
        if (e.key === "F2") onStartRename();
      }}
      onDoubleClick={onStartRename}
      onContextMenu={(e) => {
        e.preventDefault();
        const bar = (e.currentTarget.closest("[class]")?.parentElement ?? document.body).getBoundingClientRect();
        onMenu(e.clientX - bar.left, 40);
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
        title={hasGame ? "Close tab (asks first: your game is in it)" : "Close tab"}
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

function TabMenu({ tab, x, y, hasGame, onRename, onSave, onClose }: { tab: Tab | null; x: number; y: number; hasGame: boolean; onRename: () => void; onSave: () => void; onClose: () => void }) {
  if (!tab) return null;
  return (
    <div className={s.menu} data-menu role="menu" style={{ left: Math.max(6, x - 20), top: y, minWidth: 230 }}>
      <div className={s.menuH}>{tab.name}</div>
      <button type="button" className={s.menuI} onClick={onRename}>
        <span className={s.menuK}>✎</span>
        <span>Rename</span>
      </button>
      <button type="button" className={s.menuI} onClick={onSave}>
        <span className={s.menuK}>★</span>
        <span>Save as a layout</span>
        <span className={s.menuR}>appears under +</span>
      </button>
      <div className={s.menuS} />
      <button type="button" className={s.menuI} onClick={onClose}>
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

function newMenuLeft(tabs: number): number {
  return Math.min(140 + tabs * 110, 600);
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
    /* no sound: the status line still says it */
  }
}

