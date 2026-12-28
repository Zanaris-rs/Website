import table from "./shops.json";
import { buyPrice, sellPrice, type Terms } from "./price";

/**
 * The shops, as `scripts/update-shops.mts` read them out of the content repo,
 * and the few questions the pages ask of them.
 *
 * Nothing here is priced in advance: the JSON holds the game's inputs (costs,
 * default stock, multipliers) and every figure on a page comes from
 * `lib/shops/price.ts` at render, so there is one implementation of the
 * arithmetic and the file cannot disagree with it.
 *
 * Pure, like `lib/items`: no database, no React.
 */

export type Spawn = { readonly x: number; readonly z: number; readonly level: number; readonly f2p: boolean };

export type Opener = {
  readonly npc: string | null;
  readonly name: string | null;
  readonly loc: string | null;
  readonly how: "npc" | "script";
  readonly buy: number;
  readonly sell: number;
  readonly delta: number;
  readonly title: string;
  readonly src: string;
  readonly area: string | null;
  readonly spawns: readonly Spawn[];
};

export type StockLine = {
  readonly obj: string;
  readonly id: number | null;
  readonly name: string;
  readonly cost: number;
  readonly costDeclared: boolean;
  readonly members: boolean;
  readonly count: number;
  readonly rate: number;
};

export type Shop = Terms & {
  readonly slug: string;
  readonly inv: string;
  readonly title: string;
  readonly general: boolean;
  readonly members: boolean | null;
  readonly membersInferred: boolean;
  readonly worldGate: "members" | "free" | null;
  readonly size: number;
  readonly scope: string;
  readonly restock: boolean;
  readonly stackall: boolean;
  readonly src: string;
  readonly openers: readonly Opener[];
  readonly stock: readonly StockLine[];
};

export type SourceRef = { readonly repo: "Content" | "Engine-TS"; readonly path: string; readonly line: number };

type Table = {
  sources: { content: string; engine: string };
  stockrate: number;
  refs: Record<string, SourceRef>;
  shops: Shop[];
  orphans: { inv: string; src: string }[];
};

const DATA = table as unknown as Table;

export const SHOPS: readonly Shop[] = DATA.shops;
export const ORPHANS = DATA.orphans;
export const SOURCES = DATA.sources;
/** Ticks between decays of an item a general store does not stock (`World.INV_STOCKRATE`). */
export const OTHER_STOCKRATE = DATA.stockrate;

/** One game tick, in seconds. */
export const TICK_SECONDS = 0.6;

const REPO_URLS = {
  Content: "https://github.com/Zanaris-rs/Content",
  "Engine-TS": "https://github.com/Zanaris-rs/Engine-TS",
} as const;

/**
 * A line of the source, at the commit the table was generated from — so the
 * link still shows the line the page describes after either repo moves on.
 */
export function sourceLink(ref: SourceRef): string {
  const sha = ref.repo === "Content" ? SOURCES.content : SOURCES.engine;
  return `${REPO_URLS[ref.repo]}/blob/${sha}/${ref.path}#L${ref.line}`;
}

/** A named reference from the generator: `ref("shift")`. Throws on a typo, at build. */
export function ref(key: string): SourceRef {
  const found = DATA.refs[key];
  if (!found) throw new Error(`no source reference "${key}"`);
  return found;
}

/** A `path:line` from the content repo, as a link to that line. */
export function contentLink(src: string): string {
  const at = src.lastIndexOf(":");
  return sourceLink({ repo: "Content", path: src.slice(0, at), line: Number(src.slice(at + 1)) });
}

export const shopHref = (shop: Pick<Shop, "slug">) => `/shops/${shop.slug}`;

export function shopBySlug(slug: string): Shop | null {
  return SHOPS.find((shop) => shop.slug === slug) ?? null;
}

/** Folder names the generator records, as a reader would name the place. */
const AREAS: Record<string, string> = {
  alkharid: "Al Kharid",
  lostcity: "Zanaris",
  gnome: "Gnome Stronghold",
  taverly: "Taverley",
  "ardougne east": "East Ardougne",
  "ardougne west": "West Ardougne",
  "heroes guild": "Heroes' Guild",
  "combat training": "Combat Training Camp",
  miscellania: "Miscellania",
  "port sarim": "Port Sarim",
  "barbarian village": "Barbarian Village",
  "mage arena": "Mage Arena",
  "quest: mm": "Ape Atoll",
  "quest: tbwt": "Tai Bwo Wannai",
  "quest: viking": "Rellekka",
  "quest: death": "Burthorpe",
  "quest: horror": "Lighthouse",
  "quest: regicide": "Tyras Camp",
  "quest: mortton": "Mort'ton",
  "quest: mcannon": "Dwarven Mine",
  "skill_fishing: configs": "Fishing Guild",
  "minigame: gamesroom": "Burthorpe",
  "minigame: ranging": "Ranging Guild",
  "minigame: duelarena": "Duel Arena",
};

export function areaName(area: string | null | undefined): string {
  if (!area) return "Unknown";
  return AREAS[area] ?? area.replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Where a shop is, by its first opener with a place. */
export function shopArea(shop: Shop): string {
  return areaName(shop.openers.find((o) => o.area)?.area ?? null);
}

/** Who keeps it: every distinct NPC name, or the object a script opens it from. */
export function keepers(shop: Shop): string[] {
  const names = shop.openers.map((o) => o.name ?? (o.loc ? `${o.loc.replace(/_/g, " ")} (object)` : "Unknown"));
  return [...new Set(names)];
}

/** Whether any two openers name different multipliers. */
export function openersDisagree(shop: Shop): boolean {
  return new Set(shop.openers.map((o) => `${o.buy}/${o.sell}/${o.delta}`)).size > 1;
}

/** Thousandths as a percentage: 1300 -> "130%", 25 -> "2.5%". */
export function percent(thousandths: number): string {
  const value = thousandths / 10;
  return `${Number.isInteger(value) ? value : value.toFixed(1)}%`;
}

/** A shop's title for use inside a sentence: the game ends most with a full
 *  stop ("Aubury's Rune Shop."), which reads wrong mid-line. */
export function shopName(shop: Shop): string {
  return shop.title.replace(/\.$/, "");
}

/** A tick count as a time a reader can picture: "10 ticks (6s)". */
export function ticks(count: number): string {
  if (count <= 0) return "never";
  const seconds = count * TICK_SECONDS;
  const oneDp = (n: number) => String(Math.round(n * 10) / 10);
  const time = seconds >= 7200 ? `${oneDp(seconds / 3600)}h` : seconds >= 60 ? `${oneDp(seconds / 60)}m` : `${oneDp(seconds)}s`;
  return `${count.toLocaleString("en-GB")} ${count === 1 ? "tick" : "ticks"} (${time})`;
}

/* --- the reverse lookup --- */

export type Offer = {
  readonly shop: Shop;
  readonly line: StockLine;
  /** What you pay for the first one, at default stock. */
  readonly buy: number;
  /** What the shop pays you for one, at default stock. */
  readonly sell: number;
};

export type ItemEntry = {
  readonly obj: string;
  readonly id: number | null;
  readonly name: string;
  readonly cost: number;
  readonly members: boolean;
  /** Every shop that stocks it, cheapest first; ties go to the bigger stock. */
  readonly offers: readonly Offer[];
};

function buildItems(): ItemEntry[] {
  const byObj = new Map<string, Offer[]>();
  for (const shop of SHOPS) {
    for (const line of shop.stock) {
      const offer = {
        shop,
        line,
        buy: buyPrice(line.cost, shop, line.count, line.count),
        sell: sellPrice(line.cost, shop, line.count, line.count),
      };
      if (!byObj.has(line.obj)) byObj.set(line.obj, []);
      byObj.get(line.obj)!.push(offer);
    }
  }
  return [...byObj.values()]
    .map((offers) => {
      offers.sort((a, b) => a.buy - b.buy || b.line.count - a.line.count || a.shop.title.localeCompare(b.shop.title));
      const { obj, id, name, cost, members } = offers[0].line;
      return { obj, id, name, cost, members, offers };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.obj.localeCompare(b.obj));
}

export const ITEMS: readonly ItemEntry[] = buildItems();

/** Items whose name or internal name contains the query, case ignored. */
export function searchItems(query: string): ItemEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...ITEMS];
  return ITEMS.filter((item) => String(item.id) === q || item.name.toLowerCase().includes(q) || item.obj.includes(q.replace(/ /g, "_")));
}

/** Every place a shop is, A to Z. */
export const SHOP_AREAS: readonly string[] = [...new Set(SHOPS.map(shopArea))].sort((a, b) => a.localeCompare(b, "en-GB"));

export const ITEM_SORTS = ["item", "shop", "area", "count", "price"] as const;
export const SHOP_SORTS = ["shop", "area", "items"] as const;

/** What both lists are narrowed by, so moving between them keeps it. */
export type ShopFilter = {
  readonly query: string;
  readonly type: "all" | "general" | "specialist";
  readonly world: "all" | "free" | "members";
  readonly area: string;
  readonly sort: string;
  readonly dir: 1 | -1;
  readonly page: number;
};

function shopFits(shop: Shop, filter: ShopFilter): boolean {
  if (filter.type === "general" && !shop.general) return false;
  if (filter.type === "specialist" && shop.general) return false;
  return filter.area === "" || shopArea(shop) === filter.area;
}

const compare = (a: string | number, b: string | number) => (typeof a === "string" ? a.localeCompare(b as string, "en-GB") : a - (b as number));

/** Shops matching a query on title, keeper, area or any item they stock. */
export function searchShops(filter: ShopFilter): Shop[] {
  const q = filter.query.trim().toLowerCase();
  const key = (shop: Shop) => (filter.sort === "area" ? shopArea(shop) : filter.sort === "items" ? shop.stock.length : shopName(shop));
  return SHOPS.filter((shop) => {
    if (!shopFits(shop, filter)) return false;
    if (filter.world === "free" && shop.members !== false) return false;
    if (filter.world === "members" && shop.members !== true) return false;
    if (!q) return true;
    const hay = [shop.title, shop.inv, shopArea(shop), ...keepers(shop), ...shop.stock.map((line) => line.name)].join("\n").toLowerCase();
    return hay.includes(q);
  }).sort((a, b) => filter.dir * compare(key(a), key(b)) || compare(shopName(a), shopName(b)));
}

/** One row for each shop that sells a matching item: cheapest first, item by item, unless sorted otherwise. */
export function searchOffers(filter: ShopFilter): (Offer & { readonly item: ItemEntry })[] {
  type Row = Offer & { readonly item: ItemEntry };
  const rows: Row[] = searchItems(filter.query).flatMap((item) =>
    item.offers
      .filter(({ shop }) => {
        // A free world's shop sells its members' items to nobody there.
        const free = shop.members === false && !item.members;
        return shopFits(shop, filter) && (filter.world === "all" || (filter.world === "free") === free);
      })
      .map((offer) => ({ ...offer, item })),
  );
  const key = (row: Row) => (filter.sort === "shop" ? shopName(row.shop) : filter.sort === "area" ? shopArea(row.shop) : filter.sort === "count" ? row.line.count : filter.sort === "price" ? row.buy : row.item.name);
  // They come item by item, cheapest first, and a stable sort keeps that.
  return rows.sort((a, b) => filter.dir * compare(key(a), key(b)));
}

/** The query-string values the lists accept, anything else read as not set. */
export function parseShopFilter(params: Record<string, string | string[] | undefined>, sorts: readonly string[] = SHOP_SORTS): ShopFilter {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const [type, world, area, sort, page] = [one(params.type), one(params.world), one(params.area), one(params.sort), Number(one(params.page))];
  return {
    query: one(params.q).trim().slice(0, 64),
    type: type === "general" || type === "specialist" ? type : "all",
    world: world === "free" || world === "members" ? world : "all",
    area: SHOP_AREAS.includes(area) ? area : "",
    sort: sorts.includes(sort) ? sort : sorts[0],
    dir: one(params.dir) === "desc" ? -1 : 1,
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

/** The address of a list with a filter, dropping whatever is at its default. */
export function shopsHref(filter: ShopFilter, path: "/shops" | "/shops/items" = "/shops"): string {
  const params = new URLSearchParams();
  if (filter.query) params.set("q", filter.query);
  if (filter.type !== "all") params.set("type", filter.type);
  if (filter.world !== "all") params.set("world", filter.world);
  if (filter.area) params.set("area", filter.area);
  if (filter.sort !== (path === "/shops" ? SHOP_SORTS : ITEM_SORTS)[0]) params.set("sort", filter.sort);
  if (filter.dir === -1) params.set("dir", "desc");
  if (filter.page > 1) params.set("page", String(filter.page));
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}
