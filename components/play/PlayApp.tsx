"use client";

/* eslint-disable @next/next/no-img-element --
   Kit sprites and chatheads: pixel art at its exact size, a few hundred bytes
   each. `next/image` would re-encode and lazy-load them for nothing; the
   site’s own exemption (components/site/Tile.tsx) is for the same reason. */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import ChatheadFace from "@/components/game/ChatheadFace";
import { displayName } from "@/lib/hiscores/format";
import { itemIconSrc } from "@/lib/items/icons";
import type { PlayAccount } from "@/lib/play/account";
import { ARRIVAL_KEY, type ArrivalStep, arrivalAfter, arrivalStep } from "@/lib/play/arrival";
import { watchLogWrites } from "@/lib/play/log-writes";
import {
  BOTTOM_TABS,
  GAME_H,
  GAME_W,
  PANEL_KEY,
  TAB_NAMES,
  TOP_TABS,
  WIDTHS,
  type Entry,
  type Panel,
  type SideTab,
  type Width,
  canStep,
  current,
  currentEntry,
  fit,
  initialPanel,
  phoneFit,
  replace,
  restorePanel,
  seek,
  setWidth,
  step,
  storePanel,
  tabOf,
  tabTarget,
  visit,
  widthOf,
} from "@/lib/play/panel";
import { installRefreshGuard } from "@/lib/play/refresh-guard";
import { pageTool, toolName, type ToolId } from "@/lib/play/tools";
import { addressOfTool, historyUrl, linkTarget, nameOfView, normaliseAddress, toolForAddress, viewOf, type ViewKind } from "@/lib/play/views";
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
import x from "./Side.module.css";

/**
 * `/play`: the game first, with one social panel beside it, as the 2004
 * client had its stone side panel beside the game view.
 *
 * The game owns the window: it sits at the left, at its own 765×503 where the
 * window allows, with the chatbox under it. Beside it is exactly one panel: a
 * row of icon tabs over one content area and a row under it
 * (`lib/play/panel.ts`). Everything the app opens shows in that panel, one
 * place at a time, with the panel's own back and forward through all of them.
 * The panel can be widened for reading; the game shrinks to make room, but is
 * never hidden, moved between containers or reloaded.
 *
 * The game is one frame for the life of the page. It is mounted here, at the
 * root, and laid over its slot in the game column, scaled to the slot's size.
 * Nothing that changes the panel, its width or a phone's view can unmount it.
 * Only closing the game and switching world end it, and each asks first. A
 * world switch makes a new frame rather than moving the old one, so the
 * browser’s Back has no step that could take the game back to the old world.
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
type Show = "visit" | "replace" | "seek";

const SETTINGS_KEY = "zanaris.play.settings.v1";
/** An invite from the address, kept for this browser tab until it is used, so a reload keeps it. */
const INVITE_KEY = "zanaris.play.invite";
const INVITE_FORMAT = /^[A-Za-z0-9_-]{6,64}$/;

let noteId = 0;

/** Which part of Edit your log a page is, for the panel's title. */
const OWNER_PAGE_NAMES: Record<string, string> = {
  look: "Character",
  words: "Character",
  sheet: "Character",
  outfit: "Character",
  clan: "Clan",
  records: "Records",
  settings: "Log settings",
};

const WIDTH_NAMES: Record<Width, { label: string; tip: string }> = {
  side: { label: "Side", tip: "The game at its own size, the panel beside it" },
  wide: { label: "Wide", tip: "A wider panel; the game at three quarters, still running" },
  read: { label: "Read", tip: "Most of the window for reading; the game small at the side, still running" },
};

/** Below this width the app shows the game or the panel, one at a time. */
const PHONE_QUERY = "(max-width: 719.98px)";
const isPhoneNow = () => typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches;
function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export default function PlayApp(props: Props) {
  const [panel, setPanelState] = useState<Panel>(() => initialPanel());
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
  const [note, setNote] = useState<Note | null>(null);
  /** The game runs from the first visit on; closing it asks first, and the slot offers to start it again. */
  const [gameOn, setGameOn] = useState(true);
  /** A phone shows one of the two. */
  const [phoneShows, setPhoneShows] = useState<"game" | "panel">("game");
  /** Counts the places opened, so the panel flashes for each. */
  const [flashSeq, setFlashSeq] = useState(0);
  const [area, setArea] = useState({ width: 1200, height: 660 });
  // Each framed page's steps, by its visit, so going back to it finds the page it was on.
  const [trails] = useState(() => new Map<number, Trail>());

  const phone = useSyncExternalStore(subscribePhone, isPhoneNow, () => false);
  const username = account?.username ?? null;
  const shown = currentEntry(panel);
  const width = widthOf(panel);
  const layout = phone ? phoneFit(area) : fit(area, width);
  const reading = !phone && width === "read";

  // The latest panel and account, for handlers that outlive the render they began in.
  const panelRef = useRef(panel);
  const accountRef = useRef(account);
  useEffect(() => {
    panelRef.current = panel;
    accountRef.current = account;
  });

  /** Moves the panel from the latest state, so two moves in one event (a search that opens a log) both land. */
  const movePanel = useCallback((change: (p: Panel) => Panel) => {
    const next = change(panelRef.current);
    if (next === panelRef.current) return;
    panelRef.current = next;
    setPanelState(next);
  }, []);

  /**
   * A short note over the top of the stage, for what can’t be shown in
   * place: a refusal, something that happened in another browser tab. It goes
   * by itself; opening things says nothing, because the panel flashes.
   */
  const say = useCallback((text: React.ReactNode, tone: Note["tone"] = "ok") => {
    setNote({ id: ++noteId, text, tone });
  }, []);

  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote((n) => (n?.id === note.id ? null : n)), 5000);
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
    const restored = restorePanel(localStorage.getItem(PANEL_KEY));
    panelRef.current = restored;
    setPanelState(restored);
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
    if (ready) localStorage.setItem(PANEL_KEY, storePanel(panel));
  }, [ready, panel]);

  useEffect(() => {
    if (ready) localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [ready, settings]);

  const setSettings = useCallback((next: Partial<Settings>) => setSettingsState((cur) => ({ ...cur, ...next })), []);

  // Leaving the page ends the game; the browser asks first while it runs.
  const gameRunning = gameOn;
  useEffect(() => {
    if (!ready || !gameRunning) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [ready, gameRunning]);

  // ---- the room under the bar, which decides how the game and the panel share it

  const appRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      setArea((cur) => (cur.width === r.width && cur.height === r.height ? cur : { width: r.width, height: r.height }));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ready, nested]);

  // ---- the website account: read again whenever it may have changed elsewhere

  const refreshAccount = useCallback(async () => {
    try {
      const response = await fetch("/api/play/me", { cache: "no-store" });
      if (!response.ok) return undefined;
      const body = (await response.json()) as { account: PlayAccount | null };
      const was = accountRef.current;
      accountRef.current = body.account;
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

  // ---- chat and timers live here, so the panel moving on never drops them

  const chat = useChat(props.chatMode);
  const gameColumnShown = !phone || phoneShows === "game";
  // The chatbox sits under the game when there is room; the panel shows it otherwise.
  const chatDocked = layout.chat && gameColumnShown && shown.tool !== "chat";
  const chatInPanel = shown.tool === "chat" && (!phone || phoneShows === "panel");
  const chatSeen = chatDocked || chatInPanel;
  const { setVisible: setChatVisible } = chat;
  useEffect(() => setChatVisible(chatSeen), [chatSeen, setChatVisible]);
  const chatDockedRef = useRef(chatDocked);
  useEffect(() => {
    chatDockedRef.current = layout.chat && gameColumnShown;
  });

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

  const gameVisible = gameOn && gameColumnShown && rect !== null && rect.width > 0;

  // ---- names

  const nameOf = useCallback(
    (tool: ToolId): string => {
      if (tool === "you" && !account) return "Welcome";
      const address = addressOfTool(tool);
      return address !== null && viewOf(address) ? nameOfView(address) : toolName(tool);
    },
    [account],
  );

  // ---- the panel moves

  /**
   * The address bar follows the panel: it shows the place the panel shows, so
   * copying it shares that place, and Back and Forward step through those
   * places (`popstate` below). Each step is a same-document entry, so neither
   * the page nor the game ever reloads. The panel's own back and forward, and
   * a page moving on in place, replace the entry instead.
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

  /** Every place the panel shows is marked: the panel flashes, and a phone turns to it. */
  const pointAtPanel = useCallback(() => {
    setFlashSeq((n) => n + 1);
    if (isPhoneNow()) setPhoneShows("panel");
  }, []);

  const chatboxRef = useRef<HTMLElement>(null);
  const pointAtChatbox = useCallback(() => {
    const box = chatboxRef.current;
    if (!box) return;
    box.classList.remove(s.flash);
    void box.offsetWidth;
    box.classList.add(s.flash);
    box.querySelector<HTMLInputElement>("input")?.focus();
  }, []);

  /** The panel shows `tool`: as a new step, in place of the step it is on, or at the step the browser's history names. */
  const show = useCallback(
    (tool: ToolId, opts: { history?: boolean; mode?: Show } = {}) => {
      setMenu(null);
      // The rules are for reading: they open over the window.
      if (tool === "page:/rules") {
        setSheet("rules");
        return;
      }
      // The chat already under the game is shown there, not twice.
      if (tool === "chat" && chatDockedRef.current) {
        pointAtChatbox();
        return;
      }
      const user = accountRef.current?.username ?? null;
      const mode = opts.mode ?? "visit";
      movePanel((p) => (mode === "replace" ? replace(p, tool, user) : mode === "seek" ? seek(p, tool, user) : visit(p, tool, user)));
      if (mode !== "replace") pointAtPanel();
      const address = addressOfTool(tool);
      if (address !== null && opts.history !== false) showAddress(address, mode === "replace" ? "replace" : "push");
    },
    [movePanel, pointAtPanel, pointAtChatbox, showAddress],
  );

  /** An address from a link: the panel shows its place, native or framed. */
  const showAddressPlace = useCallback(
    (address: string, opts: { history?: boolean; mode?: Show } = {}) => {
      const normal = normaliseAddress(address);
      if (normal === null) {
        say("That link doesn’t lead anywhere in Zanaris.", "bad");
        return;
      }
      show(toolForAddress(normal), opts);
    },
    [show, say],
  );

  /** The panel's own back (-1) or forward (+1). */
  const stepPanel = useCallback(
    (delta: number) => {
      const user = accountRef.current?.username ?? null;
      if (!canStep(panelRef.current, delta)) return;
      movePanel((p) => step(p, delta, user));
      const address = addressOfTool(current(panelRef.current));
      if (address !== null) showAddress(address, "replace");
    },
    [movePanel, showAddress],
  );

  const pickTab = useCallback(
    (tab: SideTab) => {
      show(tabTarget(panelRef.current, tab, accountRef.current?.username ?? null));
    },
    [show],
  );

  const pickWidth = useCallback(
    (w: Width) => {
      movePanel((p) => setWidth(p, w));
    },
    [movePanel],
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
      setMenu(null);
      setDialog({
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
    [props.worlds, settings.world, gameRunning, setSettings, say, world],
  );

  /** Back to the game: out of Read, and on a phone, the game shown. */
  const backToGame = useCallback(() => {
    setMenu(null);
    if (isPhoneNow()) {
      setPhoneShows("game");
      return;
    }
    if (widthOf(panelRef.current) === "read") movePanel((p) => setWidth(p, "side"));
    // The game takes the keys again.
    window.setTimeout(() => document.querySelector<HTMLIFrameElement>('iframe[title="The game"]')?.focus(), 0);
  }, [movePanel]);

  /** A link to the game, from a page or a view: the game this window already has. */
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
      if (!gameOn) {
        setGameOn(true);
        return;
      }
      backToGame();
    },
    [props.worlds, settings.world, switchWorld, gameOn, backToGame],
  );

  /**
   * Opens any address on the site: the place a link or the address bar
   * names. The few pages that are part of the window (logging in, the invite
   * box, the rules, the disclaimer) open as that part.
   */
  const openPlace = useCallback(
    (address: string, opts: { history?: boolean; mode?: Show } = {}) => {
      const path = address.split(/[?#]/)[0];
      switch (path) {
        case "/":
        case "/play":
          return;
        case "/account/login":
          if (accountRef.current) show("page:/account" as ToolId, opts);
          else setMenu({ kind: "login" });
          return;
        case "/register":
        case "/join":
          show("you", opts);
          return;
        case "/rules":
          setSheet("rules");
          return;
        case "/disclaimer":
          setArrival((cur) => cur ?? { step: "disclaimer", again: true });
          return;
      }
      const normal = normaliseAddress(address);
      if (normal === null || pageTool(normal) === null) {
        say("That address doesn’t lead anywhere in Zanaris.", "bad");
        return;
      }
      show(toolForAddress(normal), opts);
    },
    [show, say],
  );

  /** A framed page's link to a place the app draws: shown in the panel. */
  const openViewFromPage = useCallback(
    (path: string): boolean => {
      const target = linkTarget(path, "/", window.location.origin);
      if (target.kind !== "pane") return false;
      show(toolForAddress(target.address));
      return true;
    },
    [show],
  );

  // Next's router refreshing this document asks for /play, never for the
  // site page the address bar names (lib/play/refresh-guard.ts).
  useEffect(() => installRefreshGuard(), []);

  // A log saved anywhere in the app (Edit your log, a reply) is read again
  // wherever a log is open, so what you see is what visitors see.
  const [logStamp, setLogStamp] = useState(0);
  useEffect(() => watchLogWrites(() => setLogStamp((n) => n + 1)), []);

  // The address the browser opened opens in the panel, once: a one-off step
  // from the page's own address.
  const startedOnce = useRef(false);
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!ready || startedOnce.current) return;
    startedOnce.current = true;
    const start = props.start;
    window.history.replaceState({ playAt: start }, "", window.location.href);
    if (start) openPlace(start, { history: false });
  }, [ready, props.start, openPlace]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // An invite link lands on the Welcome box.
  const invitedOnce = useRef(false);
  useEffect(() => {
    if (!ready || invitedOnce.current || !invite || account) return;
    invitedOnce.current = true;
    show("you", { history: false });
    say("Your invite is here, in the panel.");
    // The code stays in the Welcome box; the address bar needn't keep it.
    if (window.location.search) window.history.replaceState(window.history.state, "", "/play");
  }, [ready, invite, account, show, say]);

  // Back and Forward show the place they step to; no new entry.
  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      const at = (event.state as { playAt?: unknown } | null)?.playAt;
      if (typeof at === "string") openPlace(at, { history: false, mode: "seek" });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [openPlace]);

  // ---- menus and sheets close on Escape, on a click elsewhere, and on a click into the game

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (dialog) setDialog(null);
      else if (menu) setMenu(null);
      else if (sheet) setSheet(null);
      else {
        // Out of Read, unless the key was for a field.
        const target = e.target as HTMLElement | null;
        if (target?.closest("input, textarea, select, [contenteditable]")) return;
        if (widthOf(panelRef.current) === "read" && !isPhoneNow()) backToGame();
      }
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
  }, [dialog, menu, sheet, backToGame]);

  // A menu is kept inside the window: one opened low opens upward.
  const menuKey = menu ? `${menu.kind}:${menu.kind === "link" ? `${menu.x},${menu.y}` : ""}` : null;
  useLayoutEffect(() => {
    if (!menuKey) return;
    for (const el of document.querySelectorAll<HTMLElement>("[data-menu][role=menu]")) {
      if (getComputedStyle(el).position !== "fixed") continue;
      const r = el.getBoundingClientRect();
      if (r.bottom > window.innerHeight - 6) el.style.top = `${Math.max(6, window.innerHeight - r.height - 6)}px`;
      if (r.right > window.innerWidth - 6) el.style.left = `${Math.max(6, window.innerWidth - r.width - 6)}px`;
    }
  }, [menuKey]);

  // ---- the game's own actions

  const requestCloseGame = useCallback(() => {
    setMenu(null);
    setDialog({
      title: "Close the game?",
      body: (
        <>
          <p>If you’re logged in to the game, you’ll be logged out.</p>
          <p className={s.dim}>The panel stays as it is, and the game’s place keeps a button to start it again.</p>
        </>
      ),
      actions: [
        { label: "Keep playing", tone: "quiet" },
        { label: "Close the game", tone: "red", run: () => setGameOn(false) },
      ],
    });
  }, []);

  const onSignedIn = useCallback(async () => {
    const me = await refreshAccount();
    setMenu(null);
    if (!me) say("Signed in, but the account could not be read. Try again shortly.", "bad");
  }, [refreshAccount, say]);

  const signOut = useCallback(async () => {
    setMenu(null);
    await fetch("/api/account/logout", { method: "POST" }).catch(() => null);
    accountRef.current = null;
    setAccount(null);
    say("Signed out of the website. The game wasn’t touched.");
  }, [say]);

  const resetPanel = useCallback(() => {
    setMenu(null);
    movePanel((p) => ({ ...p, widths: initialPanel().widths }));
    say("The panel is back to its usual width.");
  }, [movePanel, say]);

  // ---- the panel flashes for every place it is given

  const panelRef2 = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = panelRef2.current;
    if (!el || !flashSeq) return;
    el.classList.remove(s.flash);
    void el.offsetWidth;
    el.classList.add(s.flash);
  }, [flashSeq]);

  const ctx: PlayCtx = {
    say: (text: React.ReactNode) => say(text),
    hint: () => "",
    account,
    invite,
    gameTabName: null,
    open: (tool) => show(tool),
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
    resetLayout: resetPanel,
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

  const lit = tabOf(shown.tool, username);
  const chatUnread = chatSeen ? 0 : Object.values(chat.unread).reduce((a, b) => a + b, 0);
  const badges: Partial<Record<SideTab, string>> = {
    chat: chatUnread ? `${chatUnread}` : "",
    messages: account?.unread ? `${account.unread}` : "",
    timers: doneTimers ? `${doneTimers}` : "",
  };
  const logTool = account ? (`page:/adventurer/${account.username}` as ToolId) : null;

  /** What a native view showing `address` may ask of the window. */
  function viewCtxFor(address: string): ViewCtx {
    return {
      address,
      account,
      stamp: viewOf(address)?.kind === "log" ? logStamp : undefined,
      open: (to) => showAddressPlace(to),
      replace: (to) => showAddressPlace(to, { mode: "replace" }),
      openPage: (to) => {
        if (to === "/play" || to.startsWith("/play/") || to.startsWith("/play?")) {
          showGame();
          return;
        }
        openPlace(to);
      },
      linkMenu: (to, mx, my) => setMenu({ kind: "link", address: to, x: mx, y: my }),
      gameLink: (url) => {
        if (!gameHosts.includes(url.host)) return false;
        showGame(url);
        return true;
      },
      openLogin: () => setMenu({ kind: "login" }),
      say: (text) => say(text),
      go: (to) => {
        // Logging out from your Account: the panel reads as signed out and
        // says so; the game is the game's own sign-in.
        if (to.split("?")[0] === "/account/login") {
          accountRef.current = null;
          setAccount(null);
          say("Signed out of the website. The game wasn’t touched.");
          return;
        }
        openPlace(to);
      },
    };
  }

  function renderPlace(entry: Entry) {
    const tool = entry.tool;
    const address = addressOfTool(tool);
    const view = address === null ? null : viewOf(address);
    if (address !== null && view !== null && NATIVE_KINDS.has(view.kind)) {
      return <NativeBody kind={view.kind} ctx={viewCtxFor(address)} />;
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
        // Just the map, as large as the panel allows: no page bar, no instructions.
        return <iframe className={s.mapFrame} src="/worldmap/full" title="World map" />;
      default: {
        const path = pathFor(tool);
        if (!path) return <div className={s.pb}>Nothing to show.</div>;
        const id = entry.id;
        return (
          <PagePane
            start={path}
            saved={trails.get(id)}
            gameHosts={gameHosts}
            onTrail={(t) => {
              // A framed page that moved on is the place the panel shows,
              // so copying the address shares it. Its first report is not a move.
              const was = trails.get(id);
              trails.set(id, t);
              const now = t.stack[t.at]?.split("#")[0];
              if (!was || now === undefined || was.stack[was.at]?.split("#")[0] === now) return;
              const moved = pageTool(now);
              if (moved && currentEntry(panelRef.current).id === id) show(moved, { mode: "replace" });
            }}
            onLoaded={refreshSoon}
            onGameLink={showGame}
            onView={openViewFromPage}
          />
        );
      }
    }
  }

  function tabIcon(tab: SideTab): React.ReactNode {
    if (tab === "you" && account?.look) return <ChatheadFace look={account.look} size={30} />;
    const src =
      tab === "messages"
        ? itemIconSrc(683) ?? iconFor("page:/messages")
        : tab === "mylog"
          ? itemIconSrc(314) ?? iconFor("logs")
          : iconFor(tab);
    return <img src={src} alt="" draggable={false} />;
  }

  function tabRow(tabs: readonly SideTab[], where: "top" | "bottom") {
    return (
      <nav className={`${x.tabs} ${where === "bottom" ? x.tabsBottom : ""}`} aria-label={where === "top" ? "The community" : "You and the game"}>
        {tabs.map((tab) => {
          const on = lit === tab;
          const name = tab === "you" && !account ? "Welcome" : TAB_NAMES[tab];
          const label = tab === "logs" ? "Logs" : name;
          const badge = badges[tab];
          const docked = tab === "chat" && chatDocked;
          return (
            <button
              key={tab}
              type="button"
              className={x.tab}
              aria-current={on ? "page" : undefined}
              aria-label={`${name}${badge ? `, ${badge} new` : ""}`}
              title={docked ? "Chat: under the game" : on ? `${name}: click again for its start` : name}
              onClick={() => pickTab(tab)}
            >
              <span className={x.tabIcon}>{tabIcon(tab)}</span>
              <span className={x.tabLabel}>{label}</span>
              {badge ? <span className={x.badge}>{badge}</span> : null}
            </button>
          );
        })}
      </nav>
    );
  }

  const shownAddress = addressOfTool(shown.tool);
  const shownView = shownAddress === null ? null : viewOf(shownAddress);
  const ownLog = shownView?.kind === "log" && shownView.key !== null && shownView.key === username;
  const toolItem = (tool: ToolId, label?: React.ReactNode) => <MenuItem icon={iconFor(tool)} label={label ?? nameOf(tool)} onClick={() => show(tool)} />;

  return (
    <div className={`${s.app} ${phone ? s.phone : ""}`} ref={appRef}>
      {/* ---------------- the top row ---------------- */}
      <div className={`${s.bar} ${x.bar}`}>
        <button type="button" className={`${s.flatBtn} ${s.appbtn}`} data-menu-trigger aria-haspopup="menu" aria-expanded={menu?.kind === "app"} onClick={() => setMenu((m) => (m?.kind === "app" ? null : { kind: "app" }))}>
          <img src="/play/img/appicon.png" alt="" />
          Zanaris
          <I.Caret compact />
        </button>
        {phone ? (
          <div className={x.phoneSwitch} role="group" aria-label="Show">
            <button type="button" aria-pressed={phoneShows === "game"} onClick={() => setPhoneShows("game")}>
              <img src="/play/img/appicon.png" alt="" />
              Game
              {gameOn ? <span className={s.gameDot} title="Running" aria-label="running" /> : null}
            </button>
            <button type="button" aria-pressed={phoneShows === "panel"} onClick={() => setPhoneShows("panel")}>
              <img src={iconFor(shown.tool)} alt="" />
              {lit ? TAB_NAMES[lit] : nameOf(shown.tool)}
            </button>
          </div>
        ) : null}
        <span className={s.psp} />
        {!phone && world ? (
          <button type="button" className={`${s.flatBtn} ${x.worldBtn}`} title="Worlds: see them and switch" onClick={() => show("worlds")}>
            <img src={iconFor("worlds")} alt="" />
            {world.name}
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
            <div className={s.menuS} />
            {gameOn ? (
              <MenuItem icon={<I.CloseLine />} label="Close the game…" hint="asks first" tone="red" onClick={requestCloseGame} />
            ) : (
              <MenuItem icon={<img src="/play/img/appicon.png" alt="" />} label="Start the game" onClick={() => { setMenu(null); setGameOn(true); }} />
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
            {toolItem("you")}
            {toolItem("page:/messages" as ToolId, <>Messages{account.unread ? <span className={s.new}> · {account.unread} new</span> : null}</>)}
            {logTool ? toolItem(logTool, "Your Adventurer Log") : null}
            {toolItem("page:/account/adventurer-log/character" as ToolId, "Edit your log")}
            {toolItem("page:/account/records" as ToolId, "Your records")}
            {account.invitesEnabled ? toolItem("page:/account/invites" as ToolId, "Invite a friend") : null}
            {toolItem("page:/account" as ToolId, "Account settings")}
            <div className={s.menuS} />
            <MenuItem icon={<I.Leave />} label="Sign out of the website" hint="game unaffected" onClick={() => void signOut()} />
          </div>
        ) : null}

        {menu?.kind === "login" && !account ? (
          <div data-menu>
            <LoginMenu style={{ right: 6, top: 40 }} onSignedIn={onSignedIn} onInvite={() => show("you")} />
          </div>
        ) : null}
      </div>

      {/* ---------------- the game, and the panel beside it ---------------- */}
      <div className={x.stage} ref={stageRef} data-phone={phone ? phoneShows : undefined} data-width={phone ? undefined : width}>
        <div className={x.gameCol} style={phone ? undefined : { width: layout.column }}>
          {reading ? (
            <button type="button" className={x.backBar} onClick={backToGame} title="Back to the game (Esc)">
              <I.NavArrow />
              <span>Back to the game</span>
              <span className={x.backNote}>still running</span>
            </button>
          ) : null}
          <div className={x.slot} ref={setSlot} style={{ width: layout.game.width, height: layout.game.height }}>
            {gameOn ? null : (
              <div className={x.closed}>
                <p className={s.p}>The game is closed.</p>
                <button type="button" className={`${s.btn} ${s.btnRed}`} onClick={() => setGameOn(true)}>
                  Start the game
                </button>
                <p className={`${s.p} ${s.small} ${s.faint}`}>It opens on {world?.name ?? "the first world"}, at the login screen.</p>
              </div>
            )}
          </div>
          {chatDocked ? (
            <section className={x.chatbox} ref={chatboxRef} aria-label="Chat">
              <ChatPane ctx={ctx} />
            </section>
          ) : !phone && !reading ? (
            <p className={x.underGame}>{layout.chat ? "The chat is open in the panel." : "The chat moves into the panel while the window is this short."}</p>
          ) : null}
        </div>

        <section className={x.panel} ref={panelRef2} aria-label={`Panel: ${nameOf(shown.tool)}`}>
          {tabRow(TOP_TABS, "top")}
          <header className={x.head}>
            <button type="button" className={s.iconBtn} disabled={!canStep(panel, -1)} title="Back, in the panel" aria-label="Back in the panel" onClick={() => stepPanel(-1)}>
              <I.NavArrow />
            </button>
            <button type="button" className={s.iconBtn} disabled={!canStep(panel, 1)} title="Forward, in the panel" aria-label="Forward in the panel" onClick={() => stepPanel(1)}>
              <I.NavArrow forward />
            </button>
            <img className={x.headIcon} src={iconFor(shown.tool)} alt="" />
            <h2 className={x.title}>{nameOf(shown.tool)}</h2>
            {shown.tool === "you" && account ? <span className={s.pm}>{displayName(account.username)}</span> : null}
            {shownView?.kind === "log" && shownView.key ? <span className={s.pm}>{displayName(shownView.key)}</span> : null}
            {ownLog ? <span className={s.paneYou} title="Your own log, as anyone who opens it sees it">yours · as visitors see it</span> : null}
            {shownView?.kind === "owner" ? <span className={s.pm}>{OWNER_PAGE_NAMES[shownView.key ?? ""] ?? ""}</span> : null}
            {ownLog ? (
              <button type="button" className={s.paneTextBtn} title="Change what your log shows, in Edit your log" onClick={() => show("page:/account/adventurer-log/character" as ToolId)}>
                Edit
              </button>
            ) : null}
            <span className={s.psp} />
            {phone ? null : (
              <div className={x.widths} role="group" aria-label="Panel width">
                {WIDTHS.map((w) => (
                  <button key={w} type="button" aria-pressed={width === w} title={WIDTH_NAMES[w].tip} onClick={() => pickWidth(w)}>
                    <I.PanelWidth width={w} />
                    <span className={x.widthLabel}>{WIDTH_NAMES[w].label}</span>
                  </button>
                ))}
              </div>
            )}
          </header>
          <div className={x.body} key={shown.id}>
            {renderPlace(shown)}
          </div>
          {tabRow(BOTTOM_TABS, "bottom")}
        </section>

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
        <div className={s.menu} data-menu role="menu" style={{ position: "fixed", left: menu.x, top: menu.y + 4, minWidth: 230 }}>
          <div className={s.menuH}>{nameOf(toolForAddress(menu.address))}{viewOf(menu.address)?.kind === "log" ? `: ${displayName(viewOf(menu.address)!.key!)}` : ""}</div>
          <MenuItem icon={iconFor(toolForAddress(menu.address))} label="Open in the panel" onClick={() => showAddressPlace(menu.address)} />
          <MenuItem
            icon={<I.Bookmark />}
            label="Copy its address"
            onClick={() => {
              setMenu(null);
              void navigator.clipboard?.writeText(new URL(menu.address, window.location.origin).href).then(
                () => say("Copied. Anyone who opens it gets that place, beside their own game."),
                () => say("Couldn’t copy that here.", "bad"),
              );
            }}
          />
        </div>
      ) : null}

      {/* ---------------- the game: one frame for the life of the page ---------------- */}
      {ready && !arriving && gameOn && gameSrc ? (
        <div
          className={`${s.gameFrame} ${x.gameFrame}`}
          style={
            rect && rect.width > 0
              ? {
                  left: rect.left,
                  top: rect.top,
                  width: GAME_W,
                  height: GAME_H,
                  // Drawn at the slot's size; the client itself always has its own 765×503.
                  transform: `scale(${rect.width / GAME_W})`,
                  visibility: gameVisible ? "visible" : "hidden",
                  pointerEvents: gameVisible ? "auto" : "none",
                }
              : { visibility: "hidden", left: 0, top: 0, width: GAME_W, height: GAME_H }
          }
          aria-hidden={!gameVisible}
        >
          {/* Keyed on the address: a world switch is a new frame, never a navigation of this one. */}
          <iframe key={gameSrc} src={gameSrc} title="The game" allow="autoplay; fullscreen" tabIndex={gameVisible ? 0 : -1} />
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
      {sheet === "help" ? <HelpOverlay onClose={() => setSheet(null)} resetLayout={resetPanel} /> : null}
      {sheet === "rules" ? (
        <RulesOverlay
          onClose={() => setSheet(null)}
          openPage={(path) => {
            const tool = pageTool(path);
            if (tool) show(toolForAddress(path));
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
              if (e.key !== "Tab") return;
              const buttons = [...e.currentTarget.querySelectorAll<HTMLElement>("button")];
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
  disabled?: boolean;
  tone?: "red";
};

function MenuItem({ icon, label, hint, onClick, disabled, tone }: MenuItemProps) {
  return (
    <button type="button" role="menuitem" className={`${s.menuI} ${tone === "red" ? s.menuRed : ""}`} disabled={disabled} onClick={onClick}>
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
