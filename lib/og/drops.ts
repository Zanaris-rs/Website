import { type Drop, type Kind, addChances, dropIcon, dropName } from "@/lib/drops/drops";

/**
 * What a drop table's card shows: the drops worth bragging about. Each
 * object once, with its chance of dropping at all (its `any`, else its rows
 * added up, as the item finder works it out), rarest first.
 *
 * The monster's own drops come first — every monster on the rare drop table
 * would otherwise show the same dragon spear — and the shared tables' fill
 * what room is left. "Always" drops are left out, bones not being news,
 * unless they are all the monster drops.
 *
 * Pure.
 */

export type CardDrop = {
  readonly item: Drop["item"];
  readonly name: string;
  /** The object whose icon to show. */
  readonly icon: number;
  readonly n: number;
  readonly d: number;
};

export function cardDrops(kind: Kind, limit: number): CardDrop[] {
  const byItem = new Map<string, Drop[]>();
  for (const drop of kind.drops) {
    const key = String(drop.item);
    byItem.set(key, [...(byItem.get(key) ?? []), drop]);
  }

  const own: (CardDrop & { chance: number })[] = [];
  const shared: (CardDrop & { chance: number })[] = [];
  const always: (CardDrop & { chance: number })[] = [];
  for (const [key, drops] of byItem) {
    const icon = dropIcon(drops[0].item);
    if (icon === null) continue;
    const [n, d] = kind.any[key] ?? drops.reduce<[number, number]>((total, x) => addChances(total, [x.n, x.d]), [0, 1]);
    const entry = { item: drops[0].item, name: dropName(drops[0].item), icon, n, d, chance: n / d };
    if (n >= d) {
      always.push(entry);
      continue;
    }
    const isOwn = drops.some((x) => x.via === null || x.via === "tertiary");
    (isOwn ? own : shared).push(entry);
  }

  const rarest = (a: { chance: number; name: string }, b: { chance: number; name: string }) =>
    a.chance - b.chance || a.name.localeCompare(b.name, "en-GB");
  const news = [...own.sort(rarest), ...shared.sort(rarest)];
  return (news.length ? news : always.sort(rarest))
    .slice(0, limit)
    .map(({ item, name, icon, n, d }) => ({ item, name, icon, n, d }));
}
