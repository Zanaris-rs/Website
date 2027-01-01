/**
 * The app inside Zanaris Kit.
 *
 * The kit's Zanaris window is this page, loaded live from the site: the kit
 * and the browser show one app. What the kit adds, it offers through a bridge
 * its preload puts on the window as `window.zanarisKit`, and only on this
 * page. In a browser there is none and nothing here changes anything.
 *
 * What it adds today is your home server, a world the kit runs on this
 * computer listed beside the site's own worlds, and the kit's own update,
 * whose button sits in the bar where the kit's game windows have theirs. The types are the kit's
 * (`src/shared/app.ts` in Zanaris-kit), copied field for field.
 */

import type { WorldEntry } from "@/lib/worlds";

export type HomeWorldStatus = "stopped" | "missing" | "downloading" | "preparing" | "starting" | "ready" | "stopping" | "failed";

export type KitHomeWorld = {
  status: HomeWorldStatus;
  /** The world's origin while it is ready. */
  url: string | null;
  reason: string | null;
  revision: number;
  /** Whether this window asked for it. */
  wanted: boolean;
  /** The build's download, 0–1, while one runs. */
  progress: number | null;
};

export type ZanarisKit = {
  version: string;
  platform: string;
  homeWorld: {
    get(): Promise<KitHomeWorld | null>;
    start(): Promise<void>;
    stop(): Promise<void>;
    download(): Promise<void>;
    onChange(cb: (world: KitHomeWorld) => void): () => void;
  };
  openHomeServer(): Promise<void>;
  /** Absent in a kit older than 0.9.6. */
  update?: {
    get(): Promise<KitUpdate | null>;
    /** The kit's update dialog: download, restart, or try again. */
    press(): Promise<void>;
    onChange(cb: (update: KitUpdate | null) => void): () => void;
  };
};

/** The kit's update button: "Update 0.9.6", "Updating 40%", "Restart to Update", "Update failed". */
export type KitUpdate = {
  label: string;
  title?: string;
};

/** The id the home server's world goes by. The site's worlds count from 1. */
export const HOME_WORLD_ID = 0;

/** The home server as a world in the list. It has no address until it runs. */
export const HOME_WORLD: WorldEntry = { id: HOME_WORLD_ID, name: "Home server", region: "This computer", members: true, url: "" };

const STATUSES: readonly HomeWorldStatus[] = ["stopped", "missing", "downloading", "preparing", "starting", "ready", "stopping", "failed"];

/** The kit's bridge, when this page is the kit's Zanaris window; null in a browser. */
export function kitBridge(): ZanarisKit | null {
  if (typeof window === "undefined") return null;
  const kit = (window as { zanarisKit?: unknown }).zanarisKit;
  if (typeof kit !== "object" || kit === null) return null;
  const k = kit as Partial<ZanarisKit>;
  return typeof k.version === "string" && typeof k.homeWorld === "object" && k.homeWorld !== null ? (k as ZanarisKit) : null;
}

/** What the kit sent, checked: the bridge is another program's, so nothing is trusted unread. */
export function readHomeWorld(raw: unknown): KitHomeWorld | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!STATUSES.includes(r.status as HomeWorldStatus)) return null;
  let url: string | null = null;
  if (typeof r.url === "string") {
    try {
      const u = new URL(r.url);
      // Only this computer: the kit runs the world on loopback, and nothing else may become the game's frame.
      if (u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost")) url = u.origin;
    } catch {
      url = null;
    }
  }
  return {
    status: r.status as HomeWorldStatus,
    url: r.status === "ready" ? url : null,
    reason: typeof r.reason === "string" ? r.reason.slice(0, 300) : null,
    revision: typeof r.revision === "number" ? r.revision : 0,
    wanted: r.wanted === true,
    progress: typeof r.progress === "number" && r.progress >= 0 && r.progress <= 1 ? r.progress : null,
  };
}

/** The world's state in a few words, for its row in Worlds and the game's pane while it gets ready. */
export function homeWorldNote(world: KitHomeWorld | null): string {
  if (!world) return "asking the kit…";
  switch (world.status) {
    case "ready":
      return "running";
    case "missing":
      return world.reason ? `its build didn’t download: ${world.reason}` : "its build isn’t downloaded yet";
    case "downloading":
      return world.progress === null ? "downloading its build…" : `downloading its build… ${Math.round(world.progress * 100)}%`;
    case "preparing":
    case "starting":
      return "starting…";
    case "stopping":
      return "stopping…";
    case "failed":
      return world.reason ? `didn’t start: ${world.reason}` : "didn’t start";
    case "stopped":
      return world.wanted ? "starting…" : "starts when you play on it";
  }
}

/** What the game's pane offers while the world isn't ready: a download, a retry, or nothing to press. */
export function homeWorldAction(world: KitHomeWorld | null): "download" | "retry" | null {
  if (!world) return null;
  if (world.status === "missing") return "download";
  if (world.status === "failed") return "retry";
  return null;
}

/** The kit's update button, checked like everything else from the bridge; null for none or nonsense. */
export function readUpdate(raw: unknown): KitUpdate | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.label !== "string" || r.label.trim() === "") return null;
  const update: KitUpdate = { label: r.label.slice(0, 40) };
  if (typeof r.title === "string" && r.title !== "") update.title = r.title.slice(0, 120);
  return update;
}
