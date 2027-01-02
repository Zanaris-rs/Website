import { addChances, MONSTERS, monsterHref, placeNear, rateText, type Drop } from "@/lib/drops/drops";
import { formatRespawn, ITEMS as GROUND_ITEMS, onFreeWorlds, SPAWNS, type Spawn } from "@/lib/ground-items/spawns";
import { pinHref, spawnHref } from "@/lib/map/areas";
import { ITEMS as SHOP_ITEMS, keepers, shopArea, shopHref, shopName } from "@/lib/shops/shops";

import type { BestWay } from "./best";
import { itemName } from "./names";
import { baseIdOf } from "./objects";

/**
 * Every way the game's own tables say an item is had: the shops that stock
 * it, the monsters that drop it, the spots it lies on. One item's answer is
 * what `/items/<slug>` shows, and its best way is what a quest guide says
 * beside each item it needs (`scripts/quests.ts` stamps it into quests.json).
 *
 * Pure, but heavy: it reads the shop, drop and spawn tables, about a megabyte
 * between them, so it is for the server and the generators. A view gets one
 * item's answer through `lib/items/sources.ts`, never this module.
 */

/** A shop that stocks it, priced as `/shops` prices it: the first one, at the shop's default stock. */
export type ShopWay = {
  readonly href: string;
  readonly shop: string;
  readonly area: string;
  readonly keeper: string | null;
  readonly price: number;
  readonly stock: number;
  /** A free world's shop that sells it to anyone there. */
  readonly free: boolean;
};

/** A monster that drops it, from its likeliest kind: the chance of any of it, whatever the count. */
export type DropWay = {
  readonly href: string;
  readonly monster: string;
  readonly level: number;
  readonly n: number;
  readonly d: number;
  readonly rate: string;
  readonly lo: number;
  readonly hi: number;
  /** Only through a shared table (herbs, gems, the rare table), not its own roll. */
  readonly shared: boolean;
  /** Where most of it stand, in words, and the map there; null when the map places none. */
  readonly near: string | null;
  readonly map: string | null;
  /** How many of that kind the map places. */
  readonly count: number;
};

/** The spots it lies on in one named area. */
export type GroundWay = {
  readonly area: string;
  readonly spots: number;
  /** The most one spot holds. */
  readonly count: number;
  /** The wilderness level of its deepest spot, 0 outside. */
  readonly wild: number;
  /** Whether a free world places any of them. */
  readonly free: boolean;
  /** The map at its first spot, pinned, with only this item shown. */
  readonly map: string;
};

export type ItemWays = {
  readonly id: number;
  readonly name: string;
  /** Cheapest first; a tie goes to a shop every world has, then the bigger stock. */
  readonly shops: readonly ShopWay[];
  /** Likeliest first; a tie goes to the one on the map, then the most of them, then the lower level. */
  readonly drops: readonly DropWay[];
  /** Outside the wilderness first, then those every world has, then the areas with most spots. */
  readonly ground: readonly GroundWay[];
  /** How long a picked-up spawn takes to come back with nobody online, or null when none lies about. */
  readonly respawn: string | null;
};

type Index = {
  readonly shops: ReadonlyMap<number, ShopWay[]>;
  readonly drops: ReadonlyMap<number, DropWay[]>;
  readonly spawns: ReadonlyMap<number, Spawn[]>;
};

let built: Index | null = null;

const push = <T>(map: Map<number, T[]>, key: number, value: T) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

function buildShops(): Map<number, ShopWay[]> {
  const map = new Map<number, ShopWay[]>();
  for (const item of SHOP_ITEMS) {
    if (item.id === null) continue;
    for (const offer of item.offers) {
      push(map, baseIdOf(item.id), {
        href: shopHref(offer.shop),
        shop: shopName(offer.shop),
        area: shopArea(offer.shop),
        keeper: keepers(offer.shop)[0] ?? null,
        price: offer.buy,
        stock: offer.line.count,
        free: offer.shop.members === false && !offer.line.members,
      });
    }
  }
  // Among equal prices, a shop every world has first, then the bigger stock, whose price moves least.
  for (const list of map.values()) list.sort((a, b) => a.price - b.price || Number(b.free) - Number(a.free) || b.stock - a.stock || a.shop.localeCompare(b.shop, "en-GB"));
  return map;
}

/**
 * Each monster once per item, from whichever of its kinds is likeliest to
 * drop it. An item's rows in one kind rule each other out and add up, unless
 * the table says its chance of any (`any`), as `/drops/items` reads it.
 */
function buildDrops(): Map<number, DropWay[]> {
  const map = new Map<number, DropWay[]>();
  for (const monster of MONSTERS) {
    const best = new Map<number, DropWay>();
    for (const kind of monster.kinds) {
      const rows = new Map<number, Drop[]>();
      for (const drop of kind.drops) {
        if (typeof drop.item !== "number") continue;
        const key = drop.item;
        rows.set(key, [...(rows.get(key) ?? []), drop]);
      }
      for (const [key, drops] of rows) {
        const [n, d] = kind.any[String(key)] ?? drops.reduce<[number, number]>((total, x) => addChances(total, [x.n, x.d]), [0, 1]);
        const id = baseIdOf(key);
        const was = best.get(id);
        if (was && was.n / was.d >= n / d) continue;
        const near = kind.at ? (placeNear(kind.at) ?? `at ${kind.at[0]}, ${kind.at[1]}`) : null;
        best.set(id, {
          href: monsterHref(monster),
          monster: monster.name,
          level: monster.level,
          n,
          d,
          rate: rateText(n, d),
          lo: Math.min(...drops.map((x) => x.lo)),
          hi: Math.max(...drops.map((x) => x.hi)),
          shared: drops.every((x) => x.via !== null && x.via !== "tertiary"),
          near,
          map: kind.at ? pinHref({ x: kind.at[0], z: kind.at[1], level: 0 }) : null,
          count: kind.n,
        });
      }
    }
    for (const [id, way] of best) push(map, id, way);
  }
  // Among equal chances, the one easiest to find: on the map, the most of them, the lowest level.
  for (const list of map.values()) {
    list.sort((a, b) => b.n / b.d - a.n / a.d || Number(a.map === null) - Number(b.map === null) || b.count - a.count || a.level - b.level || a.monster.localeCompare(b.monster, "en-GB"));
  }
  return map;
}

function buildSpawns(): Map<number, Spawn[]> {
  const map = new Map<number, Spawn[]>();
  for (const spawn of SPAWNS) push(map, baseIdOf(spawn.id), spawn);
  return map;
}

function index(): Index {
  built ??= { shops: buildShops(), drops: buildDrops(), spawns: buildSpawns() };
  return built;
}

/** The spots of one item, an area at a time: outside the wilderness first, then those every world has, then the most spots. */
function groundOf(spawns: readonly Spawn[], name: string): GroundWay[] {
  const byArea = new Map<string, Spawn[]>();
  for (const spawn of spawns) byArea.set(spawn.area, [...(byArea.get(spawn.area) ?? []), spawn]);
  return [...byArea.entries()]
    .map(([area, all]) => {
      // The map opens on a spot a player can stand at: the shallowest, on the ground floor if any is.
      const first = [...all].sort((a, b) => a.wild - b.wild || a.level - b.level || a.x - b.x || a.z - b.z)[0];
      return {
        area,
        spots: all.length,
        count: Math.max(...all.map((x) => x.count)),
        wild: Math.max(...all.map((x) => x.wild)),
        free: all.some(onFreeWorlds),
        map: spawnHref(first, name),
      };
    })
    .sort((a, b) => Number(a.wild > 0) - Number(b.wild > 0) || Number(b.free) - Number(a.free) || b.spots - a.spots || a.area.localeCompare(b.area, "en-GB"));
}

/** Every way to get an item (a note is its item), or empty lists when there is none. */
export function waysOf(id: number): ItemWays {
  const base = baseIdOf(id);
  const at = index();
  const name = itemName(base);
  const spawns = at.spawns.get(base) ?? [];
  const respawn = spawns.length ? (GROUND_ITEMS.get(spawns[0].id)?.respawn ?? null) : null;
  return {
    id: base,
    name,
    shops: at.shops.get(base) ?? [],
    drops: at.drops.get(base) ?? [],
    ground: groundOf(spawns, name),
    respawn: respawn === null ? null : formatRespawn(respawn),
  };
}

/** Whether the tables have any way at all to get it. */
export function hasWays(id: number): boolean {
  const at = index();
  const base = baseIdOf(id);
  return at.shops.has(base) || at.drops.has(base) || at.spawns.has(base);
}

/** How many shops, monsters and spots have it, for a line in a list. */
export function waysCount(id: number): { shops: number; droppers: number; spots: number } {
  const at = index();
  const base = baseIdOf(id);
  return { shops: at.shops.get(base)?.length ?? 0, droppers: at.drops.get(base)?.length ?? 0, spots: at.spawns.get(base)?.length ?? 0 };
}

/** Every item with a way to get it, as base ids. */
export function idsWithWays(): number[] {
  const at = index();
  return [...new Set([...at.shops.keys(), ...at.drops.keys(), ...at.spawns.keys()])];
}

/* --- the quickest way ------------------------------------------------------ */

/**
 * The quickest way, in this order: buying it (the cheapest shop); killing a
 * monster that always drops it; picking it up outside the wilderness (the
 * area with most spots); killing for it by chance (the likeliest drop); then
 * picking it up in the wilderness. A buy or a sure drop is done once you are
 * there; a spot may be picked clean, and a chance may take many kills. Only
 * monsters the map places count: the rest appear in a fight or a quest.
 *
 * For a free quest (`free`) the ways a free world offers are tried first, in
 * that order, and a members' way only when there is none. The drop tables do
 * not say which monsters stand on free land, so a drop counts as free.
 */
export function bestWay(ways: ItemWays, free: boolean): BestWay | null {
  const placed = ways.drops.filter((d) => d.map !== null);
  const pick = (freeOnly: boolean): BestWay | null => {
    const ok = (isFree: boolean) => !freeOnly || isFree;
    const members = free && !freeOnly ? ({ members: true } as const) : {};
    const shop = ways.shops.find((s) => ok(s.free));
    if (shop) return { how: "shop", gp: shop.price, shop: shop.shop, area: shop.area, href: shop.href, ...(free && !shop.free ? members : {}) };
    const sure = placed.find((d) => d.n >= d.d);
    if (sure) return { how: "drop", monster: sure.monster, rate: sure.rate, href: sure.href };
    const spot = ways.ground.find((g) => g.wild === 0 && ok(g.free));
    if (spot) return { how: "ground", area: spot.area, href: spot.map, ...(free && !spot.free ? members : {}) };
    const chance = placed[0];
    if (chance) return { how: "drop", monster: chance.monster, rate: chance.rate, href: chance.href };
    const wild = ways.ground.find((g) => ok(g.free));
    if (wild) return { how: "ground", area: `${wild.area}, in the Wilderness`, href: wild.map, ...(free && !wild.free ? members : {}) };
    return null;
  };
  return (free ? pick(true) : null) ?? pick(false);
}
