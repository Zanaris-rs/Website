import type { Metadata } from "next";
import { notFound } from "next/navigation";

import ItemIcon from "@/components/game/ItemIcon";
import styles from "@/components/public/Public.module.css";
import PriceChart from "@/components/shops/PriceChart";
import shopStyles from "@/components/shops/Shops.module.css";
import ShopsSections from "@/components/shops/ShopsSections";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import { formatNumber } from "@/lib/public/format";
import { buyPrice, buyTotal, PERCENT_FLOOR, sellPrice } from "@/lib/shops/price";
import {
  OTHER_STOCKRATE,
  areaName,
  contentLink,
  openersDisagree,
  percent,
  shopArea,
  shopBySlug,
  shopHref,
  shopName,
  ticks,
  type Shop,
} from "@/lib/shops/shops";

export async function generateMetadata({ params }: PageProps<"/shops/[slug]">): Promise<Metadata> {
  const found = shopBySlug((await params).slug);
  if (!found) return { title: "Shop" };
  return {
    title: shopName(found),
    description: `${shopName(found)}, ${shopArea(found)}: ${found.stock.length} items, what each costs and how fast it restocks.`,
    alternates: { canonical: shopHref(found) },
  };
}

/** The item `?item=` names, or the dearest thing on the shelf. */
function chosenIndex(found: Shop, item: string | string[] | undefined): number {
  const wanted = Array.isArray(item) ? item[0] : item;
  const named = wanted ? found.stock.findIndex((line) => line.obj === wanted) : -1;
  if (named >= 0) return named;
  return found.stock.reduce((best, line, index) => (line.cost > found.stock[best].cost ? index : best), 0);
}

/**
 * `/shops/<slug>` — one shop: who keeps it and on what terms, every line of
 * its stock priced at default, and one item's price curve.
 *
 * `?item=<debugname>` picks the curve. It is a link on each row rather than a
 * script, so the page works the same with scripting off; that reading of
 * `searchParams` is also why the page renders per request instead of being
 * prerendered 121 times.
 */
export default async function ShopPage({ params, searchParams }: PageProps<"/shops/[slug]">) {
  const found = shopBySlug((await params).slug);
  if (!found) notFound();
  const chosen = chosenIndex(found, (await searchParams).item);
  const line = found.stock[chosen];
  const floorNote = found.buy < PERCENT_FLOOR;

  return (
    <>
      <ShopsSections title={found.title} />

      <Panel align="left">
        <div className={shopStyles.terms}>
          <span>
            <span className={shopStyles.termValue}>{percent(found.sell)}</span>
            <span className={shopStyles.termLabel}>of cost, what you pay</span>
          </span>
          <span>
            <span className={shopStyles.termValue}>{percent(Math.max(PERCENT_FLOOR, found.buy))}</span>
            <span className={shopStyles.termLabel}>what the shop pays you</span>
          </span>
          <span>
            <span className={shopStyles.termValue}>{percent(found.delta)}</span>
            <span className={shopStyles.termLabel}>of cost per unit off default</span>
          </span>
        </div>

        <p>
          {found.general ? (
            <>
              A <b>general store</b>: it buys any tradeable item. Something it does not stock fetches{" "}
              {percent(Math.max(PERCENT_FLOOR, found.buy))} of its cost for the first one, {percent(found.delta)} less for
              each one it already holds, and wears away one at a time every {ticks(OTHER_STOCKRATE)}.
            </>
          ) : (
            <>
              A <b>specialist</b>: it buys back only what it sells.
            </>
          )}{" "}
          {found.members === null ? null : found.members ? "Members only" : "Free to play"}
          {found.membersInferred ? " (its keeper has no fixed spot, so this is inferred from the quest it belongs to)" : ""}
          {found.worldGate ? `, and only on ${found.worldGate} worlds: the same shopkeeper opens a different stock on the others` : ""}.
          {floorNote
            ? ` Its buy multiplier is ${found.buy}, but nothing is ever bought for less than ${percent(PERCENT_FLOOR)} of cost.`
            : ""}
        </p>

        <ul className={shopStyles.openers}>
          {found.openers.map((o, index) => (
            <li key={`${o.src}-${index}`}>
              <b>{o.name ?? (o.loc ? `The ${o.loc.replace(/_/g, " ")}` : "Unknown")}</b>
              {o.area ? `, ${areaName(o.area)}` : ""}
              {o.spawns.length ? (
                <span className={shopStyles.dim}>
                  {" "}
                  &middot; stands at {o.spawns.map((s) => `${s.x}, ${s.z}${s.level ? ` (floor ${s.level})` : ""}`).join("; ")}
                </span>
              ) : (
                <span className={shopStyles.dim}> &middot; no fixed spot on the map</span>
              )}
              <br />
              <span className={shopStyles.dim}>
                {o.how === "npc" ? "Opens it with its own settings" : "Opened by a script"}
                {openersDisagree(found) ? ` (${o.buy} / ${o.sell} / ${o.delta})` : ""} &middot;{" "}
                <a href={contentLink(o.src)} className={frame.link}>
                  {o.src.replace(/^scripts\//, "")}
                </a>
              </span>
            </li>
          ))}
        </ul>
        {openersDisagree(found) ? (
          <p className={shopStyles.dim}>
            Its openers disagree on the numbers (buy / sell / delta). The prices here use the first one listed.
          </p>
        ) : null}
        <p className={shopStyles.dim}>
          {found.size} slots{found.stackall ? ", everything stacks" : ""}. Defined at{" "}
          <a href={contentLink(found.src)} className={frame.link}>
            {found.src.replace(/^scripts\//, "")}
          </a>
          .
        </p>
      </Panel>

      <Panel align="left">
        <div className={styles.blockTitle}>Stock</div>
        <div className={`${styles.scroll} ${shopStyles.words}`}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th colSpan={2}>Item</th>
                <th className={styles.figure}>Cost</th>
                <th className={styles.figure}>Stock</th>
                <th className={styles.figure}>+1 every</th>
                <th className={styles.figure}>You pay</th>
                <th className={styles.figure}>Shop pays</th>
                <th className={styles.figure}>Last one</th>
              </tr>
            </thead>
            <tbody>
              {found.stock.map((s, index) => (
                <tr key={s.obj} className={`${styles.itemRow} ${index === chosen ? shopStyles.chosen : ""}`}>
                  <td className={styles.icon}>{s.id === null ? null : <ItemIcon id={s.id} />}</td>
                  <td className={shopStyles.nowrap}>
                    <a href={`${shopHref(found)}?item=${encodeURIComponent(s.obj)}#curve`} className={frame.link}>
                      {s.name}
                    </a>
                    {s.members ? <span className={shopStyles.dim}> (m)</span> : null}
                  </td>
                  <td className={styles.figure}>
                    {formatNumber(s.cost)}
                    {s.costDeclared ? "" : "†"}
                  </td>
                  <td className={styles.figure}>{formatNumber(s.count)}</td>
                  <td className={styles.figure}>{ticks(s.rate)}</td>
                  <td className={styles.figure}>{formatNumber(buyPrice(s.cost, found, s.count, s.count))}</td>
                  <td className={styles.figure}>{formatNumber(sellPrice(s.cost, found, s.count, s.count))}</td>
                  <td className={styles.figure}>{formatNumber(buyPrice(s.cost, found, 1, s.count))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={shopStyles.dim}>
          Prices in coins at the default stock. Last one is the price of the final unit when the shop is down to one.
          {found.stock.some((s) => !s.costDeclared)
            ? " † the item declares no cost, so the game prices it from its default of 1."
            : ""}{" "}
          (m) members item.
        </p>
      </Panel>

      <Panel align="left">
        <div id="curve" />
        <PriceChart name={line.name} cost={line.cost} terms={found} base={line.count} />
        <p className={shopStyles.dim}>
          Buying all {formatNumber(line.count)} at once costs {formatNumber(buyTotal(line.cost, found, line.count, line.count, line.count))}{" "}
          coins: each one is priced at the stock left before it. From empty it takes about {ticks(line.count * line.rate)} to
          restock. Pick another item from the table above to draw its curve.
        </p>
      </Panel>
    </>
  );
}
