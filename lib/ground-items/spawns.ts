import data from "./spawns.json";

/**
 * The ground item spawns behind `/grounditems`: every obj the map files lay
 * on the ground when the server starts, and the filters the page offers on
 * them.
 *
 * `spawns.json` is written by `scripts/update-ground-items.mts`, from the
 * content's map files and obj configs and the engine's respawn rule. That
 * script's header says where every number comes from. This module is pure, so
 * the page and its tests read the same thing.
 */

export type Item = {
  name: string;
  members: boolean;
  stackable: boolean;
  tradeable: boolean;
  /** A bank note: the name, cost and members flag are its item's. */
  note: boolean;
  cost: number;
  /** Null when alchemy refuses the item outright (coins, a cat). */
  high: number | null;
  low: number | null;
  weight: number;
  /** Ticks with nobody online; `World.scaleByPlayerCount` shortens it. */
  respawn: number;
  /** The obj's config sets `respawnrate` rather than taking the default. */
  respawnSet: boolean;
  slot: string;
};

export type Spawn = {
  id: number;
  count: number;
  x: number;
  z: number;
  level: number;
  area: string;
  /** Tiles to the world-map label the area is named after; null when the square is named from content. */
  dist: number | null;
  /** Wilderness level, 0 outside it. */
  wild: number;
  /** In a free2play.csv zone. A free world also needs the item to be free. */
  freeZone: boolean;
};

export type Rules = {
  tickMs: number;
  defaultRespawn: number;
  busyPlayers: number;
  high: number[];
  low: number[];
  noAlchemy: { objs: string[]; categories: string[]; param: string };
};

export const ITEMS: ReadonlyMap<number, Item> = new Map(
  Object.entries(data.items).map(([id, item]) => [Number(id), item as Item]),
);
export const SPAWNS: readonly Spawn[] = data.spawns as Spawn[];
export const RULES: Rules = data.rules;
export const NAMED: Readonly<Record<string, string>> = data.named;
export const SOURCE: { content: string; engine: string } = data.source;

export function itemOf(spawn: Spawn): Item {
  const item = ITEMS.get(spawn.id);
  if (!item) throw new Error(`spawns.json has a spawn of obj ${spawn.id} but no item for it`);
  return item;
}

/** Whether a free world places this spawn: `GameMap.spawnObj`'s two checks. */
export function onFreeWorlds(spawn: Spawn): boolean {
  return spawn.freeZone && !itemOf(spawn).members;
}

/** Every area a spawn is in, A to Z. */
export const AREAS: readonly string[] = [...new Set(SPAWNS.map((spawn) => spawn.area))].sort((a, b) =>
  a.localeCompare(b, "en-GB"),
);

/* --- the query: what the form sends ---------------------------------- */

export type World = "" | "free" | "members";
export type Wild = "" | "in" | "out";

export type SpawnSort = "item" | "count" | "area" | "x" | "z" | "level" | "wild" | "respawn" | "high" | "low";

export type Query = {
  q: string;
  area: string;
  world: World;
  level: number | null;
  wild: Wild;
  sort: string;
  /** 1 ascending, -1 descending. */
  dir: 1 | -1;
  page: number;
};

export const PAGE_ROWS = 100;

const SPAWN_SORTS: readonly SpawnSort[] = ["item", "count", "area", "x", "z", "level", "wild", "respawn", "high", "low"];

/** Sorts that start biggest first: a reader asking for "value" wants the most. */
const DESCENDING_FIRST: ReadonlySet<string> = new Set(["count", "wild", "respawn", "high", "low"]);

export function defaultDir(sort: string): 1 | -1 {
  return DESCENDING_FIRST.has(sort) ? -1 : 1;
}

type Params = Record<string, string | string[] | undefined>;

function one(params: Params, key: string): string {
  const value = params[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

/** Anything the form did not offer is read as "not set", never as an error. */
export function parseQuery(params: Params): Query {
  const sortParam = one(params, "sort");
  const sort = (SPAWN_SORTS as readonly string[]).includes(sortParam) ? sortParam : "item";
  const dirParam = one(params, "dir");
  const levelParam = one(params, "level");
  const level = /^[0-3]$/.test(levelParam) ? Number(levelParam) : null;
  const world = one(params, "world");
  const wild = one(params, "wild");
  const area = one(params, "area");
  const page = Number(one(params, "page"));
  return {
    q: one(params, "q").slice(0, 64),
    area: AREAS.includes(area) ? area : "",
    world: world === "free" || world === "members" ? world : "",
    level,
    wild: wild === "in" || wild === "out" ? wild : "",
    sort,
    dir: dirParam === "asc" ? 1 : dirParam === "desc" ? -1 : defaultDir(sort),
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

/** The URL for this query with some of it changed. Defaults are left out. */
export function queryHref(query: Query, patch: Partial<Query> = {}): string {
  const next = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.area) params.set("area", next.area);
  if (next.world) params.set("world", next.world);
  if (next.level !== null) params.set("level", String(next.level));
  if (next.wild) params.set("wild", next.wild);
  if (next.sort !== "item") params.set("sort", next.sort);
  if (next.dir !== defaultDir(next.sort)) params.set("dir", next.dir === 1 ? "asc" : "desc");
  if (next.page > 1) params.set("page", String(next.page));
  const search = params.toString();
  return search ? `/grounditems?${search}` : "/grounditems";
}

/** Whether what is typed finds this item: part of its name, or its exact obj id. */
export function isCalled(spawn: Spawn, text: string): boolean {
  return text === "" || text === String(spawn.id) || itemOf(spawn).name.toLowerCase().includes(text.toLowerCase());
}

/** The spawns the filters keep. */
export function filterSpawns(query: Query, spawns: readonly Spawn[] = SPAWNS): Spawn[] {
  return spawns.filter((spawn) => {
    if (!isCalled(spawn, query.q)) return false;
    if (query.area && spawn.area !== query.area) return false;
    if (query.world === "free" && !onFreeWorlds(spawn)) return false;
    if (query.world === "members" && onFreeWorlds(spawn)) return false;
    if (query.level !== null && spawn.level !== query.level) return false;
    if (query.wild === "in" && spawn.wild === 0) return false;
    if (query.wild === "out" && spawn.wild > 0) return false;
    return true;
  });
}

const byName = (a: Item, b: Item) => a.name.localeCompare(b.name, "en-GB");
/** Null (not alchable) sorts last, whichever way the column runs. */
const price = (value: number | null, dir: 1 | -1) => (value === null ? dir * Infinity : value);

export function sortSpawns(spawns: Spawn[], sort: string, dir: 1 | -1): Spawn[] {
  const key = (spawn: Spawn): number | string => {
    const item = itemOf(spawn);
    switch (sort as SpawnSort) {
      case "count": return spawn.count;
      case "area": return spawn.area;
      case "x": return spawn.x;
      case "z": return spawn.z;
      case "level": return spawn.level;
      case "wild": return spawn.wild;
      case "respawn": return item.respawn;
      case "high": return price(item.high, dir);
      case "low": return price(item.low, dir);
      default: return item.name;
    }
  };
  return spawns.sort((a, b) => {
    const [ka, kb] = [key(a), key(b)];
    const order = typeof ka === "string" ? ka.localeCompare(kb as string, "en-GB") : ka - (kb as number);
    return dir * order || byName(itemOf(a), itemOf(b)) || a.x - b.x || a.z - b.z || a.level - b.level;
  });
}

/* --- words ------------------------------------------------------------ */

/** `100` ticks -> `1 min`; `25` -> `15 s`; `95` -> `57 s`. */
export function formatRespawn(ticks: number, tickMs: number = RULES.tickMs): string {
  const seconds = Math.round((ticks * tickMs) / 100) / 10;
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds - minutes * 60);
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
}

/** The respawn delay at `busyPlayers` or more online: `scaleByPlayerCount`'s floor. */
export function busyRespawn(ticks: number): number {
  const players = RULES.busyPlayers;
  return Math.trunc(((4000 - players) * ticks) / 4000);
}
