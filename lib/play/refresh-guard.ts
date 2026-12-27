/**
 * Keeps Next's router from swapping the app for a site page.
 *
 * The app's address bar shows the place it opened (`/adventurer/zezima`),
 * but the document is `/play`. When Next's router refreshes a document (a
 * dev rebuild, a Back it has no copy of), it asks the server for the data
 * of the current address, and the server answers with the site's log page:
 * that would replace the app, and the game with it. The proxy can't tell
 * that request from a pane's frame refreshing its own page, because Next
 * hides its router headers from the proxy. So the app's own document sends
 * those requests to `/play` instead, naming the place, and gets the app back.
 */

/** Where the app's router request for `input` should go instead; null to leave it. */
export function guardedUrl(input: string, origin: string, isRouterRequest: boolean): string | null {
  if (!isRouterRequest) return null;
  let url: URL;
  try {
    url = new URL(input, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  if (url.pathname === "/play" || url.pathname.startsWith("/play/")) return null;
  const rsc = url.searchParams.get("_rsc");
  url.searchParams.delete("_rsc");
  const at = url.pathname + url.search;
  const app = new URL("/play", origin);
  if (rsc !== null) app.searchParams.set("_rsc", rsc);
  app.searchParams.set("at", at);
  return app.href;
}

/** Installs the guard on this document's `fetch`; returns its removal. */
export function installRefreshGuard(): () => void {
  const original = window.fetch;
  const guarded: typeof fetch = (input, init) => {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const to = guardedUrl(href, window.location.origin, headers.get("rsc") === "1");
    if (to === null) return original(input, init);
    return original(input instanceof Request ? new Request(to, input) : to, init);
  };
  window.fetch = guarded;
  return () => {
    if (window.fetch === guarded) window.fetch = original;
  };
}
