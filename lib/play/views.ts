/**
 * The addresses the app draws itself.
 *
 * A pane's content is a `ToolId`, and a `page:/…` id is an address on this
 * site. Some addresses have a native view: the app draws them in its own look
 * (or, for a log, in the log's) instead of framing the website's page. This
 * module says which, and puts every address in one form, so a log or a clan
 * reached by two links is one pane and not two. It is pure: the data behind
 * a view comes from `view-server.ts`.
 */

import type { TimelineViewer } from "@/components/adventurer-log/Timeline";
import type { DirectoryPage } from "@/lib/adventurer-log/directory";
import { nameFrom } from "@/lib/adventurer-log/name";
import type { LogPageData } from "@/lib/adventurer-log/page-data";
import type { Look } from "@/lib/chathead/look";
import type { LoadedClan, PhotoSitter } from "@/lib/clans/page-data";
import type { ClanListing } from "@/lib/clans/queries";
import type { Hub } from "@/lib/community/hub";
import { slugFrom } from "@/lib/clans/names";

import { pagePath, pageTool, type ToolId } from "./tools";

export type ViewKind = "community" | "logs" | "log" | "clans" | "clan" | "records" | "hiscores";

/** `address` is normalised; `key` is the name or slug of a log or clan, else null. */
export type View = { kind: ViewKind; address: string; key: string | null };

/**
 * A native view's data, as `GET /api/play/view?at=` returns it: what the
 * website's page for that address reads, through the same loaders. Every
 * field is plain JSON.
 */
export type ViewData =
  | { kind: "community"; hub: Hub; you: { username: string; look: Look | null } | null }
  | {
      kind: "logs";
      page: DirectoryPage;
      /** The name searched for, as typed; "" for none. */
      wanted: string;
      notice: string | null;
      /** The log a search matched, for the pane to open instead. */
      found: string | null;
    }
  | { kind: "clans"; clans: ClanListing[] }
  | {
      kind: "clan";
      loaded: LoadedClan;
      /** The roster's chatheads, by name; empty when they could not be read. */
      looks: Record<string, Look>;
      sitters: PhotoSitter[];
      leaderScene: string | null;
      viewer: string | null;
    }
  | { kind: "log"; data: Extract<LogPageData, { result: "ok" }>; css: string; viewer: TimelineViewer | null }
  | { kind: "missing"; text: string };

export type ViewResponse = { title: string; view: ViewData };

type Pattern = {
  test: RegExp;
  kind: ViewKind;
  /** The query keys the view reads; every other key is dropped. */
  keep: readonly string[];
  /** The path and key the match stands for, or null when it names nothing. */
  canon(match: RegExpMatchArray): { path: string; key: string | null } | null;
};

const plain = (path: string) => () => ({ path, key: null });

const logOf = (match: RegExpMatchArray) => {
  const name = nameFrom(match[1]);
  return name === null ? null : { path: `/adventurer/${name}`, key: name };
};

const PATTERNS: readonly Pattern[] = [
  { test: /^\/community$/, kind: "community", keep: [], canon: plain("/community") },
  { test: /^\/adventurers$/, kind: "logs", keep: ["at", "after", "name"], canon: plain("/adventurers") },
  { test: /^\/adventurer\/([^/]+)$/, kind: "log", keep: ["show"], canon: logOf },
  // The page redirects there; the app goes straight to the log.
  { test: /^\/hiscores\/player\/([^/]+)$/, kind: "log", keep: [], canon: logOf },
  { test: /^\/clans$/, kind: "clans", keep: [], canon: plain("/clans") },
  {
    test: /^\/clan\/([^/]+)$/,
    kind: "clan",
    keep: [],
    canon: (match) => {
      const slug = slugFrom(match[1]);
      return slug === null ? null : { path: `/clan/${slug}`, key: slug };
    },
  },
  { test: /^\/hiscores\/records$/, kind: "records", keep: ["duration", "category"], canon: plain("/hiscores/records") },
  { test: /^\/hiscores$/, kind: "hiscores", keep: ["profile", "category", "name", "username", "rank"], canon: plain("/hiscores") },
];

/** The bar's tools that are addresses, and those addresses. */
const BAR_ADDRESSES: Readonly<Record<string, string>> = {
  community: "/community",
  hiscores: "/hiscores",
  records: "/hiscores/records",
  logs: "/adventurers",
  clans: "/clans",
  news: "/news",
  map: "/worldmap",
};

/**
 * A query part `pageTool` accepts: `encodeURIComponent` leaves `!'()*~`
 * alone, and `URLSearchParams` writes a space as `+`, none of which it allows.
 */
function encode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function joinQuery(entries: readonly (readonly [string, string])[]): string {
  return entries.length === 0 ? "" : `?${entries.map(([k, v]) => `${encode(k)}=${encode(v)}`).join("&")}`;
}

function split(address: string): { path: string; query: URLSearchParams; rawQuery: string } | null {
  const noHash = address.split("#")[0];
  const at = noHash.indexOf("?");
  const rawPath = at === -1 ? noHash : noHash.slice(0, at);
  // Re-written strictly, in its own order: a GET form writes a space as "+",
  // which `pageTool` refuses, and it means the same address.
  const query = new URLSearchParams(at === -1 ? "" : noHash.slice(at));
  const rawQuery = joinQuery([...query]);
  if (pageTool(rawPath + rawQuery) === null) return null;
  const path = rawPath.replace(/\/+$/, "") || "/";
  return { path, query, rawQuery };
}

/** One form for an address, or null when it is not a path on this site. */
export function normaliseAddress(address: string): string | null {
  const parts = split(address);
  if (parts === null) return null;
  const view = viewOf(address);
  return view ? view.address : parts.path + parts.rawQuery;
}

/** The native view an address shows, or null to frame the website's page. */
export function viewOf(address: string): View | null {
  const parts = split(address);
  if (parts === null) return null;
  for (const pattern of PATTERNS) {
    const match = parts.path.match(pattern.test);
    if (!match) continue;
    const canon = pattern.canon(match);
    if (canon === null) return null;
    const kept = pattern.keep
      .map((k) => [k, parts.query.get(k)] as const)
      .filter((e): e is readonly [string, string] => e[1] !== null && e[1] !== "")
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return { kind: pattern.kind, address: canon.path + joinQuery(kept), key: canon.key };
  }
  return null;
}

/** The bar's tool for its own address, else the address as a page id. */
export function toolForAddress(address: string): ToolId {
  const normal = normaliseAddress(address) ?? address;
  for (const [tool, home] of Object.entries(BAR_ADDRESSES)) {
    if (home === normal) return tool as ToolId;
  }
  return `page:${normal}` as ToolId;
}

/** A tool's address: a bar tool's own, a page id's path, or null. */
export function addressOfTool(tool: ToolId): string | null {
  return BAR_ADDRESSES[tool] ?? pagePath(tool);
}

/** A log or a clan: one pane of each kind, which a second one replaces. */
export function isDetailKind(kind: ViewKind): boolean {
  return kind === "log" || kind === "clan";
}

/** Where a link clicked inside a native view goes. */
export type LinkTarget =
  | { kind: "pane"; address: string }
  | { kind: "page"; address: string }
  | { kind: "outside"; url: string }
  /**
   * Nowhere the app can go: an address on this site it cannot read, or a
   * link that is not a web or mail link. Never a new tab: on this site that
   * would start a second app, and a second game.
   */
  | { kind: "bad" }
  | { kind: "here"; hash: string };

/**
 * Where `href`, clicked in a view showing `base`, goes. It is resolved
 * against the pane's own address on `origin`, never against `/play`, so a
 * relative link means what it meant on the website's page:
 * - a spot on the same page stays here;
 * - an address with a native view opens in a pane;
 * - any other page on this site is framed;
 * - anything else (another site, a path no pane may hold) goes outside.
 */
export function linkTarget(href: string, base: string, origin: string): LinkTarget {
  let url: URL;
  try {
    url = new URL(href, origin + base);
  } catch {
    return { kind: "bad" };
  }
  if (!["http:", "https:", "mailto:"].includes(url.protocol)) return { kind: "bad" };
  if (url.origin !== origin) return { kind: "outside", url: url.href };
  const here = new URL(origin + base);
  if (url.hash && url.pathname === here.pathname && url.search === here.search) return { kind: "here", hash: url.hash.slice(1) };
  const path = url.pathname + url.search;
  const normal = normaliseAddress(path);
  if (normal === null) return { kind: "bad" };
  return viewOf(normal) ? { kind: "pane", address: normal } : { kind: "page", address: normal };
}

/**
 * What the address bar shows for a place: its own address, so copying it
 * shares that place. The front door when no place is named.
 */
export function historyUrl(address: string | null): string {
  if (address === null || !address.startsWith("/") || address.startsWith("//")) return "/";
  return address;
}

/** Where a native pane has been, and which of those it shows: its own back and forward. */
export type Trail = { readonly stack: readonly string[]; readonly at: number };

/**
 * The trail after a pane went from `from` to `to`. What was ahead of the step
 * it was on is dropped, as a browser does; a trail that no longer ends where
 * the pane was starts again from there.
 */
export function pushTrail(trail: Trail | undefined, from: string, to: string): Trail {
  const base = trail && trail.stack[trail.at] === from ? trail : { stack: [from], at: 0 };
  return { stack: [...base.stack.slice(0, base.at + 1), to], at: base.at + 1 };
}

/**
 * A pane's trail, only while the pane shows the step it stands on and has
 * somewhere to go. A pane's id outlives what it showed (the last pane of a tab
 * closes to the empty launcher under the same id), and its old trail must not
 * steer whatever opens there next.
 */
export function trailAt(trail: Trail | undefined, address: string | null): Trail | null {
  if (!trail || trail.stack.length < 2 || address === null || trail.stack[trail.at] !== address) return null;
  return trail;
}

/**
 * A log's stylesheet, kept to its own pane. `sanitizeCss` prefixes every rule
 * with `.al-root`, which every log shares: two logs open at once would style
 * each other. Wrapped in `@scope` on the pane's `data-log`, each reaches only
 * its own. A name that is not a stored name is never put in a selector.
 */
export function scopedCss(css: string, username: string): string {
  if (css === "" || !/^[a-z0-9_]{1,12}$/.test(username)) return "";
  return `@scope ([data-log="${username}"]) {\n${css}\n}`;
}
