import ItemIcon from "@/components/game/ItemIcon";
import styles from "@/components/public/Public.module.css";
import frame from "@/components/site/Frame.module.css";
import { logHref } from "@/lib/adventurer-log/href";
import { displayName } from "@/lib/hiscores/format";
import { itemName } from "@/lib/items/names";
import type { Offer } from "@/lib/market/queries";
import { formatGp, marketHref, presenceText } from "@/lib/market/rules";

import m from "./Market.module.css";

/**
 * A table of listings: the item (unless the page is one item's), how many,
 * the price each, who, whether they are in the game now, and their note
 * under the row. `now` is the render's clock, so "2 days ago" is one answer
 * for the whole table.
 */
export default function OfferTable({ offers, showItem, showSide, now }: { offers: Offer[]; showItem: boolean; showSide: boolean; now: number }) {
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            {showItem ? <th colSpan={2}>Item</th> : null}
            {showSide ? <th>To</th> : null}
            <th className={styles.figure}>Qty</th>
            <th className={styles.figure}>Each</th>
            <th>Player</th>
            <th>In the game</th>
          </tr>
        </thead>
        <tbody>
          {offers.map((offer) => (
            <tr key={offer.id} className={styles.itemRow}>
              {showItem ? (
                <>
                  <td className={styles.icon}>
                    <ItemIcon id={offer.item} />
                  </td>
                  <td>
                    <a className={frame.link} href={marketHref({ item: offer.item })}>
                      {itemName(offer.item)}
                    </a>
                    {offer.note ? <div className={m.note}>&ldquo;{offer.note}&rdquo;</div> : null}
                  </td>
                </>
              ) : null}
              {showSide ? <td className={offer.side === "sell" ? m.sell : m.buy}>{offer.side === "sell" ? "Sell" : "Buy"}</td> : null}
              <td className={styles.figure}>{offer.quantity.toLocaleString("en-US")}</td>
              <td className={styles.figure}>{formatGp(offer.price)}</td>
              <td>
                <a className={frame.link} href={logHref(offer.username)}>
                  {displayName(offer.username)}
                </a>
                {!showItem && offer.note ? <div className={m.note}>&ldquo;{offer.note}&rdquo;</div> : null}
              </td>
              <td className={offer.presence.kind === "online" ? m.online : m.offline}>{presenceText(offer.presence, now)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
