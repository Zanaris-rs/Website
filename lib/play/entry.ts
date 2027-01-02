/**
 * Which requests get the app.
 *
 * Every address on the site is a place in the app: a browser that opens
 * `/adventurer/zezima` gets `/play`, which opens that log in a pane. Only a
 * browser opening a page gets that. A pane's frame asks for the same address
 * and must get the real page, or the app would open inside itself; so must a
 * fetch, a form post, and the bots that draw a link's preview or index the
 * site. `proxy.ts` asks this; it is pure so the rules can be tested.
 */

// Relative, not `@/`: next.config.ts loads this file too.
import { TILE_ORIGIN } from "../map/tile-host";

export type EntryRequest = {
  method: string;
  path: string;
  /** The query, with its `?`, or "". */
  search: string;
  /** `Sec-Fetch-Dest`, or null when the request sent none. */
  dest: string | null;
  userAgent: string | null;
};

/**
 * The app's content policy, sent with the app at every address. It draws
 * logs with their owners' stylesheets, so it holds the log pages' backstop
 * (pictures and fonts from this site only, no stylesheet from anywhere
 * else); `data:` pictures as well, for the stylesheet editor's lint marks
 * (the sanitiser lets an owner's stylesheet use /img/ and nothing else);
 * and `blob:` ones, for a theme's picture, which the player's own browser
 * keeps and only this page's own script can make a URL for; and the deep-zoom
 * map's tile host, which serves only those tiles, so it tells no one anything
 * an owner's stylesheet could want sent. Atlas opens in a pane's frame today,
 * whose page sends no policy, so this is for the day it is drawn in the app
 * itself, as the Map pane is. It is never framed: it holds signed-in panes.
 */
export const APP_CSP = `frame-ancestors 'none'; img-src 'self' data: blob: ${TILE_ORIGIN}; font-src 'self'; style-src 'self' 'unsafe-inline'`;

export type Entry = { kind: "app"; at: string } | { kind: "page" };

/** Paths, and everything under them, that keep their own page. */
const OWN_PAGES = ["/play", "/api", "/_next", "/_vercel", "/staff", "/dev"];

/** `/join/<code>`: an invite's door shows itself only to a top-level visit. */
const INVITE = /^\/join\/[^/]+/;

/** The addresses that mean "the app as it was left". */
const FRONT = new Set(["/", "/title"]);

/** Link previews and crawlers: they read the page, not the app. */
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|bingpreview|vkshare|skypeuripreview/i;

const under = (path: string, root: string) => path === root || path.startsWith(`${root}/`);

export function entryFor(req: EntryRequest): Entry {
  if (req.method !== "GET") return { kind: "page" };
  if (req.dest !== "document") return { kind: "page" };
  if (req.userAgent !== null && BOT.test(req.userAgent)) return { kind: "page" };
  const { path } = req;
  if (OWN_PAGES.some((root) => under(path, root))) return { kind: "page" };
  if (INVITE.test(path)) return { kind: "page" };
  // A file: an image, the map's data, robots.txt.
  if (/\.[A-Za-z0-9]+$/.test(path)) return { kind: "page" };
  if (FRONT.has(path)) return { kind: "app", at: "/" };
  return { kind: "app", at: path + req.search };
}
