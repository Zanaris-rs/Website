/**
 * Notices the site's forms saving something a log shows, so the app can
 * read your log again where it is open. The forms call the APIs themselves
 * (the website's own components, unchanged); this watches their requests
 * go by rather than asking each one to say so.
 */

const WATCHED = ["/api/adventurer-log/", "/api/outfits", "/api/clans"];
const NOT_A_CHANGE = ["/api/adventurer-log/css/check", "/api/adventurer-log/reports", "/api/adventurer-log/assets"];

/** True for a same-origin request that saves something: not a read, nor a check of a draft. */
export function isWrite(input: string, method: string, origin: string): boolean {
  if (method.toUpperCase() === "GET" || method.toUpperCase() === "HEAD") return false;
  let url: URL;
  try {
    url = new URL(input, origin);
  } catch {
    return false;
  }
  return url.origin === origin && !NOT_A_CHANGE.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`));
}

/** True for a same-origin write that changes what a log shows. */
export function changesALog(input: string, method: string, origin: string): boolean {
  if (method.toUpperCase() === "GET" || method.toUpperCase() === "HEAD") return false;
  let url: URL;
  try {
    url = new URL(input, origin);
  } catch {
    return false;
  }
  if (url.origin !== origin) return false;
  const path = url.pathname;
  const watched = WATCHED.some((p) => (p.endsWith("/") ? path.startsWith(p) : path === p || path.startsWith(`${p}/`)));
  return watched && !NOT_A_CHANGE.some((p) => path === p || path.startsWith(`${p}/`));
}

/**
 * Calls `onChange` after each such write answers well, and `onAnyWrite` after
 * any same-origin write that does; returns its removal.
 */
export function watchLogWrites(onChange: () => void, onAnyWrite?: () => void): () => void {
  const original = window.fetch;
  const watching: typeof fetch = async (input, init) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    const response = await original(input, init);
    if (response.ok && changesALog(href, method, window.location.origin)) onChange();
    if (response.ok && onAnyWrite && isWrite(href, method, window.location.origin)) onAnyWrite();
    return response;
  };
  window.fetch = watching;
  return () => {
    if (window.fetch === watching) window.fetch = original;
  };
}
