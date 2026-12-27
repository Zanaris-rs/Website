import type { Metadata } from "next";

import styles from "@/components/public/Public.module.css";
import shop from "@/components/shops/Shops.module.css";
import ShopsSections from "@/components/shops/ShopsSections";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import { ORPHANS, OTHER_STOCKRATE, SHOPS, contentLink, ref, shopName, sourceLink, ticks, type SourceRef } from "@/lib/shops/shops";

export const metadata: Metadata = {
  title: "How shop prices work",
  description:
    "The exact arithmetic behind every Zanaris shop price, how stock refills and wears away, and where in the game's code each rule lives.",
};

/** A link to the line a rule lives on, labelled `file:line`. */
function Src({ at }: { at: SourceRef }) {
  return (
    <a href={sourceLink(at)} className={frame.link}>
      {at.path.split("/").pop()}:{at.line}
    </a>
  );
}

/**
 * `/shops/about` — the rules every number on the other two pages comes from,
 * each with a link to the line of code that applies it.
 *
 * The links are to the commits the shop table was generated from, and the line
 * numbers are the generator's: `scripts/update-shops.mts` finds each line it
 * relies on and refuses to run if one has changed, so the page cannot point at
 * a line that says something else.
 */
export default function ShopsAboutPage() {
  const disagree = SHOPS.filter((s) => new Set(s.openers.map((o) => `${o.buy}/${o.sell}/${o.delta}`)).size > 1);
  const inferred = SHOPS.filter((s) => s.membersInferred);

  return (
    <>
      <ShopsSections current="about" />

      <Panel align="left">
        <div className={`${styles.prose}`}>
          <div className={styles.blockTitle}>The price at any stock</div>
          <p>
            Every shop in the game runs the same script, and every price comes out of one procedure in it. It takes the
            item&rsquo;s cost, one of the shop&rsquo;s two multipliers, the shop&rsquo;s delta, and how far the shop&rsquo;s
            stock is from that item&rsquo;s default:
          </p>
          <div className={shop.formula}>
            {`difference = stock - default stock
shift      = difference x delta, kept between -5000 and +1000
multiplier = shop multiplier - shift, never below 100
price      = multiplier x cost / 1000, rounded down`}
          </div>
          <p>
            Multipliers and delta are in thousandths of the item&rsquo;s cost, so 1300 is 130% and a delta of 30 moves the
            price 3% of cost per unit (<Src at={ref("shift")} />, <Src at={ref("floor")} />, <Src at={ref("scale")} />). An
            item a general store does not normally stock has no default, so its difference is simply how many the shop
            holds (<Src at={ref("priceMod")} />).
          </p>
          <ul>
            <li>
              <b>What you pay</b> uses the shop&rsquo;s sell multiplier and is never less than 1 coin (
              <Src at={ref("buying")} />, <Src at={ref("buyFloor")} />).
            </li>
            <li>
              <b>What the shop pays you</b> uses its buy multiplier and can be nothing at all (<Src at={ref("selling")} />).
            </li>
            <li>
              <b>The clamps.</b> A full shop can take at most 100% of cost off the multiplier; an empty one can add at most
              500%. Whatever is left is never under 10% of cost, which is why a shop whose buy multiplier is 0 still pays a
              tenth.
            </li>
            <li>
              <b>Buying or selling several</b> prices each one on its own, at the stock before it moves: buying ten costs
              more than ten times the first, selling ten fetches less (<Src at={ref("buyLoop")} />,{" "}
              <Src at={ref("sellLoop")} />). Nothing is sold at a stock of 0: the shop has run out.
            </li>
            <li>
              The engine&rsquo;s <code>scale</code> is <code>(a &times; c) / b</code>, cut to a whole number (
              <Src at={ref("scaleOp")} />). A price too big to hold becomes 2,000,000,000 (<Src at={ref("overflow")} />);
              nothing a shop sells comes near it.
            </li>
          </ul>

          <div className={styles.blockTitle}>Where the numbers come from</div>
          <p>
            Most shopkeepers carry their shop and its numbers on themselves: which stock, the two multipliers, the delta and
            the title (<Src at={ref("openNpc")} />). Any of them in the shopkeeper category open it from the Trade option (
            <Src at={ref("trade")} />). A few scripts open a shop with numbers of their own instead (
            <Src at={ref("openScript")} />): Zaff, Rommik and Dommik show members a bigger stock, the Regicide quartermaster
            opens a different stock once the quest is done, Razmire runs two stores in Mort&rsquo;ton, and the Duel Arena&rsquo;s tomato crate is
            a shop too.
          </p>
          <p>
            Items take their cost from their own config. An item that declares none costs 1, which is the engine&rsquo;s
            default, so that is what a shop charges from.
          </p>

          <div className={styles.blockTitle}>Restocking and wearing away</div>
          <p>Every shop is checked once a tick (0.6 seconds), item by item:</p>
          <ul>
            <li>
              <b>Below its default</b>, an item gains one every time the tick count is a multiple of its rate (
              <Src at={ref("restockUp")} />). The rate is on each shop&rsquo;s page.
            </li>
            <li>
              <b>Above its default</b>, it loses one on the same schedule (<Src at={ref("restockDown")} />): sell a shop forty
              swords and it sells them back to the world at its restock rate.
            </li>
            <li>
              <b>Not on the list</b>, in a general store, loses one every {ticks(OTHER_STOCKRATE)} whatever it is (
              <Src at={ref("stockrate")} />, <Src at={ref("restockOther")} />).
            </li>
            <li>
              A stocked item that sells out keeps its slot and keeps restocking (<Src at={ref("keepSlot")} />). A line with no
              rate would never move (<Src at={ref("rateDefault")} />); none in the game is written that way.
            </li>
          </ul>
          <p>
            The schedule is the world&rsquo;s tick counter, not a timer per shop, so the first one back after you buy arrives
            anywhere from one tick to one full rate later.
          </p>

          <div className={styles.blockTitle}>Who will buy what</div>
          <p>
            A general store buys anything tradeable; a specialist only what it stocks. Nobody buys coins, members items
            cannot be sold on a free world, and the Al Kharid general store will not take silk (<Src at={ref("canSell")} />).
          </p>

          <div className={styles.blockTitle}>What this page cannot tell you</div>
          <ul>
            <li>
              Where a shopkeeper stands is their fixed spawn on the map; free or members is whether that spot is in a free
              area. Areas are named from where each shopkeeper is configured.
            </li>
            {inferred.length ? (
              <li>
                {inferred.map(shopName).join(" and ")}: their keeper has no fixed spot, so they are marked members
                because their quest is.
              </li>
            ) : null}
            {disagree.map((s) => (
              <li key={s.slug}>
                {shopName(s)} is opened with different numbers by different openers (
                {s.openers.map((o) => `${o.name ?? o.loc?.replace(/_/g, " ")}: ${o.buy} / ${o.sell} / ${o.delta}`).join("; ")}
                ). Its page prices with the first.
              </li>
            ))}
            {ORPHANS.length ? (
              <li>
                {ORPHANS.length} stocked inventories are never opened by anyone, so they are left out:{" "}
                {ORPHANS.map((o, index) => (
                  <span key={o.inv}>
                    {index ? ", " : ""}
                    <a href={contentLink(o.src)} className={frame.link}>
                      {o.inv}
                    </a>
                  </span>
                ))}
                .
              </li>
            ) : null}
            <li>Quest and guild requirements on who may open a shop are not shown.</li>
          </ul>
        </div>
      </Panel>
    </>
  );
}
