import { useSyncExternalStore } from "react";

/** The modifier the app's shortcuts take: ⌘ on a Mac, Ctrl elsewhere. */
export type ModKey = "⌘" | "Ctrl";

/** Whether a platform string names an Apple computer, phone or tablet. */
export function isApplePlatform(platform: string): boolean {
  return /mac|iphone|ipad|ipod/i.test(platform);
}

function platform(): string {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return nav.userAgentData?.platform || nav.platform || "";
}

const never = () => () => {};

/**
 * The modifier to print beside a shortcut. The shortcuts themselves take
 * either key; this is only the label, so a Mac doesn't read "Ctrl K" for what
 * its keyboard calls ⌘K. The server, and the first render that matches it,
 * say Ctrl; the browser's own answer follows straight after.
 */
export function useModKey(): ModKey {
  return useSyncExternalStore(
    never,
    () => (isApplePlatform(platform()) ? "⌘" : "Ctrl"),
    () => "Ctrl",
  );
}
