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
   * What had it before that, newest first: a window whose field takes the
   * focus as it appears (`autoFocus`) has it before it joins the stack, so
   * its opener is its own field; a menu item that opened it is gone too.
   */
  readonly before?: readonly Element[];
  readonly returnFocus: boolean;
}

export interface EscapeStack {
  push(close: (() => void) | null, opener: Element | null, returnFocus?: boolean, before?: readonly Element[]): number;
  /** Takes an entry off; returns it, so its focus can be given back. */
  remove(id: number): EscapeEntry | null;
  /** Puts an entry back on top: the window was brought to the front. */
  raise(id: number): void;
  /** Escape was pressed: closes the top one. True when the key was used. */
  escape(): boolean;
  readonly size: number;
  top(): EscapeEntry | null;
}

export function escapeStack(): EscapeStack {
  let entries: EscapeEntry[] = [];
  let next = 1;
  return {
    push(close, opener, returnFocus = true, before = []) {
      const id = next++;
      entries = [...entries, { id, close, opener, returnFocus, before }];
      return id;
    },
    remove(id) {
      const found = entries.find((e) => e.id === id) ?? null;
      if (found) entries = entries.filter((e) => e.id !== id);
      return found;
    },
    raise(id) {
      const found = entries.find((e) => e.id === id);
      if (found) entries = [...entries.filter((e) => e.id !== id), found];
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
  return entry.before?.find((e) => e.isConnected && e !== body) ?? null;
}

const stack = escapeStack();
let listening = false;

// The last few things to have the focus, newest first, for `before`.
const FOCUS_KEPT = 12;
let focusTrail: Element[] = [];
if (typeof document !== "undefined") {
  document.addEventListener(
    "focusin",
    (e) => {
      const to = e.target instanceof Element ? e.target : null;
      if (!to || to === focusTrail[0]) return;
      focusTrail = [to, ...focusTrail.filter((f) => f !== to)].slice(0, FOCUS_KEPT);
    },
    true,
  );
}

/** A field with something typed in it (outside a modal box like Go to, whose field is the box). */
function typedIn(t: EventTarget | null): HTMLElement | null {
  if (!(t instanceof HTMLElement) || t.closest("[aria-modal='true']")) return null;
  if (t.isContentEditable) return t;
  if (t instanceof HTMLTextAreaElement && t.value !== "") return t;
  if (t instanceof HTMLInputElement && t.value !== "" && !["checkbox", "radio", "button", "submit", "range", "color", "file"].includes(t.type)) return t;
  return null;
}

function onKey(e: KeyboardEvent) {
  if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
  // The first Escape in a field with typing in it leaves the field, not the
  // window: what was typed isn't lost to a key pressed once too often.
  const field = typedIn(e.target);
  if (field && stack.size > 0) {
    e.preventDefault();
    const home = field.parentElement?.closest<HTMLElement>("[tabindex='-1'], [role=dialog]");
    if (home) home.focus({ preventScroll: true });
    else field.blur();
    return;
  }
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

/**
 * Puts a window on the Escape stack while `open` is true. `onEscape` is
 * called when Escape reaches it; pass `null` to hold Escape without closing.
 */
export function useEscape(open: boolean, onEscape: (() => void) | null, options: { returnFocus?: boolean; raise?: boolean } = {}): void {
  const latest = useRef(onEscape);
  useLayoutEffect(() => {
    latest.current = onEscape;
  });
  const holds = onEscape === null;
  const pushed = useRef<number | null>(null);
  // Brought to the front: Escape is for what you see on top.
  const raise = options.raise ?? false;
  useLayoutEffect(() => {
    if (raise && pushed.current !== null) stack.raise(pushed.current);
  }, [raise]);
  const returnFocus = options.returnFocus ?? true;
  // Before any window's own effects run, so `opener` is what had the focus before it opened.
  useLayoutEffect(() => {
    if (!open) return;
    listen();
    const active = typeof document === "undefined" ? null : document.activeElement;
    const opener = active === document.body ? null : active;
    const before = focusTrail.filter((f) => f !== opener);
    const id = stack.push(holds ? null : () => latest.current?.(), opener, returnFocus, before);
    pushed.current = id;
    return () => {
      pushed.current = null;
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
