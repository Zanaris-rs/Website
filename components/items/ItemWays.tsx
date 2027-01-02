import ItemIcon from "@/components/game/ItemIcon";
import type { ItemHit, ItemReading } from "@/lib/items/sources";

import w from "./Items.module.css";

/** How many rows of shops, monsters and places a section shows before it hands over to the full list. */
const SHOW = 8;

const gp = (n: number) => `${n.toLocaleString("en-GB")} gp`;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

/**
 * One item and every way to get it, ranked for a player: buy it, kill for it,
 * pick it up, and the quests that need it. Drawn the same on `/items/<slug>`
 * and in the Items pane; each passes its own link, table and box classes, and the
 * pane's link handler picks the links up as it does everywhere else.
 */
export default function ItemWays({
  item,
  link,
  table,
  box,
  heading = "h3",
}: {
  item: ItemReading;
  link: string;
  table: string;
  box?: string;
  heading?: "h2" | "h3" | "h4";
}) {
  const H = heading;
  const a = (href: string, text: React.ReactNode, title?: string) => (
    <a href={href} className={link} title={title}>
      {text}
    </a>
  );
  const q = encodeURIComponent(item.name);
  const market = item.market;
  const buys = item.shops.length > 0 || market.href !== null;
  const none = [
    item.shops.length === 0 ? "no shop sells it" : null,
    item.drops.length === 0 ? "no monster drops it" : null,
    item.ground.length === 0 ? "it lies nowhere on the ground" : null,
  ].filter((x) => x !== null);

  return (
    <div className={w.ways}>
      {none.length === 3 ? (
        <p className={w.nothing}>
          No shop sells it, no monster drops it and it lies nowhere on the ground: it is made, or handed to you
          {item.quests.length ? " in a quest" : ""}.{market.href ? " Players may still sell one on the market." : ""}
        </p>
      ) : (
        <p className={w.glance}>
          {capital(
            [
              item.shops.length ? `sold in ${plural(item.shops.length, "shop")} from ${gp(item.shops[0].price)}` : null,
              item.drops.length ? `dropped by ${plural(item.drops.length, "monster")}` : null,
              item.ground.length ? `lies in ${plural(item.ground.length, "place")}` : null,
            ]
              .filter(Boolean)
              .join(" · "),
          )}
          .{none.length ? <span className={w.dim}> {sentence(none)}</span> : null}
        </p>
      )}

      {buys ? (
        <section className={w.section}>
          <H className={w.head}>Buy it</H>
          {item.shops.length ? (
            <>
              <div className={box}>
                <table className={`${table} ${w.table}`}>
                  <thead>
                    <tr>
                      <th>Shop</th>
                      <th>Where</th>
                      <th className={w.r}>Price</th>
                      <th className={`${w.r} ${w.wideOnly}`}>Stock</th>
                    </tr>
                  </thead>
                  <tbody>
                    {item.shops.slice(0, SHOW).map((shop) => (
                      <tr key={shop.href}>
                        <td>
                          {a(shop.href, shop.shop)}
                          {shop.free ? null : <span className={w.dim}> (m)</span>}
                        </td>
                        <td>
                          {shop.area}
                          {shop.keeper ? <span className={`${w.dim} ${w.wideOnly}`}> · {shop.keeper}</span> : null}
                        </td>
                        <td className={`${w.r} ${w.price}`}>{gp(shop.price)}</td>
                        <td className={`${w.r} ${w.wideOnly}`}>{shop.stock.toLocaleString("en-GB")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className={w.note}>
                Cheapest first, the first one at the shop’s usual stock; (m) only on members’ worlds.
                {item.shops.length > SHOW ? <> {a(`/shops/items?q=${q}`, `All ${item.shops.length} shops`)}</> : null}
              </p>
            </>
          ) : null}
          <MarketLine item={item} a={a} />
        </section>
      ) : null}

      {item.drops.length ? (
        <section className={w.section}>
          <H className={w.head}>Kill for it</H>
          <div className={box}>
            <table className={`${table} ${w.table}`}>
              <thead>
                <tr>
                  <th>Monster</th>
                  <th className={w.r}>Level</th>
                  <th className={w.r}>Chance</th>
                  <th className={w.wideOnly}>Where</th>
                </tr>
              </thead>
              <tbody>
                {item.drops.slice(0, SHOW).map((drop) => (
                  <tr key={drop.href}>
                    <td>
                      {a(drop.href, drop.monster)}
                      {drop.hi > 1 ? <span className={w.dim}> × {drop.lo === drop.hi ? drop.lo : `${drop.lo}–${drop.hi}`}</span> : null}
                      {drop.shared ? (
                        <span className={w.dim} title="Through a table many monsters share">
                          {" "}
                          · shared table
                        </span>
                      ) : null}
                    </td>
                    <td className={w.r}>{drop.level || <span className={w.dim}>–</span>}</td>
                    <td className={`${w.r} ${drop.n >= drop.d ? w.always : w.price}`}>{drop.rate}</td>
                    <td className={w.wideOnly}>{drop.map && drop.near ? a(drop.map, drop.near) : <span className={w.dim}>in a fight or a quest</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={w.note}>
            Likeliest first: the chance a kill drops any.
            {item.drops.length > SHOW ? <> {a(`/drops/items?q=${q}`, `All ${item.drops.length} monsters`)}</> : null}
          </p>
        </section>
      ) : null}

      {item.ground.length ? (
        <section className={w.section}>
          <H className={w.head}>Pick it up</H>
          <ul className={w.places}>
            {item.ground.slice(0, SHOW).map((place) => (
              <li key={place.area}>
                {a(place.map, place.area, "On the map, pinned")}{" "}
                <span className={w.dim}>
                  · {plural(place.spots, "spot")}
                  {place.count > 1 ? `, up to ${place.count} at once` : ""}
                  {place.wild ? ` · Wilderness level ${place.wild}` : ""}
                  {place.free ? "" : " · members"}
                </span>
              </li>
            ))}
          </ul>
          <p className={w.note}>
            {item.respawn ? `It comes back ${item.respawn} after it is picked up, sooner with more players online. ` : null}
            {a(`/grounditems?q=${q}`, item.ground.length > SHOW ? `All ${item.ground.length} places` : "Every spot in Ground items")}
          </p>
        </section>
      ) : null}

      {item.quests.length ? (
        <section className={w.section}>
          <H className={w.head}>Needed for</H>
          <ul className={w.places}>
            {item.quests.map((quest) => (
              <li key={quest.id}>
                {a(quest.href, quest.name)}
                {quest.count > 1 ? <span className={w.dim}> · {quest.count.toLocaleString("en-GB")} of them</span> : null}
                {quest.note ? <span className={w.dim}> · {quest.note}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** The market's best offers on both sides, or why there are none. */
function MarketLine({ item, a }: { item: ItemReading; a: (href: string, text: React.ReactNode) => React.ReactNode }) {
  const { href, post, sides } = item.market;
  if (href === null || post === null) return <p className={w.note}>The market won’t take it: it can’t be traded.</p>;
  if (sides === null) {
    return (
      <p className={w.market}>
        On the {a(href, "market")}: unavailable right now. {a(post, "Post an offer")}
      </p>
    );
  }
  if (!sides.sell && !sides.buy) {
    return (
      <p className={w.market}>
        On the {a(href, "market")}: nobody has an offer up. {a(post, "Ask for one")}
      </p>
    );
  }
  return (
    <p className={w.market}>
      On the {a(href, "market")}:{" "}
      {sides.sell ? (
        <>
          <span className={w.sell}>{gp(sides.sell.price)}</span> from {sides.sell.player}
          {sides.sell.offers > 1 ? <span className={w.dim}> ({sides.sell.offers} selling)</span> : null}
        </>
      ) : (
        "nobody selling"
      )}
      {" · "}
      {sides.buy ? (
        <>
          <span className={w.buy}>{gp(sides.buy.price)}</span> wanted by {sides.buy.player}
          {sides.buy.offers > 1 ? <span className={w.dim}> ({sides.buy.offers} buying)</span> : null}
        </>
      ) : (
        "nobody buying"
      )}
      . {a(post, "Post an offer")}
    </p>
  );
}

/** The item search's answers: icon, name, where it is had. */
export function ItemHits({ hits, q, link }: { hits: readonly ItemHit[]; q: string; link: string }) {
  if (q.trim().length < 2 && !/^\d+$/.test(q.trim()))
    return <p className={w.dim}>Type an item’s name to see every way to get it: shops, the market, drops and the ground.</p>;
  if (hits.length === 0) return <p className={w.dim}>No item is called that. Try part of the name.</p>;
  return (
    <ul className={w.hits}>
      {hits.map((hit) => (
        <li key={hit.id}>
          <span className={w.slot}>
            <ItemIcon id={hit.id} size={24} alt="" />
          </span>
          <span>
            <a href={hit.href} className={link}>
              {hit.name}
            </a>
            <span className={w.hint}>{hit.hint}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** "No shop sells it and it lies nowhere on the ground.", from its parts. */
function sentence(parts: readonly string[]): string {
  return `${capital(parts.join(" and "))}.`;
}

const capital = (text: string) => `${text.slice(0, 1).toUpperCase()}${text.slice(1)}`;
