"use client";

import { useState } from "react";

import ItemIcon from "@/components/game/ItemIcon";
import PriceChart from "@/components/shops/PriceChart";
import PriceRules from "@/components/shops/PriceRules";
import { formatNumber } from "@/lib/hiscores/format";
import { viewOf } from "@/lib/play/views";
import { buyPrice, buyTotal, PERCENT_FLOOR, sellPrice } from "@/lib/shops/price";
import {
  ITEMS,
  OTHER_STOCKRATE,
  SHOPS,
  areaName,
  contentLink,
  keepers,
  openersDisagree,
  parseShopFilter,
  percent,
  searchItems,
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
import type { ViewCtx } from "./NativeView";
import { ViewLinks } from "./NativeView";
import r from "./Reference.module.css";
import v from "./Views.module.css";

/**
 * The shops as a tool: every shop, one shop's stock and price curve, the item
 * finder, and how prices work, all in one pane that moves between them. The
 * shop table ships with the app (`lib/shops/shops.json`, the table `/shops`
 * reads) and every price comes from `lib/shops/price.ts`, so the pane and the
 * website can never disagree and there is nothing to fetch.
 *
 * The address is the whole state. Going to a shop or a section is a step on
 * the pane's back arrow; a filter, a search or picking another item's curve
 * replaces the address instead.
 */
export default function ShopsView({ ctx }: { ctx: ViewCtx }) {
  const params = Object.fromEntries(new URL(ctx.address, "http://x").searchParams);
  const key = viewOf(ctx.address)?.key ?? null;
  const section = key === "items" ? "items" : key === "about" ? "about" : key === null ? "shops" : null;
  const shop = section === null && key !== null ? shopBySlug(key) : null;

  return (
    <ViewLinks key={ctx.address} ctx={ctx}>
      <div className={r.shops}>
        <nav className={`${s.seg} ${v.segLinks} ${r.sections}`} aria-label="Shops">
          <a href="/shops" aria-current={section === "shops" ? "page" : undefined}>
            Every shop
          </a>
          <a href="/shops/items" aria-current={section === "items" ? "page" : undefined}>
            Find an item
          </a>
          <a href="/shops/about" aria-current={section === "about" ? "page" : undefined}>
            How prices work
          </a>
        </nav>
        {section === "shops" ? (
          <ShopList filter={parseShopFilter(params)} ctx={ctx} />
        ) : section === "items" ? (
          <ItemFinder query={(params.q ?? "").slice(0, 64)} ctx={ctx} />
        ) : section === "about" ? (
          <div className={r.prose}>
            <PriceRules c={{ heading: r.proseHead, formula: r.formula, link: v.a }} />
          </div>
        ) : shop ? (
          <ShopPage shop={shop} item={params.item ?? null} ctx={ctx} />
        ) : (
          <p className={v.quiet}>There is no such shop.</p>
        )}
      </div>
    </ViewLinks>
  );
}

/** A search box that changes the address only when it is sent. */
function SearchBox({ value, placeholder, onSearch }: { value: string; placeholder: string; onSearch(text: string): void }) {
  const [text, setText] = useState(value);
  return (
    <form
      className={v.boardSearch}
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(text.trim().slice(0, 64));
      }}
    >
      <input
        className={s.input}
        type="search"
        value={text}
        maxLength={64}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
      />
      <button type="submit" className={s.btn}>
        Search
      </button>
    </form>
  );
}

const TYPES: { value: ShopFilter["type"]; text: string }[] = [
  { value: "all", text: "All" },
  { value: "general", text: "General" },
  { value: "specialist", text: "Specialist" },
];

const WORLDS: { value: ShopFilter["world"]; text: string }[] = [
  { value: "all", text: "Any world" },
  { value: "free", text: "Free" },
  { value: "members", text: "Members" },
];

function ShopList({ filter, ctx }: { filter: ShopFilter; ctx: ViewCtx }) {
  const shops = searchShops(filter);
  const set = (patch: Partial<ShopFilter>) => ctx.replace(shopsHref({ ...filter, ...patch }));
  const filtered = filter.query !== "" || filter.type !== "all" || filter.world !== "all";
  return (
    <>
      <div className={r.filters}>
        <SearchBox value={filter.query} placeholder="Shop, keeper, town or item" onSearch={(query) => set({ query })} />
        <Seg label="Type" options={TYPES} value={filter.type} onPick={(type) => set({ type })} />
        <Seg label="World" options={WORLDS} value={filter.world} onPick={(world) => set({ world })} />
      </div>
      <p className={r.heading}>
        {!filtered
          ? `${SHOPS.length} shops, ${SHOPS.filter((x) => x.general).length} of them general stores`
          : shops.length === 0
            ? `No shop matches${filter.query ? ` “${filter.query}”` : ""}`
            : `${shops.length} of ${SHOPS.length} shops${filter.query ? ` match “${filter.query}”` : ""}`}
      </p>
      {shops.length === 0 ? (
        <p className={v.quiet}>
          <a className={v.a} href={`/shops/items${filter.query ? `?q=${encodeURIComponent(filter.query)}` : ""}`}>
            Find an item
          </a>{" "}
          lists every shop that stocks a thing, cheapest first.
        </p>
      ) : (
        <div className={`${s.well} ${r.scroll}`}>
          <table className={`${s.table} ${r.table}`}>
            <thead>
              <tr>
                <th>Shop</th>
                <th>Kept by</th>
                <th>Where</th>
                <th>World</th>
                <th className={s.r}>Items</th>
              </tr>
            </thead>
            <tbody>
              {shops.map((x) => (
                <tr key={x.slug}>
                  <td className={r.name}>
                    <a className={v.a} href={shopHref(x)}>
                      {x.title}
                    </a>
                    {x.general ? <span className={s.dim}> general</span> : null}
                    {x.worldGate ? <span className={s.dim}> ({x.worldGate} worlds)</span> : null}
                  </td>
                  <td>{keepers(x).join(", ")}</td>
                  <td className={r.name}>{shopArea(x)}</td>
                  <td>{x.members === null ? "?" : x.members ? "Members" : "Free"}</td>
                  <td className={s.r}>{x.stock.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Seg<T extends string>({ label, options, value, onPick }: { label: string; options: { value: T; text: string }[]; value: T; onPick(v: T): void }) {
  return (
    <div className={s.seg} role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={o.value === value} onClick={() => o.value !== value && onPick(o.value)}>
          {o.text}
        </button>
      ))}
    </div>
  );
}

function ItemFinder({ query, ctx }: { query: string; ctx: ViewCtx }) {
  const items = searchItems(query);
  return (
    <>
      <div className={r.filters}>
        <SearchBox value={query} placeholder="Item name" onSearch={(q) => ctx.replace(q ? `/shops/items?q=${encodeURIComponent(q)}` : "/shops/items")} />
      </div>
      <p className={r.heading}>
        {query
          ? items.length === 0
            ? `No shop sells anything matching “${query}”`
            : `${items.length} ${items.length === 1 ? "item matches" : "items match"} “${query}”`
          : `All ${formatNumber(ITEMS.length)} items the shops sell, each with the shops that sell it, cheapest first`}
      </p>
      {items.length === 0 ? (
        <p className={v.quiet}>Only what a shop stocks is here. A general store also buys almost anything, and sells it back until it wears away.</p>
      ) : (
        <div className={`${s.well} ${r.scroll}`}>
          <table className={`${s.table} ${r.table}`}>
            <thead>
              <tr>
                <th aria-label="Icon" />
                <th>Item</th>
                <th className={s.r}>Cost</th>
                <th>Sold at, cheapest first</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.obj} className={r.top}>
                  <td className={r.icon}>{item.id === null ? null : <ItemIcon id={item.id} size={24} />}</td>
                  <td className={r.name}>
                    {item.name}
                    {item.members ? <span className={s.dim}> (m)</span> : null}
                  </td>
                  <td className={s.r}>{formatNumber(item.cost)}</td>
                  <td>
                    <ul className={r.offers}>
                      {item.offers.map((offer, index) => (
                        <li key={`${offer.shop.slug}-${index}`}>
                          <a className={v.a} href={`${shopHref(offer.shop)}?item=${encodeURIComponent(item.obj)}`}>
                            {offer.shop.title}
                          </a>
                          {offer.shop.worldGate ? <span className={s.dim}> ({offer.shop.worldGate} worlds)</span> : null}
                          <span className={r.price}>{formatNumber(offer.buy)} gp</span>
                          <span className={s.dim}>{formatNumber(offer.line.count)} in stock</span>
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
      <p className={v.boardNote}>Prices are what you pay for the first one at the shop’s default stock.</p>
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
      <h3 className={s.h3}>{shop.title}</h3>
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
              <a className={v.a} href={contentLink(o.src)}>
                {o.src.replace(/^scripts\//, "")}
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
              <th className={s.r}>+1 every</th>
              <th className={s.r}>You pay</th>
              <th className={s.r}>Shop pays</th>
              <th className={s.r}>Last one</th>
            </tr>
          </thead>
          <tbody>
            {shop.stock.map((x, index) => (
              <tr key={x.obj} className={index === chosen ? v.lit : undefined}>
                <td className={r.icon}>{x.id === null ? null : <ItemIcon id={x.id} size={24} />}</td>
                <td className={r.name}>
                  <button type="button" className={s.linkBtn} aria-pressed={index === chosen} title="Draw its price curve" onClick={() => pick(x.obj)}>
                    {x.name}
                  </button>
                  {x.members ? <span className={s.dim}> (m)</span> : null}
                </td>
                <td className={s.r}>
                  {formatNumber(x.cost)}
                  {x.costDeclared ? "" : "†"}
                </td>
                <td className={s.r}>{formatNumber(x.count)}</td>
                <td className={`${s.r} ${r.name}`}>{ticks(x.rate)}</td>
                <td className={s.r}>{formatNumber(buyPrice(x.cost, shop, x.count, x.count))}</td>
                <td className={s.r}>{formatNumber(sellPrice(x.cost, shop, x.count, x.count))}</td>
                <td className={s.r}>{formatNumber(buyPrice(x.cost, shop, 1, x.count))}</td>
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
      </p>
    </>
  );
}
