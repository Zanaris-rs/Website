import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import ItemIcon from "@/components/game/ItemIcon";
import MarketSections from "@/components/market/MarketSections";
import m from "@/components/market/Market.module.css";
import OfferTable from "@/components/market/OfferTable";
import styles from "@/components/public/Public.module.css";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import { isConfigured } from "@/lib/db";
import { itemName } from "@/lib/items/names";
import type { Offer } from "@/lib/market/queries";
import { readOffers, requestClock } from "@/lib/market/route";
import { formatGp, itemFromSlug } from "@/lib/market/rules";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/market/[item]">): Promise<Metadata> {
  const found = itemFromSlug((await params).item);
  if (found === null) return { title: "Market" };
  const name = itemName(found.id);
  return { title: `${name} on the market`, description: `Who is buying and selling ${name} on Zanaris, and at what price.` };
}

/**
 * `/market/<item>` — one item's market: sellers cheapest first beside buyers
 * highest first, with the best price on each side. The address is
 * `lobster-379`; only the id counts, and any other words redirect to the
 * proper ones.
 */
export default async function MarketItemPage({ params }: PageProps<"/market/[item]">) {
  const slug = (await params).item;
  const found = itemFromSlug(slug);
  if (found === null) notFound();
  if (found.slug !== slug) redirect(`/market/${found.slug}`);

  const name = itemName(found.id);
  let offers: Offer[] | null = null;
  if (isConfigured()) {
    try {
      offers = await readOffers({ item: found.id, limit: 200 });
    } catch (error) {
      console.error("[market] item read failed", error);
    }
  }

  const selling = offers?.filter((offer) => offer.side === "sell") ?? [];
  const buying = offers?.filter((offer) => offer.side === "buy") ?? [];
  const now = requestClock();
  const postHref = (side: "sell" | "buy") => `/market/post?item=${found.id}&side=${side}`;

  return (
    <>
      <MarketSections title={name} />

      <Panel>
        <div className={m.headline}>
          <ItemIcon id={found.id} />
          {name}
        </div>
        {offers === null ? (
          <p>The market is unavailable right now. Try again shortly.</p>
        ) : (
          <div className={m.best}>
            {selling.length > 0 ? (
              <>
                Cheapest seller: <b className={m.sell}>{formatGp(selling[0].price)}</b>
              </>
            ) : (
              "Nobody is selling"
            )}
            {" · "}
            {buying.length > 0 ? (
              <>
                Highest buyer: <b className={m.buy}>{formatGp(buying[0].price)}</b>
              </>
            ) : (
              "nobody is buying"
            )}
          </div>
        )}
        <div className={m.links}>
          <a className={frame.link} href={postHref("sell")}>
            Sell one
          </a>
          {" - "}
          <a className={frame.link} href={postHref("buy")}>
            Buy one
          </a>
          {" - "}
          <a className={frame.link} href={`/shops/items?q=${encodeURIComponent(name)}`}>
            In the shops
          </a>
          {" - "}
          <a className={frame.link} href={`/grounditems?q=${encodeURIComponent(name)}`}>
            On the ground
          </a>
        </div>
      </Panel>

      {offers === null ? null : (
        <>
          <Panel align="left">
            <div className={styles.blockTitle}>Selling, cheapest first</div>
            {selling.length === 0 ? <p>Nobody is selling {name} right now.</p> : <OfferTable offers={selling} showItem={false} showSide={false} now={now} />}
          </Panel>
          <Panel align="left">
            <div className={styles.blockTitle}>Buying, best offer first</div>
            {buying.length === 0 ? <p>Nobody is buying {name} right now.</p> : <OfferTable offers={buying} showItem={false} showSide={false} now={now} />}
            <p className={styles.blockNote}>Trades happen in the game. Check the trade window before you accept.</p>
          </Panel>
        </>
      )}
    </>
  );
}
