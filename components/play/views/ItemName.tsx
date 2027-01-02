import { isNamed, itemHref } from "@/lib/items/href";
import { baseIdOf } from "@/lib/items/objects";

import v from "./Views.module.css";

/**
 * An item's name, as a link to its place in the app (`/items/<slug>`): the
 * one address about an item, with every shop, drop and spot that has it, the
 * market's offers and the quests that need it. A note is its item. An id the
 * game doesn't name stays words.
 *
 * Kept out of `parts.tsx`: the item names and the note table come with it,
 * and only the reference tools, each its own chunk, name items.
 */
export default function ItemName({ id, children }: { id: number | null; children: React.ReactNode }) {
  if (id === null || !isNamed(baseIdOf(id))) return <>{children}</>;
  return (
    <a className={v.a} href={itemHref(id)} title="Every way to get it">
      {children}
    </a>
  );
}
