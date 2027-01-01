import type { Metadata } from "next";
import { redirect } from "next/navigation";

import ItemIcon from "@/components/game/ItemIcon";
import styles from "@/components/public/Public.module.css";
import Frame from "@/components/site/Frame";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import MarketRemove from "@/components/staff/MarketRemove";
import { requireSession } from "@/lib/account/session-server";
import { logHref } from "@/lib/adventurer-log/href";
import { displayName } from "@/lib/hiscores/format";
import { itemName } from "@/lib/items/names";
import type { Offer } from "@/lib/market/queries";
import { readOffers } from "@/lib/market/route";
import { formatGp, marketHref, readBoard, staffQuery } from "@/lib/market/rules";
import { staffLinks } from "@/lib/staff/links";
import { loadStaff } from "@/lib/staff/staff-server";

export const metadata: Metadata = { title: "Market", description: "The newest market offers, to remove any that break the rules." };

export const dynamic = "force-dynamic";

/**
 * `/staff/market?q=` — the two hundred newest live offers, or every live
 * offer for the items a name matches (however old), each with a Remove and a
 * reason its owner will see. Removing holds the owner's slot for that item
 * and side for seven days.
 */
export default async function StaffMarket({ searchParams }: PageProps<"/staff/market">) {
  const raw = (await searchParams).q;
  const params = new URLSearchParams();
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (first) params.set("q", first);
  const q = readBoard(params).q;
  const wanted = staffQuery(params);

  const session = await requireSession();
  const staff = await loadStaff(session);
  if (staff.status === "signed_out" || staff.status === "forbidden") redirect("/account/login");

  let offers: Offer[] | null = null;
  if (staff.status === "ok" && wanted === null) {
    offers = [];
  } else if (staff.status === "ok" && wanted !== null) {
    try {
      offers = await readOffers(wanted);
    } catch (error) {
      console.error("[staff] market read failed", error);
    }
  }

  return (
    <Frame>
      <TitleBox title="Market" links={staffLinks("/staff/market")} />
      <Panel align="left" width="100%">
        <form action="/staff/market" className={styles.search}>
          <div className={frame.stone}>
            <b>Find an item&rsquo;s offers</b>
            <br />
            <input type="text" name="q" size={24} maxLength={64} defaultValue={q} autoComplete="off" aria-label="Item name" />
            <br />
            <input className={styles.searchButton} type="submit" value="Search" />
          </div>
        </form>
        <p>
          {q ? (
            <>
              Every live offer for items matching &ldquo;{q}&rdquo;.{" "}
              <a className={frame.link} href="/staff/market">
                The newest instead
              </a>
            </>
          ) : (
            "The two hundred newest live offers. Search for an item to reach any offer for it, however old."
          )}
        </p>
        {offers === null ? (
          <p>The market is unavailable right now. Try again shortly.</p>
        ) : offers.length === 0 ? (
          <p>{q ? "No live offers for that." : "No live offers."}</p>
        ) : (
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th colSpan={2}>Item</th>
                  <th>Side</th>
                  <th className={styles.figure}>Qty</th>
                  <th className={styles.figure}>Each</th>
                  <th>Player</th>
                  <th>Note</th>
                  <th>Remove</th>
                </tr>
              </thead>
              <tbody>
                {offers.map((offer) => (
                  <tr key={offer.id} className={styles.itemRow}>
                    <td className={styles.icon}>
                      <ItemIcon id={offer.item} />
                    </td>
                    <td>
                      <a className={frame.link} href={marketHref({ item: offer.item })}>
                        {itemName(offer.item)}
                      </a>
                    </td>
                    <td>{offer.side === "sell" ? "Sell" : "Buy"}</td>
                    <td className={styles.figure}>{offer.quantity.toLocaleString("en-US")}</td>
                    <td className={styles.figure}>{formatGp(offer.price)}</td>
                    <td>
                      <a className={frame.link} href={logHref(offer.username)}>
                        {displayName(offer.username)}
                      </a>
                    </td>
                    <td>{offer.note}</td>
                    <td>
                      <MarketRemove id={offer.id} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </Frame>
  );
}
