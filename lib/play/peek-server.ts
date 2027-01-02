import "server-only";

import { parsePersona, personaStatement } from "@/lib/adventurer-log/persona";
import { logStatement, parseLog } from "@/lib/adventurer-log/queries";
import { combatRange, overallOf } from "@/lib/adventurer-log/skills";
import { loadClanOf } from "@/lib/clans/page-data";
import { RANK_NAMES } from "@/lib/clans/ranks";
import { isConfigured, query } from "@/lib/db";
import { dropIcon, dropName, MONSTERS, monsterById, placeNear, rateText, type Drop } from "@/lib/drops/drops";
import { toPlayerResponse } from "@/lib/hiscores/api";
import { displayName } from "@/lib/hiscores/format";
import { DEFAULT_PROFILE } from "@/lib/hiscores/params";
import { playerQuery, type PlayerRow } from "@/lib/hiscores/queries";
import { itemIconSrc } from "@/lib/items/icons";
import { itemName } from "@/lib/items/names";
import { baseIdOf, itemCost } from "@/lib/items/objects";
import { readOffers } from "@/lib/market/route";
import { itemFromSlug } from "@/lib/market/rules";
import { SHOPS } from "@/lib/shops/shops";

import {
  combatText,
  type DropCandidate,
  type ItemPeek,
  marketSides,
  type MonsterPeek,
  notableDrops,
  type PeekCard,
  type PeekTarget,
  type PlayerPeek,
} from "./peek";

/**
 * A peek card's facts, read through the loaders the pages themselves use:
 * a player's from what their log shows anyone (the header's ban check, the
 * hiscores, the persona's title, the clan row), an item's from the market's
 * live offers and the tables the site ships, a monster's from its drop
 * table. Null for a player, item or monster there is no such thing as.
 */
export async function loadPeek(target: PeekTarget): Promise<PeekCard | null> {
  switch (target.kind) {
    case "player":
      return playerPeek(target.key);
    case "item":
      return itemPeek(target.key);
    case "monster":
      return monsterPeek(target.key);
  }
}

async function playerPeek(name: string): Promise<PlayerPeek | null> {
  if (!isConfigured()) throw new Error("no database");
  // Read as nobody: the card says what the log says to anyone.
  const wanted = logStatement(name, null);
  const header = parseLog(await query<Record<string, unknown>>(wanted.text, wanted.values));
  if (header.result !== "ok") return null;
  const username = header.username;

  const [skills, title, clan] = await Promise.all([
    (async () => {
      const hiscores = playerQuery({ profile: DEFAULT_PROFILE, username });
      return toPlayerResponse(username, await query<PlayerRow>(hiscores.text, hiscores.values), displayName).skills;
    })(),
    // The log forgives a failed persona read, so the card does too.
    (async () => {
      try {
        const persona = personaStatement(username);
        return parsePersona(await query<Record<string, unknown>>(persona.text, persona.values)).title;
      } catch (error) {
        console.error("[peek] persona read failed", error);
        return "";
      }
    })(),
    loadClanOf(username),
  ]);

  return {
    kind: "player",
    name: displayName(username),
    combat: combatText(combatRange(skills)),
    total: overallOf(skills)?.level ?? null,
    title: title.trim() || null,
    clan: clan ? { name: clan.name, rank: RANK_NAMES[clan.rank] } : null,
  };
}

/** Where each item is had, by base id: the shops that stock it, the monsters (by name) that drop it. Built once. */
let had: Map<number, { shops: Set<string>; droppers: Set<string> }> | null = null;

function whereHad(id: number): { shops: number; droppers: number } {
  if (had === null) {
    const map = new Map<number, { shops: Set<string>; droppers: Set<string> }>();
    const get = (key: number) => {
      let entry = map.get(key);
      if (!entry) map.set(key, (entry = { shops: new Set(), droppers: new Set() }));
      return entry;
    };
    for (const shop of SHOPS) for (const line of shop.stock) if (line.id !== null) get(baseIdOf(line.id)).shops.add(shop.slug);
    for (const m of MONSTERS) for (const kind of m.kinds) for (const drop of kind.drops) if (typeof drop.item === "number") get(baseIdOf(drop.item)).droppers.add(m.name);
    had = map;
  }
  const entry = had.get(id);
  return { shops: entry?.shops.size ?? 0, droppers: entry?.droppers.size ?? 0 };
}

async function itemPeek(slug: string): Promise<ItemPeek | null> {
  const item = itemFromSlug(slug);
  if (item === null) return null;
  let market: ItemPeek["market"] = null;
  if (isConfigured()) {
    try {
      market = marketSides(await readOffers({ item: item.id }));
    } catch (error) {
      console.error("[peek] market read failed", error);
    }
  }
  return { kind: "item", name: itemName(item.id), icon: itemIconSrc(item.id), market, ...whereHad(item.id) };
}

function monsterPeek(id: string): MonsterPeek | null {
  const monster = monsterById(id);
  if (monster === null) return null;
  // The first kind is the one its page leads with, as the item finder reads it.
  const kind = monster.kinds[0];
  const byItem = new Map<string, Drop[]>();
  for (const drop of kind.drops) {
    // A shared table's rows count apart: their chances are the table's.
    const key = `${drop.via ?? "own"}:${drop.item}`;
    byItem.set(key, [...(byItem.get(key) ?? []), drop]);
  }
  const candidates: DropCandidate[] = [...byItem.values()].map((drops) => {
    const item = drops[0].item;
    const own = drops[0].via === null || drops[0].via === "tertiary";
    // Without an `any`, an item's rows rule each other out and add up.
    const [n, d] = (own ? kind.any[String(item)] : undefined) ?? drops.reduce<[number, number]>(([an, ad], x) => [an * x.d + x.n * ad, ad * x.d], [0, 1]);
    const icon = dropIcon(item);
    const unit = typeof item === "number" ? (itemCost(item) ?? 0) : 0;
    return {
      own,
      n,
      d,
      worth: unit * Math.max(...drops.map((x) => x.hi)),
      drop: { name: dropName(item), icon: icon === null ? null : itemIconSrc(icon), rate: rateText(...reduced(n, d)) },
    };
  });
  const at = monster.kinds.filter((k) => k.at).sort((a, b) => b.n - a.n)[0]?.at ?? null;
  return { kind: "monster", name: monster.name, level: monster.level, hp: monster.hp, near: at ? placeNear(at) : null, drops: notableDrops(candidates) };
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

function reduced(n: number, d: number): [number, number] {
  const g = gcd(n, d) || 1;
  return [n / g, d / g];
}
