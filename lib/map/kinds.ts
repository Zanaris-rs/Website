import found from "./places.json";
import { areaOf } from "./areas";

/**
 * The kinds of place the map can mark: the client's own symbols, and what
 * `scripts/map-places.ts` read off the ground for the ones it leaves out and
 * the ones it has no symbol for. Pure.
 */

export type Point = { readonly x: number; readonly z: number; readonly count: number };
export type Kind = {
  readonly name: string;
  readonly group: (typeof GROUPS)[number];
  /** The client's symbol for it, or an item that pictures it. */
  readonly symbol: number | null;
  readonly item: number | null;
  readonly at: readonly Point[];
  /** Those the client's own map has no symbol on. */
  readonly added: readonly Point[];
};

export const GROUPS = ["Skills", "Rocks", "Fishing", "Trees", "Thieving", "Shops", "Other places"] as const;

type Found = { name: string; group: string; item: number | null; at: number[][] };
type Symbols = { readonly names: readonly (string | undefined)[]; readonly places: readonly { symbol: number; x: number; z: number }[] };

const SKILLS = ["Mining Site", "Anvil", "Furnace", "Spinning Wheel", "Potters Wheel", "Tannery", "Cooking Range", "Windmill", "Water Source", "Fishing Spot", "Rare Trees", "Altar", "Agility Training", "Combat Training"];
const SHOP = /Shop|Store|Seller|Trader|Jewelery|Apothecary|Herbalist/;
/** The one symbol the client draws with no name in its key; content calls it `veg_store_icon`. */
const UNNAMED: Readonly<Record<number, string>> = { 50: "Vegetable Shop" };
/** What is at a place the client gives one symbol for all sorts. */
const SORTS: Readonly<Record<string, Kind["group"]>> = { "Mining Site": "Rocks", "Fishing Spot": "Fishing", "Rare Trees": "Trees" };

/** The client draws its symbols over the middle of a site, so a spot this near one has it. */
const NEAR = 12;
const apart = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));

const nameIn = (group: string, name: string) => (group === "Rocks" ? (name === "Gems" ? "Gem rocks" : `${name} rocks`) : group === "Trees" ? `${name} trees` : name);

export function kindsOf(sheets: readonly Symbols[]): Kind[] {
  const drawn = new Map<string, { symbol: number; at: Point[] }>();
  sheets.forEach((sheet, area) => {
    for (const { symbol, x, z } of sheet.places) {
      const name = sheet.names[symbol] ?? UNNAMED[symbol];
      if (!name || areaOf(x, z) !== area) continue;
      if (!drawn.has(name)) drawn.set(name, { symbol, at: [] });
      drawn.get(name)!.at.push({ x, z, count: 1 });
    }
  });
  const kinds: Kind[] = [];
  for (const { name, group, item, at } of found as Found[]) {
    const points = at.map(([x, z, , count]) => ({ x, z, count })).filter((p) => areaOf(p.x, p.z) >= 0);
    if (group !== "symbol") {
      kinds.push({ name: nameIn(group, name), group: group as Kind["group"], symbol: null, item, at: points, added: [] });
      continue;
    }
    const has = drawn.get(name);
    if (!has) continue;
    const added = points.filter((p) => !has.at.some((q) => apart(p, q) <= NEAR));
    kinds.push({ name, group: "Skills", symbol: has.symbol, item: null, at: [...has.at, ...added], added });
    drawn.delete(name);
  }
  for (const [name, { symbol, at }] of drawn) kinds.push({ name, group: SKILLS.includes(name) ? "Skills" : SHOP.test(name) ? "Shops" : "Other places", symbol, item: null, at, added: [] });
  const rank = (k: Kind) => (k.group === "Skills" && SKILLS.includes(k.name) ? SKILLS.indexOf(k.name) : 99);
  return kinds.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || rank(a) - rank(b) || (a.group === "Shops" || a.group === "Other places" ? a.name.localeCompare(b.name, "en-GB") : 0));
}

/** What sorts of rock, fish or tree are at one of the client's symbols for them. */
export function sortsAt(kinds: readonly Kind[], kind: Kind, at: { x: number; z: number }): string[] {
  const group = SORTS[kind.name];
  if (!group) return [];
  return kinds
    .filter((k) => k.group === group)
    .map((k) => [k, k.at.filter((p) => apart(p, at) <= NEAR + 4).reduce((sum, p) => sum + p.count, 0)] as const)
    .filter(([, count]) => count > 0)
    .map(([k, count]) => (group === "Fishing" ? k.name : `${k.name.replace(/ (rocks|trees)$/, "")} ×${count}`));
}
