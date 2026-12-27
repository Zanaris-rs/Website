"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useWriteWhenChanged } from "./useWriteWhenChanged";

/**
 * Countdown timers, held by the window so they keep running while their pane
 * is in another tab or closed. Stored in the browser; a running timer stores
 * when it ends, so a reload picks it up where it was.
 */

export type Timer = {
  readonly id: string;
  readonly name: string;
  readonly seconds: number;
  /** Epoch ms it ends at while running; null while stopped. */
  readonly endsAt: number | null;
  /** Seconds left while stopped. */
  readonly left: number;
  readonly done: boolean;
};

const KEY = "zanaris.play.timers.v1";

function load(): Timer[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (t): t is Timer =>
          t &&
          typeof t.id === "string" &&
          typeof t.name === "string" &&
          typeof t.seconds === "number" &&
          typeof t.left === "number" &&
          (t.endsAt === null || typeof t.endsAt === "number"),
      )
      .slice(0, 12)
      .map((t) => ({ ...t, done: Boolean(t.done) }));
  } catch {
    return [];
  }
}

export function secondsLeft(timer: Timer, now: number): number {
  if (timer.endsAt === null) return timer.left;
  return Math.max(0, Math.ceil((timer.endsAt - now) / 1000));
}

export function formatClock(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0");
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export type Timers = {
  readonly timers: readonly Timer[];
  readonly now: number;
  add(name: string, seconds: number): void;
  toggle(id: string): void;
  reset(id: string): void;
  remove(id: string): void;
};

export function useTimers(onDone: (timer: Timer) => void): Timers {
  const [timers, setTimers] = useState<Timer[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [loaded, setLoaded] = useState(false);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    // Stored timers are only readable after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTimers(load());
    setLoaded(true);
  }, []);

  // Not before the stored list is in (the first render's empty list would
  // overwrite it), and then only once the list differs from what was read.
  useWriteWhenChanged(loaded, KEY, JSON.stringify(timers));

  const running = timers.some((t) => t.endsAt !== null);
  useEffect(() => {
    if (!running) return;
    const tick = window.setInterval(() => {
      const at = Date.now();
      setNow(at);
      setTimers((list) => {
        let changed = false;
        const next = list.map((t) => {
          if (t.endsAt !== null && t.endsAt <= at) {
            changed = true;
            const finished = { ...t, endsAt: null, left: 0, done: true };
            queueMicrotask(() => doneRef.current(finished));
            return finished;
          }
          return t;
        });
        return changed ? next : list;
      });
    }, 250);
    return () => window.clearInterval(tick);
  }, [running]);

  const add = useCallback((name: string, seconds: number) => {
    const clean = name.trim().slice(0, 24) || "Timer";
    const s = Math.max(1, Math.min(24 * 3600, Math.round(seconds)));
    setTimers((list) => [
      ...list,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: clean, seconds: s, endsAt: Date.now() + s * 1000, left: s, done: false },
    ].slice(-12));
    setNow(Date.now());
  }, []);

  const toggle = useCallback((id: string) => {
    const at = Date.now();
    setNow(at);
    setTimers((list) =>
      list.map((t) => {
        if (t.id !== id) return t;
        if (t.endsAt !== null) return { ...t, endsAt: null, left: secondsLeft(t, at) };
        const left = t.done || t.left <= 0 ? t.seconds : t.left;
        return { ...t, endsAt: at + left * 1000, left, done: false };
      }),
    );
  }, []);

  const reset = useCallback((id: string) => {
    setTimers((list) => list.map((t) => (t.id === id ? { ...t, endsAt: null, left: t.seconds, done: false } : t)));
  }, []);

  const remove = useCallback((id: string) => setTimers((list) => list.filter((t) => t.id !== id)), []);

  return { timers, now, add, toggle, reset, remove };
}
