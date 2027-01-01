"use client";

import { useEffect, type RefObject } from "react";

/**
 * Where each pane was scrolled to at each place it has shown, for this visit.
 * Keyed by pane and address, so going back to a guide (after a link in it
 * opened the map in the same pane) lands where you were reading.
 */
const kept = new Map<string, number>();

/** The pane's own scroller: of everything in it that scrolls, the tallest. */
function scrollerIn(root: HTMLElement): HTMLElement | null {
  let best: HTMLElement | null = null;
  for (const el of root.querySelectorAll<HTMLElement>("*")) {
    if (el.scrollHeight <= el.clientHeight + 1) continue;
    if (!/(auto|scroll)/.test(getComputedStyle(el).overflowY)) continue;
    if (!best || el.scrollHeight > best.scrollHeight) best = el;
  }
  return best;
}

export function useKeepScroll(ref: RefObject<HTMLElement | null>, leafId: string, address: string | null) {
  useEffect(() => {
    const root = ref.current;
    if (!root || address === null) return;
    const key = `${leafId} ${address}`;
    const onScroll = (e: Event) => {
      const el = e.target;
      if (el instanceof HTMLElement && el.scrollHeight > el.clientHeight) kept.set(key, el.scrollTop);
    };
    root.addEventListener("scroll", onScroll, true);

    // Back at a place it has shown: wait for the view to draw (a view may
    // load its code or data first), then scroll to where it was.
    const want = kept.get(key);
    let frame = 0;
    if (want) {
      const until = performance.now() + 3000;
      const restore = () => {
        const el = scrollerIn(root);
        if (el && (el.scrollHeight - el.clientHeight >= want || performance.now() > until)) {
          el.scrollTop = want;
          return;
        }
        if (performance.now() <= until) frame = requestAnimationFrame(restore);
      };
      frame = requestAnimationFrame(restore);
    }
    return () => {
      root.removeEventListener("scroll", onScroll, true);
      cancelAnimationFrame(frame);
    };
  }, [ref, leafId, address]);
}
