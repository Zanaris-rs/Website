import type { Metadata } from "next";

import ItemIcon from "@/components/game/ItemIcon";
import styles from "@/components/public/Public.module.css";
import shop from "@/components/shops/Shops.module.css";
import ShopsSections from "@/components/shops/ShopsSections";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import { formatNumber } from "@/lib/public/format";
import { ITEMS, searchItems, shopHref } from "@/lib/shops/shops";

export const metadata: Metadata = {
  title: "Find an item in the shops",
  description: "Every item a Zanaris shop sells, and every shop that sells it, cheapest first.",
};

/**
 * `/shops/items` — the other way round: an item, and every shop that stocks
 * it, ranked by what you pay at that shop's default stock. Ties go to the
 * bigger stock, which is the one whose price moves least as you buy.
 *
 * With no query it is the whole list, five hundred rows, because the question
 * "who sells this" is usually asked about one thing and the browser's own
 * find is the fastest search there is. The box narrows it for a phone.
 */
export default async function ShopItemsPage({ searchParams }: PageProps<"/shops/items">) {
  const raw = (await searchParams).q;
  const query = ((Array.isArray(raw) ? raw[0] : raw) ?? "").slice(0, 64);
  const items = searchItems(query);

  return (
    <>
      <ShopsSections current="items" />

      <Panel>
        <form action="/shops/items" className={styles.search}>
          <div className={frame.stone}>
            <b>Find an item</b>
            <br />
            <input type="text" name="q" size={24} maxLength={64} defaultValue={query} autoComplete="off" aria-label="Item name" />
            <br />
            <input className={styles.searchButton} type="submit" value="Search" />
          </div>
        </form>
      </Panel>

      <Panel align="left">
        <div className={styles.blockTitle}>
          {query
            ? items.length === 0
              ? `No shop sells anything matching “${query}”`
              : `${items.length} ${items.length === 1 ? "item matches" : "items match"} “${query}”`
            : `All ${formatNumber(ITEMS.length)} items the shops sell`}
        </div>
        {items.length === 0 ? (
          <p>
            Only what a shop stocks is here. A general store will also buy almost anything, and sells it back until it wears
            away.
          </p>
        ) : (
          <div className={`${styles.scroll} ${shop.words}`}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th colSpan={2}>Item</th>
                  <th className={styles.figure}>Cost</th>
                  <th>Sold at, cheapest first</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.obj} className={shop.ranked}>
                    <td className={styles.icon}>{item.id === null ? null : <ItemIcon id={item.id} />}</td>
                    <td className={shop.nowrap}>
                      {item.name}
                      {item.members ? <span className={shop.dim}> (m)</span> : null}
                    </td>
                    <td className={styles.figure}>{formatNumber(item.cost)}</td>
                    <td>
                      <ul className={shop.offers}>
                        {item.offers.map((offer, index) => (
                          <li key={`${offer.shop.slug}-${index}`}>
                            <span>
                              <a href={`${shopHref(offer.shop)}?item=${encodeURIComponent(item.obj)}#curve`} className={frame.link}>
                                {offer.shop.title}
                              </a>
                              {offer.shop.worldGate ? <span className={shop.dim}> ({offer.shop.worldGate} worlds)</span> : null}
                            </span>
                            <span className={shop.offerPrice}>{formatNumber(offer.buy)} gp</span>
                            <span className={`${shop.offerStock} ${shop.dim}`}>{formatNumber(offer.line.count)} in stock</span>
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className={styles.blockNote}>Prices are what you pay for the first one at the shop&rsquo;s default stock.</p>
      </Panel>
    </>
  );
}
