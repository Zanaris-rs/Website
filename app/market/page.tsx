import type { Metadata } from "next";

import MarketSections from "@/components/market/MarketSections";
import m from "@/components/market/Market.module.css";
import OfferTable from "@/components/market/OfferTable";
import styles from "@/components/public/Public.module.css";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import { isConfigured } from "@/lib/db";
import type { Offer } from "@/lib/market/queries";
import { readOffers, requestClock } from "@/lib/market/route";
import { boardQuery, marketHref, readBoard } from "@/lib/market/rules";

export const metadata: Metadata = {
  title: "Market",
  description: "Who is buying and selling what on Zanaris, at what price, and whether they are in the game now.",
};

export const dynamic = "force-dynamic";

/**
 * `/market` — the newest offers, or those for items whose name matches a
 * search, narrowed to selling or buying. One item's whole market is its own
 * page (`/market/<item>`).
 */
export default async function MarketPage({ searchParams }: PageProps<"/market">) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const key of ["q", "side", "item"] as const) {
    const value = raw[key];
    const first = Array.isArray(value) ? value[0] : value;
    if (first) params.set(key, first);
  }
  const board = readBoard(params);
  const wanted = boardQuery({ ...board, item: null });

  let offers: Offer[] | null = [];
  if (wanted !== null && isConfigured()) {
    try {
      offers = await readOffers(wanted);
    } catch (error) {
      console.error("[market] board read failed", error);
      offers = null;
    }
  } else if (wanted !== null) {
    offers = null;
  }

  const sideLink = (side: "all" | "sell" | "buy", text: string) =>
    board.side === side ? (
      <b>{text}</b>
    ) : (
      <a className={frame.link} href={marketHref({ q: board.q, side })}>
        {text}
      </a>
    );

  const what = board.side === "sell" ? "selling" : board.side === "buy" ? "buying" : "offers";
  const now = requestClock();

  return (
    <>
      <MarketSections current="offers" />

      <Panel>
        <form action="/market" className={styles.search}>
          <div className={frame.stone}>
            <b>Find an item</b>
            <br />
            <input type="text" name="q" size={24} maxLength={64} defaultValue={board.q} autoComplete="off" aria-label="Item name" />
            {board.side !== "all" ? <input type="hidden" name="side" value={board.side} /> : null}
            <br />
            <input className={styles.searchButton} type="submit" value="Search" />
          </div>
        </form>
        <div className={m.sides}>
          {sideLink("all", "All offers")} {sideLink("sell", "Selling")} {sideLink("buy", "Buying")}
        </div>
      </Panel>

      <Panel align="left">
        <div className={styles.blockTitle}>
          {board.q ? `${capital(what)} for items matching “${board.q}”` : `The newest ${what}`}
        </div>
        {offers === null ? (
          <p>The market is unavailable right now. Try again shortly.</p>
        ) : offers.length === 0 ? (
          <p>
            {wanted === null ? "No item you can trade matches that name." : "Nobody has posted one yet."}{" "}
            <a className={frame.link} href="/market/post">
              Post an offer
            </a>
            .
          </p>
        ) : (
          <OfferTable offers={offers} showItem showSide={board.side === "all"} now={now} />
        )}
        <p className={styles.blockNote}>
          Trades happen in the game. Add the player as a friend, send them a message, and meet up. Offers last seven days.
        </p>
      </Panel>
    </>
  );
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
