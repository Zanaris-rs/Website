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
import { watchLogWrites } from "@/lib/play/log-writes";
import { installRefreshGuard } from "@/lib/play/refresh-guard";
import {
  type BarPlace,
  type DrawerTab,
  type GameEvent,
  type GameView,
  FRAME_H,
  FRAME_W,
  HOME,
  STAGE_KEY,
  barPlaceOf,
  columnsFor,
  gameAfter,
  gameAtStart,
  miniSize,
  pageName,
  phoneGameHeight,
  placeFrame,
  readKept,
  shownAs,
} from "@/lib/play/stage";
import { type ToolId, toolName } from "@/lib/play/tools";
import { addressOfTool, historyUrl, linkTarget, nameOfView, normaliseAddress, toolForAddress, viewOf } from "@/lib/play/views";
import { KIT_RELEASES_URL } from "@/lib/site";
import { clientUrl, type WorldEntry } from "@/lib/worlds";

import Arrival from "./Arrival";
import * as I from "./Glyphs";
import { iconFor } from "./icons";
import LoginMenu from "./LoginMenu";
import PagePane, { type Trail } from "./PagePane";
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
 * `/play`, community first: one place at a time on a big stage, and the game
 * as a window that follows you (`lib/play/stage.ts` has the rules).
 *
 * - **The stage** shows one place, full size: the Community hub, a log, a
 *   clan, a directory, your own pages, or a framed site page. A link inside
 *   it moves the stage on. The browser's Back and Forward step through the
 *   places, and the address bar always names the one on the stage.
 * - **The game** is one frame for the life of the page, mounted at the root
 *   and laid over a measured slot: the game's column when playing or side by
 *   side, the mini window's picture in a corner while you browse. Moving
 *   between them moves and scales the frame (CSS `transform`); it is never
 *   resized, reparented, remounted or navigated. Only closing the game and
 *   switching world end it, and each asks first.
 * - **The drawer** at the side holds chat and the kit's small tools (Worlds,
 *   Timers, Settings). It takes its room from the stage, never from the game.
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

type Menu = { kind: "app" } | { kind: "you" } | { kind: "login" } | { kind: "link"; address: string; x: number; y: number };
type Action = { label: string; tone?: "red" | "quiet"; run?: () => void };
type Dialog = { title: string; body: React.ReactNode; actions: Action[] };
type Note = { id: number; text: React.ReactNode; tone: "ok" | "bad" };
type Box = { left: number; top: number; width: number; height: number };
/** The place on the stage. `n` changes whenever the app (not a framed page) moves it, so a framed page is a new frame. */
type Stage = { address: string; n: number };
/** Our own entries in the window's history: the place, and how deep in our steps it is. */
type Entry = { playAt: string; i: number };

const SETTINGS_KEY = "zanaris.play.settings.v1";
/** An invite from the address, kept for this browser tab until it is used, so a reload keeps it. */
const INVITE_KEY = "zanaris.play.invite";
const INVITE_FORMAT = /^[A-Za-z0-9_-]{6,64}$/;

/** The bar's places, in its order, with the address each opens. */
const PLACES: readonly { id: BarPlace; tool: ToolId; label: string; address: string }[] = [
  { id: "community", tool: "community", label: "Community", address: "/community" },
  { id: "logs", tool: "logs", label: "Logs", address: "/adventurers" },
  { id: "clans", tool: "clans", label: "Clans", address: "/clans" },
  { id: "hiscores", tool: "hiscores", label: "Hiscores", address: "/hiscores" },
  { id: "records", tool: "records", label: "Records", address: "/hiscores/records" },
  { id: "news", tool: "news", label: "News", address: "/news" },
];

const DRAWER_NAMES: Record<DrawerTab, string> = { chat: "Chat", worlds: "Worlds", timers: "Timers", settings: "Settings" };

/** Addresses that are a part of the window, not a place: they open over the stage. */
const OVERLAYS = new Set(["/account/login", "/rules", "/disclaimer"]);

const PHONE_QUERY = "(max-width: 719.98px)";
const isPhoneNow = () => typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches;
function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

let noteId = 0;

const pathOf = (address: string) => address.split(/[?#]/)[0].replace(/\/+$/, "") || "/";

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

  const [stage, setStage] = useState<Stage>({ address: HOME, n: 0 });
  const [game, setGame] = useState<GameView>("off");
  const [drawer, setDrawer] = useState<DrawerTab | null>(null);
  const [corner, setCorner] = useState<"right" | "left">("right");
  /** The card offering Play while the game is off; closed for this visit with its ×. */
  const [offerPlay, setOfferPlay] = useState(true);
  /** Where in our own history steps the window is, and how far forward it can go. */
  const [steps, setSteps] = useState({ i: 0, max: 0 });
  /** Set once the place the address named is on the stage: nothing is drawn there before, so nothing else is fetched. */
  const [begun, setBegun] = useState(false);

  const phone = useSyncExternalStore(subscribePhone, isPhoneNow, () => false);
  const drawn = shownAs(game, phone);
  const gameOn = game !== "off";

  const say = useCallback((text: React.ReactNode, tone: Note["tone"] = "ok") => {
    setNote({ id: ++noteId, text, tone });
  }, []);
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote((n) => (n?.id === note.id ? null : n)), 5000);
    return () => window.clearTimeout(timer);
  }, [note]);

  const changeGame = useCallback((event: GameEvent) => setGame((g) => gameAfter(g, event, isPhoneNow())), []);

  // ---- the window's history: our own entries, the place and its depth

  const stepsRef = useRef(steps);
  useEffect(() => {
    stepsRef.current = steps;
  });

  const writeHistory = useCallback((address: string, mode: "push" | "replace") => {
    const url = historyUrl(address);
    const cur = stepsRef.current;
    // The same address again is no new step: Back would seem to do nothing.
    const same = url === window.location.pathname + window.location.search;
    if (mode === "push" && !same) {
      const i = cur.i + 1;
      window.history.pushState({ playAt: address, i } satisfies Entry, "", url);
      stepsRef.current = { i, max: i };
      setSteps({ i, max: i });
      return;
    }
    // Only our own key: Next's patched history adds its own state and, seeing
    // none passed in, moves its router's idea of the URL along too.
    window.history.replaceState({ playAt: address, i: cur.i } satisfies Entry, "", url);
  }, []);

  // ---- load what this browser kept; refuse to run inside a frame of ourselves

  const startRef = useRef<{ place: string; overlay: string | null } | null>(null);
  /* eslint-disable react-hooks/set-state-in-effect -- what the browser kept is readable only after hydration */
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
    const kept = readKept(localStorage.getItem(STAGE_KEY));
    // A phone's drawer covers the page: it starts closed there.
    setDrawer(isPhoneNow() ? null : kept.drawer);
    setCorner(kept.corner);
    setGame(gameAtStart(props.start, kept));
    // The place the address named, or the one this browser left off at.
    const start = props.start;
    const front = start === null || start === "/" || start === "/play" || start === "/title";
    const overlay = start !== null && OVERLAYS.has(pathOf(start)) ? start : null;
    startRef.current = { place: front || overlay ? kept.place : start, overlay };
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
  }, [props.worlds, props.invite, props.start]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(STAGE_KEY, JSON.stringify({ place: stage.address, playing: gameOn, drawer, corner }));
  }, [ready, stage.address, gameOn, drawer, corner]);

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

  // ---- going places

  /**
   * Puts `address` on the stage. `history`: a new step (a click), the same
   * step (a form that finished, a page that moved itself), or none (Back and
   * Forward, which already moved). `browse`: asked for from the bar, so a game
   * filling the window steps aside to its corner.
   */
  const go = useCallback(
    (address: string, opts: { history?: "push" | "replace" | "none"; browse?: boolean } = {}) => {
      setMenu(null);
      const history = opts.history ?? "push";
      const path = pathOf(address);
      switch (path) {
        case "/":
        case "/play":
        case "/title":
          address = HOME;
          break;
        case "/account/login":
          if (accountRef.current) address = "/account";
          else {
            setMenu({ kind: "login" });
            return;
          }
          break;
        case "/rules":
          setSheet("rules");
          return;
        case "/disclaimer":
          setArrival((cur) => cur ?? { step: "disclaimer", again: true });
          return;
        case "/join":
          address = "/register";
          break;
      }
      const normal = normaliseAddress(address);
      if (normal === null) {
        say("That address doesn’t lead anywhere in Zanaris.", "bad");
        return;
      }
      setStage((cur) => (cur.address === normal && history !== "none" ? cur : { address: normal, n: cur.n + 1 }));
      if (history !== "none") writeHistory(normal, history);
      if (opts.browse) changeGame({ kind: "browse" });
    },
    [say, writeHistory, changeGame],
  );

  // Next's router refreshing this document asks for /play, never for the
  // site page the address bar names (lib/play/refresh-guard.ts).
  useEffect(() => installRefreshGuard(), []);

  // A log saved anywhere in the app is read again wherever it is shown.
  const [logStamp, setLogStamp] = useState(0);
  useEffect(() => watchLogWrites(() => setLogStamp((n) => n + 1)), []);

  // The address the browser opened goes on the stage, once.
  const startedOnce = useRef(false);
  useEffect(() => {
    if (!ready || startedOnce.current || !startRef.current) return;
    startedOnce.current = true;
    const { place, overlay } = startRef.current;
    go(place, { history: "replace" });
    if (overlay) go(overlay, { history: "none" });
    setBegun(true);
  }, [ready, go]);

  // An invite link lands on the Welcome page.
  const invitedOnce = useRef(false);
  useEffect(() => {
    if (!ready || invitedOnce.current || !invite || account) return;
    invitedOnce.current = true;
    go("/register", { history: "replace" });
  }, [ready, invite, account, go]);

  // Back and Forward put the place they step to on the stage; no new entry.
  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      const entry = event.state as Partial<Entry> | null;
      // Every entry in this window's history is the app's own (framed pages
      // move with replace, the game never moves), and its address names its
      // place. Next's router rewrites the first entry's state after it
      // hydrates, dropping ours, so the address is what counts.
      const at = typeof entry?.playAt === "string" ? entry.playAt : window.location.pathname + window.location.search;
      const i = typeof entry?.i === "number" ? entry.i : 0;
      setSteps((cur) => ({ i, max: Math.max(cur.max, i) }));
      go(at, { history: "none" });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [go]);

  // ---- menus close on Escape, on a click elsewhere, and on a click into the game

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (dialog) setDialog(null);
      else if (menu) setMenu(null);
      else if (sheet) setSheet(null);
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
          <p className={s.dim}>Whatever you’re reading stays where it is. Play starts the game again, at its login screen.</p>
        </>
      ),
      actions: [
        { label: "Keep playing", tone: "quiet" },
        { label: "Close the game", tone: "red", run: () => changeGame({ kind: "close" }) },
      ],
    });
  }, [ask, changeGame]);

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

  /** A link to the game (a world's client, or /play): the game it names, brought back big. */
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
      changeGame({ kind: "play" });
    },
    [props.worlds, settings.world, switchWorld, changeGame],
  );

  // ---- the window's size, which decides each column's room

  const appRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const [main, setMain] = useState({ width: 1200, height: 700 });
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setMain((cur) => (cur.width === r.width && cur.height === r.height ? cur : { width: r.width, height: r.height }));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ready, nested]);

  const cols = columnsFor(drawn, main.width, drawer !== null);
  const shown = phone ? drawn : cols.view;
  const phoneGame = phone ? phoneGameHeight(drawn, main.width, main.height) : 0;
  const big = shown === "playing" || shown === "side";
  // Playing on a phone, whatever is open goes under the game: the drawer, or the stage.
  const drawerUnder = phone && big && drawer !== null;

  // The frame is laid over whichever slot shows the game.
  const [bigSlot, setBigSlot] = useState<HTMLElement | null>(null);
  const [miniSlot, setMiniSlot] = useState<HTMLElement | null>(null);
  const slot = shown === "mini" ? miniSlot : big ? bigSlot : null;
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
  // Side by side, the game sits at the top of its column, by its strip; big, it is centred like a game screen.
  const frameAt = shown === "side" ? { ...placed, y: 0 } : placed;

  // ---- the stage

  const stageAddress = stage.address;
  const stagePath = pathOf(stageAddress);
  const stageView = viewOf(stageAddress);
  const stageName =
    stagePath === "/register"
      ? account
        ? "You"
        : "Welcome"
      : stageView
        ? nameOfView(stageAddress)
        : pageName(stageAddress, toolName(toolForAddress(stageAddress)));
  const here = barPlaceOf(stageAddress);
  const ownLog = stageView?.kind === "log" && stageView.key !== null && account !== null && stageView.key === account.username;

  // The tab's name follows the stage. Set once the page has settled, after
  // the page's own metadata, which would otherwise put "Zanaris" back.
  useEffect(() => {
    if (!ready) return;
    const title = `${doneTimers ? `(${doneTimers}) Timer done · ` : ""}${stageName} · Zanaris`;
    document.title = title;
    const later = window.setTimeout(() => {
      document.title = title;
    }, 300);
    return () => window.clearTimeout(later);
  }, [ready, doneTimers, stageName]);

  // A framed page's own moves, as steps in the window's history.
  const frameTrail = useRef<{ n: number; trail: Trail } | null>(null);
  const onFrameTrail = useCallback(
    (n: number, t: Trail) => {
      const was = frameTrail.current?.n === n ? frameTrail.current.trail : null;
      frameTrail.current = { n, trail: t };
      const now = t.stack[t.at];
      if (!was || now === undefined || was.stack[was.at] === now) return;
      // A link clicked in the page is a step; a redirect is the same step.
      const grew = t.stack.length > was.stack.length && t.at === was.at + 1;
      setStage((cur) => (cur.n === n ? { address: now, n } : cur));
      writeHistory(now, grew ? "push" : "replace");
    },
    [writeHistory],
  );

  const stageN = stage.n;
  const onStageTrail = useCallback((t: Trail) => onFrameTrail(stageN, t), [onFrameTrail, stageN]);

  /** A framed page's link to a place the app draws: on the stage. */
  const openViewFromPage = useCallback(
    (path: string): boolean => {
      const target = linkTarget(path, "/", window.location.origin);
      if (target.kind !== "pane") return false;
      go(target.address);
      return true;
    },
    [go],
  );

  /** Opens a tool, as the old panes named them: a place on the stage, or a tab of the drawer. */
  const openTool = useCallback(
    (tool: ToolId) => {
      setMenu(null);
      if (tool === "chat" || tool === "worlds" || tool === "timers" || tool === "settings") {
        setDrawer(tool);
        return;
      }
      if (tool === "you") {
        go(accountRef.current ? "/account" : "/register");
        return;
      }
      if (tool === "page:/rules") {
        setSheet("rules");
        return;
      }
      const address = addressOfTool(tool);
      if (address !== null) go(address);
    },
    [go],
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

  const viewCtx: ViewCtx = {
    address: stageAddress,
    account,
    stamp: stageView?.kind === "log" ? logStamp : undefined,
    open: (to) => go(to),
    replace: (to) => go(to, { history: "replace" }),
    openPage: (to) => {
      if (to === "/play" || to.startsWith("/play/") || to.startsWith("/play?")) {
        showGame();
        return;
      }
      go(to);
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
      // Logging out from your Account page: it reads as signed out and says
      // so; the game is the game's own sign-in.
      if (to.split("?")[0] === "/account/login") {
        setAccount(null);
        say("Signed out of the website. The game wasn’t touched.");
        return;
      }
      go(to);
    },
  };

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

  function renderPlace() {
    if (stagePath === "/register") {
      return (
        <div className={`${s.pb} ${st.reading}`}>
          <div className={st.readingInner}>
            <YouPane ctx={ctx} />
          </div>
        </div>
      );
    }
    if (stagePath === "/news") return <NewsPane ctx={ctx} />;
    if (stagePath === "/worldmap") return <iframe className={s.mapFrame} src="/worldmap/full" title="World map" />;
    if (stageView && NATIVE_KINDS.has(stageView.kind)) {
      return (
        <div className={st.native}>
          <NativeBody kind={stageView.kind} ctx={viewCtx} />
        </div>
      );
    }
    return (
      <PagePane
        // A place the app moved to is a new frame; the page's own moves keep it.
        key={stageN}
        start={stageAddress}
        saved={undefined}
        nav={false}
        gameHosts={gameHosts}
        onTrail={onStageTrail}
        onLoaded={refreshSoon}
        onGameLink={showGame}
        onView={openViewFromPage}
      />
    );
  }

  function renderDrawer() {
    if (drawer === null) return null;
    return (
      <aside
        className={`${st.drawer} ${phone && !drawerUnder ? st.drawerSheet : ""}`}
        style={phone ? undefined : { width: cols.drawer }}
        aria-label={DRAWER_NAMES[drawer]}
      >
        <div className={st.drawerTabs} role="tablist" aria-label="Chat and tools">
          {(["chat", "worlds", "timers", "settings"] as const).map((tab) => (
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

  const miniBox = miniSize(phone);
  const worldWords = world ? `${world.name} · ${world.region}` : "No world";
  const scaled = big && rect !== null && frameAt.scale > 0 && frameAt.scale < 0.995 ? Math.round(frameAt.scale * 100) : null;

  return (
    <div className={`${s.app} ${st.stageApp} ${phone ? st.phone : ""}`} ref={appRef}>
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
        {phone ? null : (
          <>
            <span className={s.vsep} />
            <nav className={st.places} aria-label="Places">
              {PLACES.map((p) => (
                <a
                  key={p.id}
                  href={p.address}
                  className={st.place}
                  aria-current={here === p.id ? "page" : undefined}
                  onClick={(e) => {
                    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    go(p.address, { browse: true });
                  }}
                >
                  <img src={iconFor(p.tool)} alt="" />
                  <span>{p.label}</span>
                </a>
              ))}
            </nav>
          </>
        )}
        <span className={s.psp} />
        <button
          type="button"
          className={`${st.playBtn} ${gameOn ? "" : st.playBtnOff}`}
          aria-pressed={big}
          title={!gameOn ? `Start the game on ${world?.name ?? "the first world"}` : big ? "Back to reading: the game goes to its corner, still running" : "Back to the game: it’s still running"}
          onClick={() => (big ? changeGame({ kind: "browse" }) : changeGame({ kind: "play" }))}
        >
          {gameOn ? <span className={s.gameDot} aria-hidden /> : <I.Play size={16} />}
          {!gameOn ? "Play" : big ? "Playing" : "Play"}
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
            {phone ? null : <span className={s.whoName}>{displayName(account.username)}</span>}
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
            <MenuItem icon={<I.Info />} label="How this window works" onClick={() => { setMenu(null); setSheet("help"); }} />
            <MenuItem icon={iconFor("worlds")} label="Worlds" hint={world?.name} onClick={() => openTool("worlds")} />
            <MenuItem icon={iconFor("timers")} label="Timers" hint={doneTimers ? `${doneTimers} done` : undefined} onClick={() => openTool("timers")} />
            <MenuItem icon={iconFor("map")} label="World map" onClick={() => go("/worldmap")} />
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
              <MenuItem icon={<img src="/play/img/appicon.png" alt="" />} label="Start the game" hint={world?.name} onClick={() => { setMenu(null); changeGame({ kind: "play" }); }} />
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
            <MenuItem icon={iconFor("logs")} label="Your Adventurer Log" hint="as visitors see it" onClick={() => go(`/adventurer/${account.username}`, { browse: true })} />
            <MenuItem icon={<I.Pencil />} label="Edit your log" onClick={() => go("/account/adventurer-log/character", { browse: true })} />
            <MenuItem
              icon={iconFor("page:/messages")}
              label={<>Messages{account.unread ? <span className={s.new}> · {account.unread} new</span> : null}</>}
              onClick={() => go("/messages", { browse: true })}
            />
            <MenuItem icon={iconFor("page:/account/records")} label="Your records" onClick={() => go("/account/records", { browse: true })} />
            {account.invitesEnabled ? <MenuItem icon={iconFor("page:/account/invites")} label="Invite a friend" onClick={() => go("/account/invites", { browse: true })} /> : null}
            <MenuItem icon={iconFor("page:/account")} label="Account settings" onClick={() => go("/account", { browse: true })} />
            <div className={s.menuS} />
            <MenuItem icon={<I.Leave />} label="Sign out of the website" hint="game unaffected" onClick={() => void signOut()} />
          </div>
        ) : null}

        {menu?.kind === "login" && !account ? (
          <div data-menu>
            <LoginMenu style={{ right: 6, top: 40 }} onSignedIn={onSignedIn} onInvite={() => go("/register", { browse: true })} />
          </div>
        ) : null}
      </div>

      {/* ---------------- a phone: the places, under the bar ---------------- */}
      {phone ? (
        <nav className={st.placeStrip} aria-label="Places">
          {PLACES.map((p) => (
            <button key={p.id} type="button" className={s.stripItem} aria-current={here === p.id ? "true" : undefined} onClick={() => go(p.address, { browse: true })}>
              <img src={iconFor(p.tool)} alt="" />
              <span>{p.label}</span>
            </button>
          ))}
        </nav>
      ) : null}

      {/* ---------------- the game, the stage and the drawer ---------------- */}
      <div className={st.main} ref={mainRef}>
        {big ? (
          <section
            className={st.gameCol}
            style={phone ? { height: phoneGame } : { width: cols.game }}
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
              {!phone && shown === "playing" && !cols.rail ? (
                // No room for the rail: what you were reading is one click away, never lost.
                <button type="button" className={s.paneTextBtn} title="Read it full size: the game goes to its corner, still running" onClick={() => changeGame({ kind: "mini" })}>
                  {stageName}
                </button>
              ) : null}
              <button type="button" className={s.iconBtn} title="To the corner: keep it running small while you read" aria-label="Game to the corner" onClick={() => changeGame({ kind: "mini" })}>
                <I.ToCorner />
              </button>
              {phone ? null : shown === "side" ? (
                <button type="button" className={s.iconBtn} title="Big: the game first, what you’re reading beside it" aria-label="Game big" onClick={() => changeGame({ kind: "play" })}>
                  <I.ToBig />
                </button>
              ) : (
                <button type="button" className={s.iconBtn} title="Side by side: the game and what you’re reading, sharing the window" aria-label="Game side by side" onClick={() => changeGame({ kind: "side" })}>
                  <I.SideBySide />
                </button>
              )}
              <button type="button" className={s.iconBtn} onClick={() => openTool("worlds")} title="Worlds: see them and switch" aria-label="Worlds">
                <img src={iconFor("worlds")} alt="" />
              </button>
              <button type="button" className={s.iconBtn} onClick={requestCloseGame} title="Close the game (asks first)" aria-label="Close the game">
                <I.Close />
              </button>
            </header>
            <div className={st.gameSlot} ref={setBigSlot} />
          </section>
        ) : null}

        {drawerUnder ? renderDrawer() : null}

        {/* The stage is never unmounted, only hidden, so what it shows keeps its place. */}
        <section
          className={`${st.stage} ${cols.rail && !phone ? st.rail : ""}`}
          style={phone ? { display: drawerUnder ? "none" : undefined } : { width: cols.stage, display: cols.stage === 0 ? "none" : undefined }}
          aria-label={stageName}
        >
          <header className={st.stageHead}>
            <button type="button" className={s.iconBtn} disabled={steps.i <= 0} title="Back" aria-label="Back" onClick={() => window.history.back()}>
              <I.NavArrow />
            </button>
            <button type="button" className={s.iconBtn} disabled={steps.i >= steps.max} title="Forward" aria-label="Forward" onClick={() => window.history.forward()}>
              <I.NavArrow forward />
            </button>
            <img src={iconFor(toolForAddress(stageAddress))} alt="" />
            <h1 className={st.stageName}>{stageName}</h1>
            {stageView?.kind === "log" && stageView.key ? <span className={s.pm}>{displayName(stageView.key)}</span> : null}
            {ownLog ? <span className={s.paneYou} title="Your own log, as anyone who opens it sees it">{phone ? "yours" : "yours · as visitors see it"}</span> : null}
            <span className={s.psp} />
            {ownLog ? (
              <button type="button" className={s.paneTextBtn} title="Change what your log shows" onClick={() => go("/account/adventurer-log/character")}>
                Edit
              </button>
            ) : null}
            {cols.rail && !phone ? (
              <button type="button" className={s.paneTextBtn} title="Read this full size: the game goes to its corner, still running" onClick={() => changeGame({ kind: "mini" })}>
                Read full size
              </button>
            ) : null}
          </header>
          <div className={st.stageBody}>{begun ? renderPlace() : null}</div>

          {/* The game, small and live, while you read. */}
          {shown === "mini" ? (
            <div
              className={`${st.mini} ${corner === "left" ? st.miniLeft : ""} ${phone && drawer !== null ? st.miniHigh : ""}`}
              style={{ width: miniBox.width + 4 }}
            >
              <div className={st.miniHead}>
                <span className={s.gameDot} aria-hidden />
                <span className={st.miniText} title="The game keeps running here. If you’re logged in, you stay logged in.">
                  <b>Still running</b>
                  {phone ? null : <> · still logged in</>}
                </span>
                <span className={s.psp} />
                {phone ? null : (
                  <>
                    <button type="button" className={st.miniBtn} title={corner === "right" ? "Move to the left corner" : "Move to the right corner"} aria-label="Move to the other corner" onClick={() => setCorner((c) => (c === "right" ? "left" : "right"))}>
                      <I.SwapArrow side={corner === "right" ? "left" : "right"} size={16} />
                    </button>
                    <button type="button" className={st.miniBtn} title="Side by side" aria-label="Game side by side" onClick={() => changeGame({ kind: "side" })}>
                      <I.SideBySide size={16} />
                    </button>
                  </>
                )}
                <button type="button" className={st.miniBtn} title="Play: the game big again" aria-label="Game big" onClick={() => changeGame({ kind: "play" })}>
                  <I.ToBig size={16} />
                </button>
              </div>
              <button
                type="button"
                className={st.miniPicture}
                ref={setMiniSlot}
                style={{ width: miniBox.width, height: miniBox.height }}
                title="Click to play: the game comes back big, as you left it"
                aria-label="The game, still running. Click to play."
                onClick={() => changeGame({ kind: "play" })}
              />
            </div>
          ) : null}

          {/* The game not started: one quiet card offering it. */}
          {!gameOn && ready && !arriving && offerPlay ? (
            <div className={`${st.offer} ${corner === "left" ? st.miniLeft : ""}`}>
              <img src="/play/img/appicon.png" alt="" />
              <div className={st.offerText}>
                <b>The game</b>
                <span>{world?.name ?? "World 1"}, at its login screen</span>
              </div>
              <button type="button" className={`${s.btn} ${s.btnRed}`} onClick={() => changeGame({ kind: "play" })}>
                Play
              </button>
              {phone ? null : (
                <button type="button" className={s.iconBtn} title="Side by side with this page" aria-label="Play side by side" onClick={() => changeGame({ kind: "side" })}>
                  <I.SideBySide />
                </button>
              )}
              <button type="button" className={s.iconBtn} title="Hide this card (Play stays in the bar)" aria-label="Hide" onClick={() => setOfferPlay(false)}>
                <I.Close size={16} />
              </button>
            </div>
          ) : null}
        </section>

        {drawerUnder ? null : renderDrawer()}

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
          <div className={s.menuH}>
            {nameOfView(menu.address)}
            {viewOf(menu.address)?.kind === "log" ? `: ${displayName(viewOf(menu.address)!.key!)}` : ""}
          </div>
          <MenuItem icon={iconFor(toolForAddress(menu.address))} label="Open" onClick={() => go(menu.address)} />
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
          className={`${st.frame} ${shown === "mini" ? st.frameMini : ""}`}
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
          aria-hidden={!gameVisible || shown === "mini"}
        >
          {/* Keyed on the address: a world switch is a new frame, never a navigation of this one. */}
          <iframe
            key={gameSrc}
            src={gameSrc}
            title="The game"
            allow="autoplay; fullscreen"
            tabIndex={gameVisible && shown !== "mini" ? 0 : -1}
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
            go(path);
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
            <b>One place at a time.</b> The big page is whatever you’re reading: the Community, a log, a clan, the hiscores. A link moves it on. The browser’s own Back and Forward step through where you’ve been, and the address bar always names the page, so you can copy it and share it.
          </li>
          <li>
            <b>The game comes with you.</b> It’s one game for as long as this page is open. <b>Play</b> brings it big, with what you were reading in a rail beside it. <b>Side by side</b> shares the window. Going to a place from the bar puts it in a corner, small and still running: click it to play again.
          </li>
          <li>
            <b>Nothing you read can stop it.</b> Only closing it, or switching world, ends the game, and each asks first.
          </li>
          <li>
            <b>Chat</b> opens at the side and takes its room from the page, never from the game. Worlds, Timers and Settings are beside it, and in the Zanaris menu.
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
