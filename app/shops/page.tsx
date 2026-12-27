import type { Metadata } from "next";

import styles from "@/components/public/Public.module.css";
import shop from "@/components/shops/Shops.module.css";
import ShopsSections from "@/components/shops/ShopsSections";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import { formatNumber } from "@/lib/public/format";
import {
  ITEMS,
  SHOPS,
  keepers,
  parseShopFilter,
  searchShops,
  shopArea,
  shopHref,
  shopsHref,
  type ShopFilter,
} from "@/lib/shops/shops";

export const metadata: Metadata = {
  title: "Shops",
  description:
    "Every shop in Zanaris: who keeps it, where, what it stocks, how fast it restocks and what it charges and pays, read straight from the game's own scripts.",
};

const TYPES: { value: ShopFilter["type"]; text: string }[] = [
  { value: "all", text: "All" },
  { value: "general", text: "General stores" },
  { value: "specialist", text: "Specialist" },
];

const WORLDS: { value: ShopFilter["world"]; text: string }[] = [
  { value: "all", text: "Any world" },
  { value: "free", text: "Free" },
  { value: "members", text: "Members" },
];

/**
 * `/shops` — every shop the game can open, and a box to narrow them down.
 *
 * Reads `?q=`, `?type=` and `?world=`, so it renders per request; the table
 * itself is a committed JSON file, so a render is a filter over 121 rows and
 * nothing else. The search matches what a player would type: a shop, a
 * shopkeeper, a town, or an item they want to buy.
 */
export default async function ShopsPage({ searchParams }: PageProps<"/shops">) {
  const filter = parseShopFilter(await searchParams);
  const shops = searchShops(filter);
  const lines = SHOPS.reduce((sum, s) => sum + s.stock.length, 0);

  return (
    <>
      <ShopsSections current="shops" />

      <Panel>
        <form action="/shops" className={styles.search}>
          <div className={frame.stone}>
            <b>Find a shop</b>
            <br />
            <input
              type="text"
              name="q"
              size={24}
              maxLength={64}
              defaultValue={filter.query}
              autoComplete="off"
              aria-label="Shop, shopkeeper, town or item"
            />
            {filter.type !== "all" ? <input type="hidden" name="type" value={filter.type} /> : null}
            {filter.world !== "all" ? <input type="hidden" name="world" value={filter.world} /> : null}
            <br />
            <input className={styles.searchButton} type="submit" value="Search" />
          </div>
        </form>
        <div className={shop.filters}>
          {TYPES.map((t) =>
            t.value === filter.type ? (
              <span key={t.value} className={styles.tabCurrent}>
                {t.text}
              </span>
            ) : (
              <a key={t.value} href={shopsHref({ ...filter, type: t.value })} className={frame.link}>
                {t.text}
              </a>
            ),
          )}
          <span className={shop.filterLabel}>&middot;</span>
          {WORLDS.map((w) =>
            w.value === filter.world ? (
              <span key={w.value} className={styles.tabCurrent}>
                {w.text}
              </span>
            ) : (
              <a key={w.value} href={shopsHref({ ...filter, world: w.value })} className={frame.link}>
                {w.text}
              </a>
            ),
          )}
        </div>
        {filter.query || filter.type !== "all" || filter.world !== "all" ? null : (
          <p className={styles.blockNote}>
            {SHOPS.length} shops, {SHOPS.filter((s) => s.general).length} of them general stores, selling{" "}
            {formatNumber(ITEMS.length)} different items across {formatNumber(lines)} lines of stock. Search by shop, shopkeeper,
            town or the item you are after.
          </p>
        )}
      </Panel>

      <Panel align="left">
        <div className={styles.blockTitle}>
          {shops.length === SHOPS.length
            ? "Every shop in the game"
            : shops.length === 0
              ? `No shop matches${filter.query ? ` “${filter.query}”` : ""}`
              : `${shops.length} of ${SHOPS.length} shops${filter.query ? ` match “${filter.query}”` : ""}`}
        </div>
        {shops.length === 0 ? (
          <p>
            <a href="/shops/items" className={frame.link}>
              Find an item
            </a>{" "}
            lists every shop that stocks a thing, cheapest first.
          </p>
        ) : (
          <div className={`${styles.scroll} ${shop.words}`}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Shop</th>
                  <th>Kept by</th>
                  <th>Where</th>
                  <th>World</th>
                  <th className={styles.figure}>Items</th>
                </tr>
              </thead>
              <tbody>
                {shops.map((s) => (
                  <tr key={s.slug}>
                    <td>
                      <a href={shopHref(s)} className={frame.link}>
                        {s.title}
                      </a>
                      {s.general ? <span className={shop.dim}> general</span> : null}
                      {s.worldGate ? <span className={shop.dim}> ({s.worldGate} worlds)</span> : null}
                    </td>
                    <td>{keepers(s).join(", ")}</td>
                    <td>{shopArea(s)}</td>
                    <td className={shop.nowrap}>{s.members === null ? "?" : s.members ? "Members" : "Free"}</td>
                    <td className={styles.figure}>{s.stock.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
