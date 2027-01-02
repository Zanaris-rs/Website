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

import type { ManagedReply } from "@/components/adventurer-log/BlockList";
import type { TimelineViewer } from "@/components/adventurer-log/Timeline";
import type { TabMember } from "@/components/clans/InClan";
import type { RecentLogin, Profile } from "@/lib/account/profile";
import type { Dropped } from "@/lib/adventurer-log/css";
import type { Persona } from "@/lib/adventurer-log/persona";
import type { SavedOutfits } from "@/lib/chathead/outfit-store";
import type { ClanInvite, ClanOf, SentInvite } from "@/lib/clans/queries";
import type { Rank } from "@/lib/clans/ranks";
import type { Citizen } from "@/lib/invite/queries";
import type { InviteView } from "@/lib/invite/view";
import type { MessageDetail, MessageSummary, Thread, TicketSummary } from "@/lib/messages/queries";
import type { RecordCurrentRow, RecordHistoryRow, RecordSkillRow } from "@/lib/records/queries";
import type { blockedFrom } from "@/lib/records/verdict";
import type { DirectoryPage } from "@/lib/adventurer-log/directory";
import { nameFrom } from "@/lib/adventurer-log/name";
import type { LogPageData } from "@/lib/adventurer-log/page-data";
import type { Look } from "@/lib/chathead/look";
import type { LoadedClan, PhotoSitter } from "@/lib/clans/page-data";
import type { ClanListing } from "@/lib/clans/queries";
import type { Hub } from "@/lib/community/hub";
import type { Now } from "@/lib/community/now";
import type { ItemHit, ItemReading } from "@/lib/items/sources";
import { slugFrom } from "@/lib/clans/names";
import { COMBAT_KEYS, XP_KEYS } from "@/lib/calc/keys";
import { MAP_KEYS } from "@/lib/map/areas";

import { pagePath, pageTool, toolName, type ToolId } from "./tools";

export type ViewKind =
  | "community"
  | "logs"
  | "log"
  | "clans"
  | "clan"
  | "records"
  | "hiscores"
  /** Your account: the centre, email, password, invites. One pane; `key` names the page. */
  | "account"
  /** Your log's own pages: records, settings, clan, character, outfits. One pane. */
  | "owner"
  /** Messages: the list, a message, a new ticket, a ticket. One pane. */
  | "messages"
  /** The world map, with ground items and routes on it. */
  | "map"
  /** Every item the map lays on the ground, searched in the pane. */
  | "grounditems"
  /** The shops: the list, one shop (`key` is its slug), the item finder (`items`), how prices work (`about`). */
  | "shops"
  /**
   * The market: the board (`q`, `side`), one item (`key` is its slug), the
   * form (`post`), your offers (`mine`), how it works (`about`).
   */
  | "market"
  /** Drop tables: every monster, who drops an item (`items`), one monster (`key` is its id). */
  | "drops"
  /** Quest guides: every quest, or one (`key` is its quest tab id). */
  | "quests"
  /** Clue scrolls: the tiers, one tier's load-out and clues (`key` is the tier), or one clue (`key` is `<tier>/<id>`). */
  | "clues"
  /** What it takes to reach a level. */
  | "xpcalc"
  /** Max hits, accuracy and time to kill. */
  | "combatcalc"
  /** The news: the list (all, or one category) and a post (`key` is its slug). */
  | "news"
  /**
   * One item, and every way to get it: shops, the market, drops, the ground,
   * and the quests that need it. `/items` searches; `key` is the market's
   * item slug (`lib/market/rules.ts` `itemSlug`: words, then its id).
   */
  | "item";

/**
 * `address` is normalised; `key` is the name or slug of a log or clan, the
 * page of a personal pane (`centre`, `email`, `settings`, `look`...), else null.
 */
export type View = { kind: ViewKind; address: string; key: string | null };

/**
 * A native view's data, as `GET /api/play/view?at=` returns it: what the
 * website's page for that address reads, through the same loaders. Every
 * field is plain JSON.
 */
export type ViewData =
  | {
      kind: "community";
      hub: Hub;
      /** What is going on now, for a player sitting beside the game (`lib/community/now.ts`). */
      now: Now;
      you: { username: string; look: Look | null } | null;
    }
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
  | AccountView
  | OwnerView
  | MessagesView
  | NewsView
  | ItemPlace
  /** A place of your own, asked for signed out: what it is, and the app's Log in. */
  | { kind: "signin"; what: string }
  /** Nothing to show: why, and where to look instead, so a pane is never a dead end. */
  | { kind: "missing"; text: string; next?: readonly PlaceLink[] };

/** A link a view offers to another place in the app. */
export type PlaceLink = { readonly href: string; readonly label: string };

/** A news post as a list shows it. */
export type NewsEntry = {
  readonly slug: string;
  readonly title: string;
  /** `YYYY-MM-DD`. */
  readonly date: string;
  readonly category: NewsCategoryLink;
};

export type NewsCategoryLink = { readonly slug: string; readonly name: string };

/** The news, from the same Markdown files the website's news pages render. */
export type NewsView =
  | {
      kind: "news";
      page: "list";
      /** The category the list is narrowed to, or null for all of them. */
      category: NewsCategoryLink | null;
      /** The categories that have a post, for the filter line. */
      categories: readonly NewsCategoryLink[];
      posts: readonly NewsEntry[];
      /** Which page of the list, from 1, and how many there are. */
      at: number;
      pages: number;
    }
  | {
      kind: "news";
      page: "post";
      post: NewsEntry & { readonly html: string };
      /** Its neighbours across all the news, newest first: `newer` is above it. */
      newer: NewsEntry | null;
      older: NewsEntry | null;
    };

/** An item and every way to get it, or the search for one: read on the server, where the tables are. */
export type ItemPlace =
  | { kind: "item"; page: "item"; item: ItemReading }
  | {
      kind: "item";
      page: "search";
      /** What was typed, as typed; "" for nothing yet. */
      q: string;
      hits: ItemHit[];
    };

/** Your account's pages, as the website's pages read them. */
export type AccountView =
  | {
      kind: "account";
      page: "centre";
      profile: Profile;
      logins: RecentLogin[];
      /** Absent when that one read failed: no count, rather than a 0 it can't stand behind. */
      unread?: number;
      citizen?: Citizen;
      look: Look | null;
    }
  | { kind: "account"; page: "email"; current: string }
  | { kind: "account"; page: "password" }
  | { kind: "account"; page: "invites"; citizen: Citizen; invites: InviteView[] };

/** The character pages' shared reading: the log's card, as its owner sees it. */
export type CharacterReading = {
  username: string;
  joinedAt: string;
  about: string;
  persona: Persona;
  headLook: Look | null;
  outfitLook: Look | null;
};

/** Your log's own pages. */
export type OwnerView =
  | {
      kind: "owner";
      page: "records";
      username: string;
      current: RecordCurrentRow;
      skills: RecordSkillRow[];
      history: RecordHistoryRow[];
      blocked: ReturnType<typeof blockedFrom>;
    }
  | {
      kind: "owner";
      page: "settings";
      username: string;
      hidden: { categories: number; parts: number };
      /** The owner's own stylesheet, as written: it goes only to its owner. */
      css: string;
      cssDisabled: boolean;
      dropped: Dropped[];
      blocked: { username: string; name: string }[];
      replies: ManagedReply[] | null;
    }
  | { kind: "owner"; page: "clan"; username: string; clan: { kind: "none"; invites: ClanInvite[]; defaultCrest: number; defaultCrestName: string } }
  | {
      kind: "owner";
      page: "clan";
      username: string;
      clan: {
        kind: "member";
        myRank: Rank;
        clan: LoadedClan["clan"];
        crestName: string;
        members: TabMember[];
        notices: LoadedClan["notices"];
        sent: SentInvite[];
      };
    }
  | { kind: "owner"; page: "look"; username: string; character: CharacterReading; outfits: SavedOutfits; clan: ClanOf | null }
  | { kind: "owner"; page: "words"; username: string; character: CharacterReading; clan: ClanOf | null }
  | { kind: "owner"; page: "sheet"; username: string; character: CharacterReading; clan: ClanOf | null | "unavailable" }
  | { kind: "owner"; page: "outfit"; username: string; slot: number; initial: SavedOutfits; importOnLoad: boolean };

/** Messages. */
export type MessagesView =
  | { kind: "messages"; page: "centre"; messages: MessageSummary[]; tickets: TicketSummary[] }
  | { kind: "messages"; page: "message"; message: MessageDetail }
  | { kind: "messages"; page: "new" }
  | { kind: "messages"; page: "ticket"; ticket: Thread };

export type ViewResponse = { title: string; view: ViewData };

type Pattern = {
  test: RegExp;
  kind: ViewKind;
  /** The query keys the view reads; every other key is dropped. */
  keep: readonly string[];
  /** The path and key the match stands for, or null when it names nothing. */
  canon(match: RegExpMatchArray): { path: string; key: string | null } | null;
};

/** The filters both shop lists are narrowed by. */
const SHOP_KEYS = ["q", "type", "world", "area", "sort", "dir", "page"];

/** The drop lists' search, sort and page. */
const DROP_KEYS = ["q", "sort", "dir", "page"];

const plain = (path: string) => () => ({ path, key: null });

/** `/news/page/1` is `/news`: one address for each page of a list. */
const newsList = (base: string, page: string | undefined) => (page && page !== "1" ? `${base}/page/${page}` : base);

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
  // The tools whose data ships with the app. `/worldmap/full` was the map
  // alone, framed by the old Map pane: it is the same place.
  { test: /^\/worldmap(?:\/full)?$/, kind: "map", keep: MAP_KEYS, canon: plain("/worldmap") },
  // The Atlas, folded into the Map; a link to one reaches the app redirected (`proxy.ts`).
  { test: /^\/atlas$/, kind: "map", keep: [], canon: plain("/worldmap") },
  {
    test: /^\/grounditems$/,
    kind: "grounditems",
    keep: ["q", "area", "world", "level", "wild", "sort", "dir", "page"],
    canon: plain("/grounditems"),
  },
  { test: /^\/calculators\/xp$/, kind: "xpcalc", keep: XP_KEYS, canon: plain("/calculators/xp") },
  { test: /^\/calculators\/combat$/, kind: "combatcalc", keep: COMBAT_KEYS, canon: plain("/calculators/combat") },
  { test: /^\/shops$/, kind: "shops", keep: SHOP_KEYS, canon: plain("/shops") },
  { test: /^\/shops\/items$/, kind: "shops", keep: SHOP_KEYS, canon: () => ({ path: "/shops/items", key: "items" }) },
  { test: /^\/shops\/about$/, kind: "shops", keep: [], canon: () => ({ path: "/shops/about", key: "about" }) },
  { test: /^\/shops\/([a-z0-9-]{1,64})$/, kind: "shops", keep: ["item"], canon: (m) => ({ path: `/shops/${m[1]}`, key: m[1] }) },
  { test: /^\/market$/, kind: "market", keep: ["q", "side"], canon: plain("/market") },
  { test: /^\/market\/(mine|about)$/, kind: "market", keep: [], canon: (m) => ({ path: `/market/${m[1]}`, key: m[1] }) },
  { test: /^\/market\/post$/, kind: "market", keep: ["item", "side"], canon: () => ({ path: "/market/post", key: "post" }) },
  // An item's slug is `lib/market/rules.ts`'s `itemSlug`: words, then its id.
  { test: /^\/market\/((?:[a-z0-9]+-){0,12}\d{1,5})$/, kind: "market", keep: [], canon: (m) => ({ path: `/market/${m[1]}`, key: m[1] }) },
  { test: /^\/drops$/, kind: "drops", keep: DROP_KEYS, canon: plain("/drops") },
  { test: /^\/drops\/items$/, kind: "drops", keep: DROP_KEYS, canon: () => ({ path: "/drops/items", key: "items" }) },
  // A monster's id is the combat calculator's: `goblin-5`, `man-2.2`.
  { test: /^\/drops\/([a-z0-9][a-z0-9-]{0,62}(?:\.\d{1,2})?)$/, kind: "drops", keep: [], canon: (m) => ({ path: `/drops/${m[1]}`, key: m[1] }) },
  { test: /^\/quests$/, kind: "quests", keep: ["q", "show"], canon: plain("/quests") },
  // A quest's id is the quest tab's component: `cook`, `troll_love`.
  { test: /^\/quests\/([a-z][a-z0-9_]{0,40})$/, kind: "quests", keep: [], canon: (m) => ({ path: `/quests/${m[1]}`, key: m[1] }) },
  // A quest told as a story: the key is `<id>/story`.
  { test: /^\/quests\/([a-z][a-z0-9_]{0,40})\/story$/, kind: "quests", keep: [], canon: (m) => ({ path: `/quests/${m[1]}/story`, key: `${m[1]}/story` }) },
  { test: /^\/items$/, kind: "item", keep: ["q"], canon: plain("/items") },
  { test: /^\/items\/((?:[a-z0-9]+-){0,12}\d{1,5})$/, kind: "item", keep: [], canon: (m) => ({ path: `/items/${m[1]}`, key: m[1] }) },
  { test: /^\/clues$/, kind: "clues", keep: ["q"], canon: plain("/clues") },
  { test: /^\/clues\/(easy|medium|hard)$/, kind: "clues", keep: ["kind"], canon: (m) => ({ path: `/clues/${m[1]}`, key: m[1] }) },
  // A clue's id is its object's name without `trail_clue_`: `easy-map001`.
  { test: /^\/clues\/(easy|medium|hard)\/((?:easy|medium|hard)-[a-z]{3,8}\d{3})$/, kind: "clues", keep: [], canon: (m) => ({ path: `/clues/${m[1]}/${m[2]}`, key: `${m[1]}/${m[2]}` }) },
  { test: /^\/hiscores\/records$/, kind: "records", keep: ["duration", "category"], canon: plain("/hiscores/records") },
  { test: /^\/hiscores$/, kind: "hiscores", keep: ["profile", "category", "name", "username", "rank"], canon: plain("/hiscores") },
  // The news. A post's slug is its file's (`lib/news/parse.ts`), and `page`
  // and `category` are the lists' own.
  { test: /^\/news(?:\/page\/([1-9]\d{0,3}))?$/, kind: "news", keep: [], canon: (m) => ({ path: newsList("/news", m[1]), key: null }) },
  {
    test: /^\/news\/category\/([a-z0-9-]{1,64})(?:\/page\/([1-9]\d{0,3}))?$/,
    kind: "news",
    keep: [],
    canon: (m) => ({ path: newsList(`/news/category/${m[1]}`, m[2]), key: null }),
  },
  {
    test: /^\/news\/([a-z0-9]+(?:-[a-z0-9]+)*)$/,
    kind: "news",
    keep: [],
    canon: (m) => (m[1] === "page" || m[1] === "category" ? null : { path: `/news/${m[1]}`, key: m[1] }),
  },
  // Your own places. Each group is one pane that moves between its pages.
  ...personal("account", [
    ["/account", "centre"],
    ["/account/email", "email"],
    ["/account/password", "password"],
    ["/account/invites", "invites"],
  ]),
  ...personal("owner", [
    ["/account/records", "records"],
    ["/account/adventurer-log", "settings"],
    ["/account/adventurer-log/clan", "clan"],
    ["/account/adventurer-log/character", "look"],
    ["/account/adventurer-log/character/words", "words"],
    ["/account/adventurer-log/character/sheet", "sheet"],
  ]),
  {
    test: /^\/account\/adventurer-log\/character\/outfit\/(\d{1,2})$/,
    kind: "owner",
    keep: ["import"],
    canon: (match) => ({ path: `/account/adventurer-log/character/outfit/${Number(match[1])}`, key: "outfit" }),
  },
  ...personal("messages", [
    ["/messages", "centre"],
    ["/messages/new", "new"],
  ]),
  { test: /^\/messages\/([1-9]\d{0,9})$/, kind: "messages", keep: [], canon: (m) => ({ path: `/messages/${m[1]}`, key: "message" }) },
  {
    test: /^\/messages\/tickets\/([1-9]\d{0,9})$/,
    kind: "messages",
    keep: [],
    canon: (m) => ({ path: `/messages/tickets/${m[1]}`, key: "ticket" }),
  },
];

/** A personal pane's fixed pages: exact paths, each with the page it names. */
function personal(kind: ViewKind, pages: readonly (readonly [string, string])[]): Pattern[] {
  return pages.map(([path, key]) => ({
    test: new RegExp(`^${path.replace(/[/-]/g, "\\$&")}$`),
    kind,
    keep: [],
    canon: () => ({ path, key }),
  }));
}

/** The bar's tools that are addresses, and those addresses. */
const BAR_ADDRESSES: Readonly<Record<string, string>> = {
  community: "/community",
  hiscores: "/hiscores",
  records: "/hiscores/records",
  logs: "/adventurers",
  clans: "/clans",
  news: "/news",
  map: "/worldmap",
  grounditems: "/grounditems",
  // Most who come want a thing, not a shop.
  shops: "/shops/items",
  market: "/market",
  drops: "/drops",
  quests: "/quests",
  items: "/items",
  clues: "/clues",
  xpcalc: "/calculators/xp",
  combatcalc: "/calculators/combat",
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
/** What a pane showing `address` is called: one name for each personal pane, whatever page it is on. */
export function nameOfView(address: string): string {
  switch (viewOf(address)?.kind) {
    case "account":
      return "Account";
    case "owner":
      return "Edit your log";
    case "messages":
      return "Messages";
    case "shops":
      return "Shops";
    case "market":
      return "Market";
    case "drops":
      return "Drop tables";
    case "quests":
      return "Quests";
    case "item":
      return "Items";
    case "clues":
      return "Clue scrolls";
    case "map":
      return "Map";
    case "xpcalc":
      return "XP calculator";
    case "combatcalc":
      return "Combat calculator";
    case "news":
      return "News";
    default:
      return toolName(toolForAddress(address));
  }
}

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
