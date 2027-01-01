import type { Metadata } from "next";

import MarketSections from "@/components/market/MarketSections";
import styles from "@/components/public/Public.module.css";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";

export const metadata: Metadata = { title: "How the market works", description: "How offers on the Zanaris market work, and how to trade safely." };

/** `/market/about` — what the market is and is not. */
export default function MarketAboutPage() {
  return (
    <>
      <MarketSections current="about" />
      <Panel align="left">
        <div className={styles.prose}>
          <p>
            The market is a noticeboard. Players post what they want to buy or sell, how many, and for how much each. It does not hold
            items or coins, and nothing changes hands here.
          </p>
          <p className={styles.blockTitle}>Trading</p>
          <p>
            Every offer shows who posted it and whether they are in the game now, and on which world. Add them as a friend, send them a
            message, and meet up. The trade happens in the game, through the trade window, as it always has.
          </p>
          <p>
            <b>Check the trade window before you accept.</b> Staff never vouch for a trade, and a price on the market is only what one
            player asked for.
          </p>
          <p className={styles.blockTitle}>Your offers</p>
          <ul>
            <li>You can have one offer to buy and one to sell for each item. Posting again for the same item updates your offer.</li>
            <li>You can have up to 20 offers up at once.</li>
            <li>
              An offer lasts seven days. Bump it from{" "}
              <a className={frame.link} href="/market/mine">
                Your offers
              </a>{" "}
              to keep it up. An expired offer stays there for 30 days so you can renew it.
            </li>
            <li>A noted item and the item itself are the same market.</li>
            <li>Only items the game lets you trade can be listed. Prices are in coins.</li>
          </ul>
          <p className={styles.blockTitle}>Rules</p>
          <p>
            The game&rsquo;s{" "}
            <a className={frame.link} href="/rules">
              rules
            </a>{" "}
            apply to notes too. Staff can remove an offer; you will see why, and cannot post the same offer again for seven days. A muted
            player can still post, without a note.
          </p>
        </div>
      </Panel>
    </>
  );
}
