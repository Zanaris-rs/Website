"use client";

import { useEffect, useRef } from "react";

/**
 * Keeps `text` under `key` once it differs from what loading left. The first
 * render after `ready` holds what was read back (or the defaults), so that is
 * taken as written: opening the page writes nothing.
 */
export function useWriteWhenChanged(ready: boolean, key: string, text: string) {
  const unchanged = useRef<string | null>(null);
  useEffect(() => {
    if (!ready) return;
    if (unchanged.current === null) unchanged.current = text;
    if (text === unchanged.current) return;
    unchanged.current = text;
    localStorage.setItem(key, text);
  }, [ready, key, text]);
}
