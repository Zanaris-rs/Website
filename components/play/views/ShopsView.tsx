"use client";

import ItemIcon from "@/components/game/ItemIcon";
import PriceChart from "@/components/shops/PriceChart";
import PriceRules from "@/components/shops/PriceRules";
import { formatNumber } from "@/lib/hiscores/format";
import { mapHref } from "@/lib/map/areas";
import { viewOf } from "@/lib/play/views";
import { buyPrice, buyTotal, PERCENT_FLOOR, sellPrice } from "@/lib/shops/price";
import {
  ITEM_SORTS,
  OTHER_STOCKRATE,
  SHOP_AREAS,
  SHOP_SORTS,
  areaName,
  contentLink,
  keepers,
  openersDisagree,
  parseShopFilter,
  percent,
  searchOffers,
  searchShops,
  shopArea,
  shopBySlug,
  shopHref,
  shopsHref,
  ticks,
  type Shop,
  type ShopFilter,
} from "@/lib/shops/shops";

import s from "../Play.module.css";
import { Choice, Finder, Heading, pageOf, Pager, SortHead } from "./Finder";
import ItemName from "./ItemName";
import type { ViewCtx } from "./NativeView";
import { ViewLinks, useViewTitle } from "./NativeView";
import r from "./Reference.module.css";
import v from "./Views.module.css";

/**
 * The shops as a tool: an item and who sells it, every shop, and one shop's
 * stock and price curve, in one pane that moves between them. The shop table
 * ships with the app (`lib/shops/shops.json`, the table `/shops` reads) and
 * every price comes from `lib/shops/price.ts`, so the pane and the website
 * can never disagree and there is nothing to fetch.
 *
 * The address is the whole state. The two lists take the same filters, and
 * moving between them keeps what was typed. Going to a shop or a list is a
 * step on the pane's back arrow; a filter, a search or picking another item's
 * curve replaces the address instead.
 */
export default function ShopsView({ ctx }: { ctx: ViewCtx }) {
  const params = Object.fromEntries(new URL(ctx.address, "http://x").searchParams);
  const key = viewOf(ctx.address)?.key ?? null;
  const list = key === "items" ? "items" : key === null ? "shops" : null;
  const shop = list === null && key !== null && key !== "about" ? shopBySlug(key) : null;
  useViewTitle(ctx, shop?.title ?? null);
  const filter = parseShopFilter(params, list === "items" ? ITEM_SORTS : SHOP_SORTS);
  // Each list has columns of its own, so a sort does not carry over.
  const kept = { ...filter, sort: "", dir: 1, page: 1 } as const;
  const other = (path: "/shops" | "/shops/items") => shopsHref({ ...kept, sort: path === "/shops" ? SHOP_SORTS[0] : ITEM_SORTS[0] }, path);

  return (
    <ViewLinks ctx={ctx}>
      <div className={r.shops}>
        <nav className={`${s.seg} ${r.sections}`} aria-label="Shops">
          <a href={other("/shops/items")} aria-current={list === "items" ? "page" : undefined}>
            Find an item
          </a>
          <a href={other("/shops")} aria-current={list === "shops" ? "page" : undefined}>
            Every shop
          </a>
        </nav>
        {list ? (
          <Lists list={list} filter={filter} ctx={ctx} />
        ) : key === "about" ? null : shop ? (
          <ShopPage shop={shop} item={params.item ?? null} ctx={ctx} />
        ) : (
          <p className={v.quiet}>There is no such shop.</p>
        )}
        {/* The website has a page for this; here it is a note like the other tools'. */}
        <details key={key === "about" ? "about" : "list"} className={r.notes} open={key === "about"}>
          <summary>How this works</summary>
          <div className={r.prose}>
            <PriceRules c={{ heading: r.proseHead, formula: r.formula, link: v.a }} />
          </div>
        </details>
      </div>
    </ViewLinks>
  );
}

/** The game's shop names end in a full stop ("Aaron's Archery Appendages."); a heading doesn't. */
const shopTitle = (shop: Shop) => shop.title.replace(/\.$/, "");

const TYPES = [["all", "Any shop"], ["general", "General stores"], ["specialist", "Specialists"]] as const;
const WORLDS = [["all", "All worlds"], ["free", "Free worlds"], ["members", "Members only"]] as const;
const PLACES = [["", "Anywhere"], ...SHOP_AREAS.map((area) => [area, area] as const)] as const;

/** Both lists: the same box and filters over a table of items or of shops. */
function Lists({ list, filter, ctx }: { list: "items" | "shops"; filter: ShopFilter; ctx: ViewCtx }) {
  const path = list === "items" ? "/shops/items" : "/shops";
  const set = (patch: Partial<ShopFilter>) => ctx.replace(shopsHref({ ...filter, page: 1, ...patch }, path));
  const on = [filter.area, filter.world !== "all", filter.type !== "all"].filter(Boolean).length;
  const words = [
    filter.query ? `matching “${filter.query}”` : "",
    filter.area ? `in ${filter.area}` : "",
    filter.world === "free" ? "on free worlds" : filter.world === "members" ? "for members only" : "",
    filter.type === "general" ? "at general stores" : filter.type === "specialist" ? "at specialists" : "",
  ]
    .filter(Boolean)
    .join(", ");
  const clear = words ? () => set({ query: "", area: "", world: "all", type: "all" }) : null;
  return (
    <>
      <Finder value={filter.query} label={list === "items" ? "Item name or ID" : "Shop, keeper, town or item"} on={on} onSearch={(query) => set({ query })}>
        <Choice label="Where" value={filter.area} options={PLACES} onPick={(area) => set({ area })} />
        <Choice label="Worlds" value={filter.world} options={WORLDS} onPick={(world) => set({ world })} />
        <Choice label="Kind of shop" value={filter.type} options={TYPES} onPick={(type) => set({ type })} />
      </Finder>
      {list === "items" ? <OfferList filter={filter} words={words} clear={clear} set={set} /> : <ShopList filter={filter} words={words} clear={clear} set={set} />}
    </>
  );
}

type ListProps = { filter: ShopFilter; words: string; clear: (() => void) | null; set: (patch: Partial<ShopFilter>) => void };

/** Where a shop is, and the way to it on the map when its keeper has a fixed spot. */
function Where({ shop }: { shop: Shop }) {
  const opener = shop.openers.find((o) => o.spawns.length > 0);
  const spot = opener?.spawns[0];
  // The keeper picked out, and a pin where they stand: the one who sells this.
  return spot ? (
    <a className={v.a} href={mapHref({ at: { x: spot.x, z: spot.z, zoom: 8 }, pin: { x: spot.x, z: spot.z, level: spot.level }, npc: opener.name ? [opener.name] : [] })}>
      {shopArea(shop)}
    </a>
  ) : (
    <>{shopArea(shop)}</>
  );
}

function OfferList({ filter, words, clear, set }: ListProps) {
  const offers = searchOffers(filter);
  const items = new Set(offers.map((offer) => offer.item.obj)).size;
  const head = (sort: (typeof ITEM_SORTS)[number], label: string, right = false, className = "") => (
    <SortHead by={filter} sort={sort} label={label} right={right} className={className} first={sort === "count" ? -1 : 1} set={set} />
  );
  return (
    <>
      <Heading onClear={clear}>
        {formatNumber(items)} {items === 1 ? "item" : "items"}
        {words ? ` ${words}` : " sold in shops"}
      </Heading>
      {offers.length === 0 ? (
        <p className={v.quiet}>No shop stocks that. A general store also buys almost anything, and sells it back until it wears away.</p>
      ) : (
        <div className={`${s.well} ${r.scroll}`}>
          <table className={`${s.table} ${r.table}`}>
            <thead>
              <tr>
                <th aria-label="Icon" />
                {head("item", "Item")}
                {head("price", "You pay", true)}
                {head("count", "Stock", true, r.mid)}
                {head("shop", "Shop")}
                {head("area", "Where", false, r.low)}
                <th className={r.wide}>Worlds</th>
              </tr>
            </thead>
            <tbody>
              {pageOf(offers, filter.page).map(({ item, shop, line, buy }, index) => (
                <tr key={`${item.obj}-${shop.slug}-${index}`}>
                  <td className={r.icon}>{item.id === null ? null : <ItemIcon id={item.id} size={24} />}</td>
                  <td>
                    <ItemName id={item.id}>{item.name}</ItemName>
                  </td>
                  <td className={`${s.r} ${r.price}`}>{formatNumber(buy)}</td>
                  <td className={`${s.r} ${r.mid}`}>{formatNumber(line.count)}</td>
                  <td>
                    <a className={v.a} href={`${shopHref(shop)}?item=${encodeURIComponent(item.obj)}`}>
                      {shopTitle(shop)}
                    </a>
                    {shop.worldGate ? <span className={s.dim}> ({shop.worldGate} worlds)</span> : null}
                  </td>
                  <td className={r.low}>
                    <Where shop={shop} />
                  </td>
                  <td className={r.wide}>{shop.members === null ? "?" : shop.members || item.members ? <span className={s.dim}>Members</span> : "All"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={filter.page} total={offers.length} onPage={(page) => set({ page })} />
      <p className={v.boardNote}>You pay this for the first one, at the shop’s default stock.</p>
    </>
  );
}

function ShopList({ filter, words, clear, set }: ListProps) {
  const shops = searchShops(filter);
  const head = (sort: (typeof SHOP_SORTS)[number], label: string, right = false, className = "") => (
    <SortHead by={filter} sort={sort} label={label} right={right} className={className} first={sort === "items" ? -1 : 1} set={set} />
  );
  return (
    <>
      <Heading onClear={clear}>
        {shops.length} {shops.length === 1 ? "shop" : "shops"}
        {words ? ` ${words}` : ""}
      </Heading>
      {shops.length === 0 ? (
        <p className={v.quiet}>No shop matches. Try fewer filters.</p>
      ) : (
        <div className={`${s.well} ${r.scroll}`}>
          <table className={`${s.table} ${r.table}`}>
            <thead>
              <tr>
                {head("shop", "Shop")}
                {head("items", "Items", true)}
                <th className={r.low}>Kept by</th>
                {head("area", "Where")}
                <th className={r.wide}>Worlds</th>
              </tr>
            </thead>
            <tbody>
              {pageOf(shops, filter.page).map((shop) => (
                <tr key={shop.slug}>
                  <td>
                    <a className={v.a} href={shopHref(shop)}>
                      {shopTitle(shop)}
                    </a>
                    {shop.general ? <span className={s.dim}> general</span> : null}
                    {shop.worldGate ? <span className={s.dim}> ({shop.worldGate} worlds)</span> : null}
                  </td>
                  <td className={s.r}>{shop.stock.length}</td>
                  <td className={r.low}>{keepers(shop).join(", ")}</td>
                  <td>
                    <Where shop={shop} />
                  </td>
                  <td className={r.wide}>{shop.members === null ? "?" : shop.members ? <span className={s.dim}>Members</span> : "All"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={filter.page} total={shops.length} onPage={(page) => set({ page })} />
    </>
  );
}

/** The item `?item=` names, or the dearest thing on the shelf. */
function chosenIndex(shop: Shop, item: string | null): number {
  const named = item ? shop.stock.findIndex((line) => line.obj === item) : -1;
  if (named >= 0) return named;
  return shop.stock.reduce((best, line, index) => (line.cost > shop.stock[best].cost ? index : best), 0);
}

function ShopPage({ shop, item, ctx }: { shop: Shop; item: string | null; ctx: ViewCtx }) {
  const chosen = chosenIndex(shop, item);
  const line = shop.stock[chosen];
  const pays = Math.max(PERCENT_FLOOR, shop.buy);
  const pick = (obj: string) => ctx.replace(`${shopHref(shop)}?item=${encodeURIComponent(obj)}`);

  return (
    <>
      <h3 className={s.h3}>{shopTitle(shop)}</h3>
      <div className={r.terms}>
        <span>
          <b>{percent(shop.sell)}</b> of cost, what you pay
        </span>
        <span>
          <b>{percent(pays)}</b> what the shop pays you
        </span>
        <span>
          <b>{percent(shop.delta)}</b> of cost per unit off default
        </span>
      </div>
      <p className={r.para}>
        {shop.general ? (
          <>
            A <b>general store</b>: it buys any tradeable item. Something it doesn’t stock fetches {percent(pays)} of its cost for the
            first one, {percent(shop.delta)} less for each one it already holds, and wears away one at a time every {ticks(OTHER_STOCKRATE)}.
          </>
        ) : (
          <>
            A <b>specialist</b>: it buys back only what it sells.
          </>
        )}{" "}
        {shop.members === null ? null : shop.members ? "Members only" : "Free to play"}
        {shop.membersInferred ? " (its keeper has no fixed spot, so this is inferred from its quest)" : ""}
        {shop.worldGate ? `, and only on ${shop.worldGate} worlds` : ""}.
        {shop.buy < PERCENT_FLOOR ? ` Its buy multiplier is ${shop.buy}, but nothing is ever bought for less than ${percent(PERCENT_FLOOR)} of cost.` : ""}
      </p>
      <ul className={r.openers}>
        {shop.openers.map((o, index) => (
          <li key={`${o.src}-${index}`}>
            <b>{o.name ?? (o.loc ? `The ${o.loc.replace(/_/g, " ")}` : "Unknown")}</b>
            {o.area ? `, ${areaName(o.area)}` : ""}
            <span className={s.dim}>
              {" · "}
              {o.spawns.length
                ? `stands at ${o.spawns.map((sp) => `${sp.x}, ${sp.z}${sp.level ? ` (floor ${sp.level})` : ""}`).join("; ")}`
                : "no fixed spot on the map"}
              {openersDisagree(shop) ? ` · ${o.buy} / ${o.sell} / ${o.delta}` : ""}
              {" · "}
              <a className={v.a} href={contentLink(o.src)} title={o.src.replace(/^scripts\//, "")}>
                source
              </a>
            </span>
          </li>
        ))}
      </ul>

      <div className={`${s.well} ${r.scroll}`}>
        <table className={`${s.table} ${r.table}`}>
          <thead>
            <tr>
              <th aria-label="Icon" />
              <th>Item</th>
              <th className={s.r}>Cost</th>
              <th className={s.r}>Stock</th>
              <th className={`${s.r} ${r.low}`}>+1 every</th>
              <th className={s.r}>You pay</th>
              <th className={`${s.r} ${r.mid}`}>Shop pays</th>
              <th className={`${s.r} ${r.wide}`}>Last one</th>
            </tr>
          </thead>
          <tbody>
            {shop.stock.map((x, index) => (
              // The whole row draws the item's curve; its button is there for the keyboard.
              <tr key={x.obj} className={`${r.pickRow} ${index === chosen ? v.lit : ""}`} onClick={() => pick(x.obj)}>
                <td className={r.icon}>{x.id === null ? null : <ItemIcon id={x.id} size={24} />}</td>
                <td className={r.name}>
                  <button
                    type="button"
                    className={r.pick}
                    aria-pressed={index === chosen}
                    title="Draw its price curve"
                    onClick={(e) => {
                      e.stopPropagation();
                      pick(x.obj);
                    }}
                  >
                    {x.name}
                  </button>
                  {x.members ? <span className={s.dim}> (m)</span> : null}
                </td>
                <td className={s.r}>
                  {formatNumber(x.cost)}
                  {x.costDeclared ? "" : "†"}
                </td>
                <td className={s.r}>{formatNumber(x.count)}</td>
                <td className={`${s.r} ${r.name} ${r.low}`}>{ticks(x.rate)}</td>
                <td className={s.r}>{formatNumber(buyPrice(x.cost, shop, x.count, x.count))}</td>
                <td className={`${s.r} ${r.mid}`}>{formatNumber(sellPrice(x.cost, shop, x.count, x.count))}</td>
                <td className={`${s.r} ${r.wide}`}>{formatNumber(buyPrice(x.cost, shop, 1, x.count))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={v.boardNote}>
        Prices in coins at the default stock; Last one is the final unit when the shop is down to one.
        {shop.stock.some((x) => !x.costDeclared) ? " † the item declares no cost, so the game prices it from its default of 1." : ""} (m)
        members item. Pick an item to draw its curve.
      </p>

      <div className={r.chart}>
        <PriceChart name={line.name} cost={line.cost} terms={shop} base={line.count} />
      </div>
      <p className={v.boardNote}>
        Buying all {formatNumber(line.count)} at once costs {formatNumber(buyTotal(line.cost, shop, line.count, line.count, line.count))} coins:
        each one is priced at the stock left before it. From empty it takes about {ticks(line.count * line.rate)} to restock.
        {line.id !== null ? (
          <>
            {" "}
            <ItemName id={line.id}>Every way to get {line.name}</ItemName>
          </>
        ) : null}
      </p>
    </>
  );
}
