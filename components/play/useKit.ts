"use client";

import { useEffect, useState } from "react";

import { kitBridge, readHomeWorld, type KitHomeWorld, type ZanarisKit } from "@/lib/play/kit";

/**
 * Zanaris Kit's bridge and your home server's state, when this page is the
 * kit's Zanaris window (`lib/play/kit.ts`). Null on the first render, the
 * server's, so the page hydrates the same in a browser and in the kit; the
 * bridge is read once the page is up.
 */
export function useKit(): { kit: ZanarisKit | null; home: KitHomeWorld | null } {
  const [kit, setKit] = useState<ZanarisKit | null>(null);
  const [home, setHome] = useState<KitHomeWorld | null>(null);

  useEffect(() => {
    const bridge = kitBridge();
    if (!bridge) return;
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the bridge exists only in the browser, after hydration
    setKit(bridge);
    const off = bridge.homeWorld.onChange((raw) => {
      if (live) setHome(readHomeWorld(raw));
    });
    void bridge.homeWorld.get().then((raw) => {
      if (live) setHome((cur) => cur ?? readHomeWorld(raw));
    });
    return () => {
      live = false;
      off();
    };
  }, []);

  return { kit, home };
}
