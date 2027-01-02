/**
 * One Escape for every window on /play.
 *
 * Each thing that floats over the app (a menu, the Look, Go to, a dialog, a
 * peek card, the Settings window, the welcome) puts itself on one stack while
 * it is open. Escape closes the one on top and nothing under it, so two
 * windows never close on one key. When one closes, the focus goes back to
 * what had it when that window opened, unless the focus has already moved on
 * to something else still on the page.
 *
 * A field that uses Escape itself (clearing a search, leaving a rename) calls
 * `preventDefault`, and the stack leaves that key alone.
 */

import { useLayoutEffect, useRef } from "react";

export interface EscapeEntry {
  readonly id: number;
  /** Closes it. `null` holds Escape without closing anything (the first disclaimer). */
  readonly close: (() => void) | null;
  /** What had the focus when it opened. */
  readonly opener: Element | null;
  /**
   * What had it before that: a window whose field takes the focus as it
   * appears (`autoFocus`) has it before it joins the stack, so its opener is
   * its own field, gone when it closes.
   */
  readonly before?: Element | null;
  readonly returnFocus: boolean;
}

export interface EscapeStack {
  push(close: (() => void) | null, opener: Element | null, returnFocus?: boolean, before?: Element | null): number;
  /** Takes an entry off; returns it, so its focus can be given back. */
  remove(id: number): EscapeEntry | null;
  /** Escape was pressed: closes the top one. True when the key was used. */
  escape(): boolean;
  readonly size: number;
  top(): EscapeEntry | null;
}

export function escapeStack(): EscapeStack {
  let entries: EscapeEntry[] = [];
  let next = 1;
  return {
    push(close, opener, returnFocus = true, before = null) {
      const id = next++;
      entries = [...entries, { id, close, opener, returnFocus, before }];
      return id;
    },
    remove(id) {
      const found = entries.find((e) => e.id === id) ?? null;
      if (found) entries = entries.filter((e) => e.id !== id);
      return found;
    },
    escape() {
      const top = entries.at(-1);
      if (!top) return false;
      top.close?.();
      return true;
    },
    get size() {
      return entries.length;
    },
    top() {
      return entries.at(-1) ?? null;
    },
  };
}

/** Where the focus should go when a window closes, or null to leave it. */
export function focusBack(entry: EscapeEntry, active: Element | null, body: Element | null): Element | null {
  if (!entry.returnFocus) return null;
  // The focus moved on to something else that is still there: leave it be.
  if (active && active !== body && active.isConnected) return null;
  if (entry.opener?.isConnected) return entry.opener;
  return entry.before?.isConnected ? entry.before : null;
}

const stack = escapeStack();
let listening = false;

// The last two things to have the focus, for `before`.
let focusNow: Element | null = null;
let focusBefore: Element | null = null;
if (typeof document !== "undefined") {
  document.addEventListener(
    "focusin",
    (e) => {
      const to = e.target instanceof Element ? e.target : null;
      if (to === focusNow) return;
      focusBefore = focusNow;
      focusNow = to;
    },
    true,
  );
}

function onKey(e: KeyboardEvent) {
  if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
  if (stack.escape()) {
    e.preventDefault();
    e.stopPropagation();
  }
}

function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("keydown", onKey);
}

/** True while anything is open on the stack (so the app's own keys can wait). */
export function escapeOpen(): boolean {
  return stack.size > 0;
}

/**
 * Puts a window on the Escape stack while `open` is true. `onEscape` is
 * called when Escape reaches it; pass `null` to hold Escape without closing.
 */
export function useEscape(open: boolean, onEscape: (() => void) | null, options: { returnFocus?: boolean } = {}): void {
  const latest = useRef(onEscape);
  useLayoutEffect(() => {
    latest.current = onEscape;
  });
  const holds = onEscape === null;
  const returnFocus = options.returnFocus ?? true;
  // Before any window's own effects run, so `opener` is what had the focus before it opened.
  useLayoutEffect(() => {
    if (!open) return;
    listen();
    const active = typeof document === "undefined" ? null : document.activeElement;
    const opener = active === document.body ? null : active;
    const before = opener === focusNow ? focusBefore : focusNow;
    const id = stack.push(holds ? null : () => latest.current?.(), opener, returnFocus, before);
    return () => {
      const entry = stack.remove(id);
      if (!entry) return;
      // After React has taken the window away, so a focus inside it has fallen to the body.
      queueMicrotask(() => {
        const to = focusBack(entry, document.activeElement, document.body);
        if (to instanceof HTMLElement) to.focus({ preventScroll: true });
      });
    };
  }, [open, holds, returnFocus]);
}
