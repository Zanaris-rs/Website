import { listableId } from "@/lib/market/items";
import { marketHref } from "@/lib/market/rules";

import v from "./Views.module.css";

/**
 * An item's name, as a link to its market page when it has one: the one
 * address in the app about an item, with who sells and buys it and the way
 * to the shops, the drop tables and the ground that have it. An item the game
 * won't let you trade has no such page, so its name stays words.
 *
 * Kept out of `parts.tsx`: the list of tradeable items comes with it, and
 * only the reference tools, each its own chunk, name items.
 */
export default function ItemName({ id, children }: { id: number | null; children: React.ReactNode }) {
  const listed = id === null ? null : listableId(id);
  if (listed === null) return <>{children}</>;
  return (
    <a className={v.a} href={marketHref({ item: listed })} title="On the market, in the shops, in the drop tables">
      {children}
    </a>
  );
}
