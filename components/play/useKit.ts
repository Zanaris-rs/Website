"use client";

import { useEffect, useState } from "react";

import { kitBridge, readHomeWorld, readUpdate, type KitHomeWorld, type KitUpdate, type ZanarisKit } from "@/lib/play/kit";

/**
 * Zanaris Kit's bridge, your home server's state and the kit's update button, when this page is the
 * kit's Zanaris window (`lib/play/kit.ts`). Null on the first render, the
 * server's, so the page hydrates the same in a browser and in the kit; the
 * bridge is read once the page is up.
 */
export function useKit(): { kit: ZanarisKit | null; home: KitHomeWorld | null; update: KitUpdate | null } {
  const [kit, setKit] = useState<ZanarisKit | null>(null);
  const [home, setHome] = useState<KitHomeWorld | null>(null);
  const [update, setUpdate] = useState<KitUpdate | null>(null);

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
    // An older kit has no update on its bridge; its game windows still show theirs.
    const offUpdate =
      bridge.update?.onChange((raw) => {
        if (live) setUpdate(readUpdate(raw));
      }) ?? (() => undefined);
    void bridge.update?.get().then((raw) => {
      if (live) setUpdate(readUpdate(raw));
    });
    return () => {
      live = false;
      off();
      offUpdate();
    };
  }, []);

  return { kit, home, update };
}
