"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  DEFAULT_CHANNELS,
  IRC_WEBSOCKET_URL,
  cleanText,
  eventFor,
  ircNick,
  joinLine,
  parseLine,
  registerLines,
  sayLine,
} from "@/lib/play/irc";

/**
 * The chat connection, held by the window rather than by a pane: a pane is
 * unmounted when its tab is not in front or when it moves, and the chat must
 * not drop its connection or its history for either.
 *
 * Two transports. `irc` is the real thing, SwiftIRC over its WebSocket port,
 * and only connects when the person presses Connect. `demo` never touches the
 * network: a scripted room for checking the window locally, where what you
 * type is shown and sent nowhere.
 */

export type ChatMode = "irc" | "demo";

export type ChatLine = {
  readonly id: number;
  readonly at: number;
  readonly from: string;
  readonly text: string;
  readonly kind: "say" | "action" | "system";
};

export type ChatState = {
  readonly mode: ChatMode;
  readonly status: "idle" | "connecting" | "connected" | "error";
  readonly nick: string | null;
  readonly error: string | null;
  readonly rooms: readonly string[];
  readonly room: string;
  readonly lines: Readonly<Record<string, readonly ChatLine[]>>;
  readonly unread: Readonly<Record<string, number>>;
};

export type Chat = ChatState & {
  connect(nick: string): void;
  disconnect(): void;
  say(text: string): void;
  pick(room: string): void;
  /** Whether a chat pane is on screen; unread counts every room while it is not. */
  setVisible(visible: boolean): void;
};

const MAX_LINES = 300;

// Made-up names, so the demo never puts words in a real account's mouth.
const DEMO_SCRIPT: readonly [string, string, string][] = [
  ["#Zanaris", "Demo_Guide", "This is a demo room. World 1 is up."],
  ["#2004scape", "Demo_Archer", "anyone know where to train range at 30?"],
  ["#Zanaris", "Demo_Baker", "tea at lumby castle in 10 :)"],
  ["#2004scape", "Demo_Dwarf", "dwarves on ice mountain, bring bronze arrows"],
  ["#LostHQ", "Demo_Scribe", "the clue guide for medium scrolls got updated"],
  ["#Zanaris", "Demo_Fisher", "99 fishing!!"],
  ["#Zanaris", "Demo_Baker", "gz!"],
  ["#2004scape", "Demo_Woodie", "yews behind varrock castle are free"],
];

let nextId = 1;

function line(from: string, text: string, kind: ChatLine["kind"] = "say"): ChatLine {
  return { id: nextId++, at: Date.now(), from, text, kind };
}

export function useChat(mode: ChatMode): Chat {
  const [state, setState] = useState<ChatState>(() => ({
    mode,
    status: "idle",
    nick: null,
    error: null,
    rooms: [...DEFAULT_CHANNELS],
    room: DEFAULT_CHANNELS[0],
    lines: {},
    unread: {},
  }));
  const socket = useRef<WebSocket | null>(null);
  const demoTimer = useRef<number | null>(null);
  const roomRef = useRef(state.room);
  const visibleRef = useRef(false);
  useEffect(() => {
    roomRef.current = state.room;
  }, [state.room]);

  const add = useCallback((room: string, entry: ChatLine) => {
    setState((s) => {
      const lines = { ...s.lines, [room]: [...(s.lines[room] ?? []), entry].slice(-MAX_LINES) };
      const seen = room === roomRef.current && visibleRef.current;
      const unread = seen || entry.kind === "system" ? s.unread : { ...s.unread, [room]: (s.unread[room] ?? 0) + 1 };
      const rooms = s.rooms.includes(room) ? s.rooms : [...s.rooms, room];
      return { ...s, lines, unread, rooms };
    });
  }, []);

  const stop = useCallback(() => {
    if (demoTimer.current !== null) window.clearInterval(demoTimer.current);
    demoTimer.current = null;
    const ws = socket.current;
    socket.current = null;
    if (ws && ws.readyState <= WebSocket.OPEN) {
      try {
        ws.send("QUIT :Bye\r\n");
      } catch {
        /* already closing */
      }
      ws.close();
    }
  }, []);

  useEffect(() => stop, [stop]);

  const connect = useCallback(
    (wanted: string) => {
      const nick = ircNick(wanted);
      if (!nick) {
        setState((s) => ({ ...s, status: "error", error: "A nick needs at least one letter." }));
        return;
      }
      stop();
      if (mode === "demo") {
        setState((s) => ({ ...s, status: "connected", nick, error: null }));
        for (const room of DEFAULT_CHANNELS) add(room, line("", `Demo chat: nothing you write here leaves this browser.`, "system"));
        let step = 0;
        demoTimer.current = window.setInterval(() => {
          const [room, from, text] = DEMO_SCRIPT[step % DEMO_SCRIPT.length];
          add(room, line(from, text));
          step++;
        }, 2500);
        return;
      }
      setState((s) => ({ ...s, status: "connecting", nick, error: null }));
      let ws: WebSocket;
      try {
        ws = new WebSocket(IRC_WEBSOCKET_URL);
      } catch {
        setState((s) => ({ ...s, status: "error", error: "Could not reach the chat server." }));
        return;
      }
      socket.current = ws;
      let me = nick;
      let tries = 0;
      const send = (raw: string) => ws.readyState === WebSocket.OPEN && ws.send(raw + "\r\n");
      ws.onopen = () => registerLines(me).forEach(send);
      ws.onmessage = (event) => {
        const text = typeof event.data === "string" ? event.data : "";
        for (const raw of text.split(/\r?\n/)) {
          const parsed = parseLine(raw);
          if (!parsed) continue;
          const ev = eventFor(parsed, me);
          if (!ev) continue;
          switch (ev.kind) {
            case "pong":
              send(ev.reply);
              break;
            case "registered":
              me = ev.nick;
              setState((s) => ({ ...s, status: "connected", nick: me }));
              send(joinLine(DEFAULT_CHANNELS));
              break;
            case "nickInUse":
              tries++;
              me = `${nick.slice(0, 26)}${tries}`;
              send(`NICK ${me}`);
              break;
            case "message":
              add(ev.channel, line(ev.from, ev.text, ev.action ? "action" : "say"));
              break;
            case "joined":
              if (ev.who === me) add(ev.channel, line("", `You joined ${ev.channel}.`, "system"));
              break;
            case "error":
              setState((s) => ({ ...s, status: "error", error: ev.text }));
              break;
            default:
              break;
          }
        }
      };
      ws.onerror = () => setState((s) => ({ ...s, status: "error", error: "The chat connection failed." }));
      ws.onclose = () =>
        setState((s) => (socket.current === ws ? { ...s, status: s.status === "error" ? "error" : "idle" } : s));
    },
    [add, mode, stop],
  );

  const disconnect = useCallback(() => {
    stop();
    setState((s) => ({ ...s, status: "idle" }));
  }, [stop]);

  const say = useCallback(
    (text: string) => {
      const clean = cleanText(text);
      if (!clean) return;
      const room = roomRef.current;
      setState((s) => {
        const me = s.nick ?? "you";
        const entry = line(me, s.mode === "demo" ? `${clean}  (demo: not sent)` : clean);
        return { ...s, lines: { ...s.lines, [room]: [...(s.lines[room] ?? []), entry].slice(-MAX_LINES) } };
      });
      const ws = socket.current;
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(sayLine(room, clean) + "\r\n");
    },
    [],
  );

  const pick = useCallback((room: string) => {
    setState((s) => ({ ...s, room, unread: { ...s.unread, [room]: 0 } }));
  }, []);

  const setVisible = useCallback((visible: boolean) => {
    visibleRef.current = visible;
    if (visible) setState((s) => (s.unread[s.room] ? { ...s, unread: { ...s.unread, [s.room]: 0 } } : s));
  }, []);

  return { ...state, connect, disconnect, say, pick, setVisible };
}
