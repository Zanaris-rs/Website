/**
 * The game's frame and the stage's shared constants.
 *
 * The game is one frame for the life of the page. Nothing here can remount
 * it: where it is drawn is only a box and a scale (`StageApp.tsx` lays the
 * frame over a measured slot and scales it). How the window shares its width
 * is `dock.ts`; the tabs are `tabs.ts`.
 */

/** The client's canvas. */
export const GAME_W = 765;
export const GAME_H = 503;
/**
 * The client's page as it draws itself: the canvas and the row of controls
 * under it. The frame is always this size; only its scale changes, so the
 * client never sees a resize.
 */
export const FRAME_W = 765;
export const FRAME_H = 535;
/** The docked game's own strip above it: world, size, buttons. */
export const GAME_HEAD_H = 30;

/** The drawer's tabs: chat and the kit's small tools. */
export type DrawerTab = "chat" | "worlds" | "timers" | "settings";
export const DRAWER_TABS: readonly DrawerTab[] = ["chat", "worlds", "timers", "settings"];

/** The place a new tab opens on, and the front door's: The Square. */
export const HOME = "/community";

/** The scale that fits the frame in a box, never above `max`. */
export function fitScale(box: { width: number; height: number }, max = 1): number {
  if (box.width <= 0 || box.height <= 0) return 0;
  return Math.min(max, box.width / FRAME_W, box.height / FRAME_H);
}

/** The frame placed in a box: its scale, and the offset that centres it there. */
export function placeFrame(box: { width: number; height: number }, max = 1): { scale: number; x: number; y: number } {
  const scale = fitScale(box, max);
  return {
    scale,
    x: Math.max(0, Math.round((box.width - FRAME_W * scale) / 2)),
    y: Math.max(0, Math.round((box.height - FRAME_H * scale) / 2)),
  };
}

/**
 * A name for a framed page the registry has no name for ("Page"): its first
 * path part, in words. `/economy/items` is "Economy".
 */
export function pageName(address: string, known: string): string {
  if (known !== "Page") return known;
  const first = pathOfAddress(address).split("/")[1] ?? "";
  if (!/^[a-z][a-z0-9-]*$/i.test(first)) return known;
  const words = first.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function pathOfAddress(address: string): string {
  return address.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
}
