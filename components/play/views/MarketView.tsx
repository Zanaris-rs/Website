"use client";

import { Fragment, useEffect, useState } from "react";

import ItemIcon from "@/components/game/ItemIcon";
import { fresh, sendMarket } from "@/components/market/send";
import { logHref } from "@/lib/adventurer-log/href";
import { displayName } from "@/lib/hiscores/format";
import { itemName } from "@/lib/items/names";
import { marketPane, ownOffer, parseMineBody, parseOffersBody } from "@/lib/market/client";
import { searchListable } from "@/lib/market/items";
import { marketMessage } from "@/lib/market/messages";
import type { MyOffer, Offer } from "@/lib/market/queries";
import { deletedAt, formatGp, freedAt, marketHref, MAX_LIVE, NOTE_MAX, parseAmount, presenceText, type Board, type Side } from "@/lib/market/rules";

import s from "../Play.module.css";
import { BoardStatus, useJson } from "./boards";
import { Finder, Heading, Tabs } from "./Finder";
import m from "./Market.module.css";
import type { ViewCtx } from "./NativeView";
import { ViewLinks } from "./NativeView";
import r from "./Reference.module.css";
import v from "./Views.module.css";

// How it works is a note at the foot of every section, as in the other tools;
// its address (`/market/about`) opens that note.
const SECTIONS = [
  ["board", "/market", "Offers"],
  ["post", "/market/post", "Post an offer"],
  ["mine", "/market/mine", "Your offers"],
] as const;

const SIDES = [
  ["all", "All"],
  ["sell", "Selling"],
  ["buy", "Buying"],
] as const;

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/**
 * The market in the app's look: the same board, item pages, form and list of
 * your own offers as `/market`, asking the same API. The address is the whole
 * state; a search or a side replaces it, going to an item is a step back.
 * Trades happen in the game: this only says who to talk to.
 */
export default function MarketView({ ctx }: { ctx: ViewCtx }) {
  const pane = marketPane(ctx.address);
  const lit = pane.section === "item" || pane.section === "missing" ? "board" : pane.section;

  return (
    <ViewLinks key={ctx.address} ctx={ctx}>
      <div className={m.market}>
        <nav className={`${s.seg} ${r.sections}`} aria-label="Market">
          {SECTIONS.map(([key, href, text]) => (
            <a key={key} href={href} aria-current={key === lit ? "page" : undefined}>
              {text}
            </a>
          ))}
        </nav>
        {pane.section === "board" ? (
          <BoardList board={pane.board} ctx={ctx} />
        ) : pane.section === "item" ? (
          <ItemMarket item={pane.item} canonical={pane.canonical} ctx={ctx} />
        ) : pane.section === "post" ? (
          ctx.account ? (
            <PostForm key={`${pane.item}-${pane.side}`} initialItem={pane.item} initialSide={pane.side} username={ctx.account.username} />
          ) : (
            <SignedOut what="post an offer" ctx={ctx} />
          )
        ) : pane.section === "mine" ? (
          ctx.account ? <Mine /> : <SignedOut what="see your offers" ctx={ctx} />
        ) : pane.section === "about" ? null : (
          <p className={v.quiet}>There is no market for that item. Only items the game lets you trade can be listed.</p>
        )}
        <details key={pane.section === "about" ? "about" : "other"} className={r.notes} open={pane.section === "about"}>
          <summary>How this works</summary>
          <About />
        </details>
      </div>
    </ViewLinks>
  );
}

function SignedOut({ what, ctx }: { what: string; ctx: ViewCtx }) {
  return (
    <div className={v.state}>
      <p>Log in to the website to {what}.</p>
      <button type="button" className={`${s.btn} ${s.btnRed}`} onClick={ctx.openLogin}>
        Log in
      </button>
    </div>
  );
}

function useClock(): number {
  const [now] = useState(() => Date.now());
  return now;
}

/** In the game now or not, as a dot: the words are its title, for a pointer or a screen reader. */
function Presence({ offer, now }: { offer: Offer; now: number }) {
  const text = presenceText(offer.presence, now);
  return <span className={`${m.dot} ${offer.presence.kind === "online" ? m.online : ""}`} role="img" aria-label={text} title={text} />;
}

function Player({ offer, now }: { offer: Offer; now: number }) {
  return (
    <span className={m.player}>
      <a className={`${v.a} ${v.name}`} href={logHref(offer.username)}>
        {displayName(offer.username)}
      </a>
      <Presence offer={offer} now={now} />
    </span>
  );
}

function boardUrl(board: Board): string {
  const parts = [board.q ? `q=${encodeURIComponent(board.q)}` : "", board.side === "all" ? "" : `side=${board.side}`].filter(Boolean);
  return `/api/market/offers${parts.length ? `?${parts.join("&")}` : ""}`;
}

/** The newest offers, or those for items matching a name, on one side or both. */
function BoardList({ board, ctx }: { board: Board; ctx: ViewCtx }) {
  const state = useJson(fresh(boardUrl(board)), parseOffersBody);
  const now = useClock();
  const set = (patch: Partial<Board>) => {
    const next = { ...board, ...patch };
    ctx.replace(marketHref({ q: next.q, side: next.side }));
  };
  const words = [board.q ? `for “${board.q}”` : "", board.side === "sell" ? "selling" : board.side === "buy" ? "buying" : ""].filter(Boolean).join(", ");

  return (
    <>
      <Finder value={board.q} label="Item name" on={board.side === "all" ? 0 : 1} onSearch={(q) => set({ q })}>
        <Tabs label="Side" value={board.side} options={SIDES} onPick={(side) => set({ side })} />
      </Finder>
      <Heading onClear={words ? () => set({ q: "", side: "all" }) : null}>{words ? `Offers ${words}` : "The newest offers"}</Heading>
      <div className={`${s.well} ${r.scroll}`}>
        {state.kind === "loading" ? (
          <BoardStatus>Loading…</BoardStatus>
        ) : state.kind === "failed" ? (
          <BoardStatus>{marketMessage("unavailable")}</BoardStatus>
        ) : state.data.length === 0 ? (
          <BoardStatus>{board.q || board.side !== "all" ? "No offers match." : "No offers yet. Post the first."}</BoardStatus>
        ) : (
          // A narrow pane reads each offer in two lines: the item and its price,
          // then the side, how many and who (`Market.module.css`).
          <table className={`${s.table} ${r.table}`}>
            <thead>
              <tr>
                <th aria-label="Icon" />
                <th>Item</th>
                <th className={m.wideOnly}>To</th>
                <th className={`${s.r} ${m.wideOnly}`}>Qty</th>
                <th className={s.r}>Each</th>
                <th className={m.wideOnly}>Player</th>
              </tr>
            </thead>
            <tbody>
              {state.data.map((offer) => (
                <tr key={offer.id}>
                  <td className={r.icon}>
                    <ItemIcon id={offer.item} size={24} />
                  </td>
                  <td className={m.item}>
                    <a className={v.a} href={marketHref({ item: offer.item })}>
                      {itemName(offer.item)}
                    </a>
                    <div className={m.meta}>
                      <span className={offer.side === "sell" ? m.sell : m.buy}>{offer.side === "sell" ? "Sell" : "Buy"}</span> {offer.quantity.toLocaleString("en-US")} ·{" "}
                      <Player offer={offer} now={now} />
                    </div>
                    {offer.note ? <div className={m.note}>“{offer.note}”</div> : null}
                  </td>
                  <td className={`${offer.side === "sell" ? m.sell : m.buy} ${m.wideOnly}`}>{offer.side === "sell" ? "Sell" : "Buy"}</td>
                  <td className={`${s.r} ${m.wideOnly}`}>{offer.quantity.toLocaleString("en-US")}</td>
                  <td className={`${s.r} ${r.price} ${m.price}`}>{formatGp(offer.price)}</td>
                  <td className={m.wideOnly}>
                    <Player offer={offer} now={now} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className={v.boardNote}>Trades happen in the game. Add the player as a friend, send them a message, and meet up.</p>
    </>
  );
}

/** One item: who sells it, cheapest first, beside who buys it, highest first. */
function ItemMarket({ item, canonical, ctx }: { item: number; canonical: string; ctx: ViewCtx }) {
  const state = useJson(fresh(`/api/market/offers?item=${item}`), parseOffersBody);
  const now = useClock();
  const here = new URL(ctx.address, "http://x").pathname;
  useEffect(() => {
    if (here !== canonical) ctx.replace(canonical);
  }, [here, canonical, ctx]);

  const sells = state.kind === "ok" ? state.data.filter((offer) => offer.side === "sell") : [];
  const buys = state.kind === "ok" ? state.data.filter((offer) => offer.side === "buy") : [];
  const name = itemName(item);

  const side = (title: string, offers: Offer[], empty: string) => (
    <>
      <h3 className={s.h3}>{title}</h3>
      <div className={s.well}>
        {state.kind === "loading" ? (
          <BoardStatus>Loading…</BoardStatus>
        ) : state.kind === "failed" ? (
          <BoardStatus>{marketMessage("unavailable")}</BoardStatus>
        ) : offers.length === 0 ? (
          <BoardStatus>{empty}</BoardStatus>
        ) : (
          <table className={s.table}>
            <thead>
              <tr>
                <th className={s.r}>Qty</th>
                <th className={s.r}>Each</th>
                <th>Player</th>
              </tr>
            </thead>
            <tbody>
              {offers.map((offer) => (
                <tr key={offer.id}>
                  <td className={s.r}>{offer.quantity.toLocaleString("en-US")}</td>
                  <td className={`${s.r} ${r.price} ${m.price}`}>{formatGp(offer.price)}</td>
                  <td className={m.item}>
                    <Player offer={offer} now={now} />
                    {offer.note ? <div className={m.note}>“{offer.note}”</div> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );

  return (
    <>
      <div className={m.best}>
        <ItemIcon id={item} size={32} />
        <h3 className={s.h3}>{name}</h3>
        {sells[0] ? <span className={m.sell}>Cheapest seller {formatGp(sells[0].price)}</span> : null}
        {buys[0] ? <span className={m.buy}>Highest buyer {formatGp(buys[0].price)}</span> : null}
      </div>
      <div className={`${m.actions} ${m.itemLinks}`}>
        <a className={v.a} href={`/market/post?item=${item}&side=sell`}>
          Sell one
        </a>
        <a className={v.a} href={`/market/post?item=${item}&side=buy`}>
          Buy one
        </a>
        <a className={v.a} href={`/shops/items?q=${encodeURIComponent(name)}`}>
          In the shops
        </a>
        <a className={v.a} href={`/drops/items?q=${encodeURIComponent(name)}`}>
          Who drops it
        </a>
        <a className={v.a} href={`/grounditems?q=${encodeURIComponent(name)}`}>
          On the ground
        </a>
      </div>
      {side("Selling, cheapest first", sells, "Nobody is selling.")}
      {side("Buying, highest first", buys, "Nobody is buying.")}
      <p className={v.boardNote}>Trades happen in the game. Check the trade window before you accept.</p>
    </>
  );
}

type PostState = { kind: "editing" } | { kind: "sending" } | { kind: "failed"; error: string } | { kind: "done"; item: number };

/** The offer form: an item by name, a side, how many, how much each, a note. */
function PostForm({ initialItem, initialSide, username }: { initialItem: number | null; initialSide: Side; username: string }) {
  const [item, setItem] = useState(initialItem);
  const [search, setSearch] = useState("");
  const [side, setSide] = useState<Side>(initialSide);
  const [quantity, setQuantity] = useState("1");
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<PostState>({ kind: "editing" });
  const others = useJson(item === null ? null : fresh(`/api/market/offers?item=${item}`), parseOffersBody);
  const otherSide: Side = side === "sell" ? "buy" : "sell";
  const wanted = others.kind === "ok" ? others.data.filter((offer) => offer.side === otherSide) : null;
  // Posting again updates your offer: start from what it says now, note and all.
  const own = others.kind === "ok" ? ownOffer(others.data, username, side) : undefined;
  const [filled, setFilled] = useState<number | null>(null);
  if (own && filled !== own.id) {
    setFilled(own.id);
    setQuantity(String(own.quantity));
    setPrice(String(own.price));
    setNote(own.note);
  }
  const matches = item === null ? searchListable(search, 12) : [];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (state.kind === "sending") return;
    if (item === null) return setState({ kind: "failed", error: marketMessage("bad_item") });
    const q = parseAmount(quantity);
    if (q === null) return setState({ kind: "failed", error: marketMessage("bad_quantity") });
    const p = parseAmount(price);
    if (p === null) return setState({ kind: "failed", error: marketMessage("bad_price") });
    setState({ kind: "sending" });
    const sent = await sendMarket("/api/market/offers", "POST", { side, item, quantity: q, price: p, note });
    setState(sent.ok ? { kind: "done", item } : { kind: "failed", error: sent.error });
  }

  if (state.kind === "done") {
    return (
      <div className={v.state}>
        <p>
          <b>Your offer is up.</b> It lasts seven days; bump it from Your offers to keep it longer.
        </p>
        <div className={m.actions}>
          <a className={v.a} href={marketHref({ item: state.item })}>
            See {itemName(state.item)} on the market
          </a>
          <a className={v.a} href="/market/mine">
            Your offers
          </a>
        </div>
      </div>
    );
  }

  return (
    <form method="post" onSubmit={submit} className={m.form}>
      <span className={s.lbl}>I want to</span>
      <Tabs label="Side" value={side} options={[["sell", "Sell"], ["buy", "Buy"]] as const} onPick={setSide} />

      <label className={s.lbl} htmlFor="pane-market-item">
        Item
      </label>
      {item === null ? (
        <div className={m.picker}>
          <input
            id="pane-market-item"
            className={s.input}
            type="text"
            value={search}
            maxLength={64}
            autoComplete="off"
            placeholder="Type an item's name"
            onChange={(event) => setSearch(event.target.value)}
          />
          {matches.length > 0 ? (
            <ul className={`${s.well} ${m.matches}`}>
              {matches.map((id) => (
                <li key={id}>
                  <button type="button" onClick={() => setItem(id)}>
                    <ItemIcon id={id} size={24} />
                    {itemName(id)}
                  </button>
                </li>
              ))}
            </ul>
          ) : search.trim() !== "" ? (
            <p className={s.dim}>No item you can trade has that name.</p>
          ) : null}
        </div>
      ) : (
        <span className={m.chosen}>
          <ItemIcon id={item} size={24} />
          <b>{itemName(item)}</b>
          <button
            type="button"
            className={s.linkBtn}
            onClick={() => {
              setItem(null);
              setSearch("");
            }}
          >
            Change
          </button>
        </span>
      )}

      <label className={s.lbl} htmlFor="pane-market-quantity">
        Quantity
      </label>
      <input id="pane-market-quantity" className={s.input} type="text" inputMode="numeric" value={quantity} maxLength={16} onChange={(event) => setQuantity(event.target.value)} />

      <label className={s.lbl} htmlFor="pane-market-price">
        Price each
      </label>
      <input id="pane-market-price" className={s.input} type="text" value={price} maxLength={16} placeholder="e.g. 250 or 1.5k" onChange={(event) => setPrice(event.target.value)} />

      <label className={s.lbl} htmlFor="pane-market-note">
        Note
      </label>
      <input
        id="pane-market-note"
        className={s.input}
        type="text"
        value={note}
        maxLength={NOTE_MAX}
        placeholder="Optional, e.g. meet at Draynor bank"
        onChange={(event) => setNote(event.target.value)}
      />

      <span />
      <div>
        {item !== null && wanted !== null ? (
          <p className={s.dim}>
            {wanted.length === 0 ? (
              <>Nobody is {otherSide === "buy" ? "buying" : "selling"} this right now.</>
            ) : (
              <>
                {wanted.length} {wanted.length === 1 ? "player is" : "players are"} {otherSide === "buy" ? "buying" : "selling"} this, best{" "}
                <b>{formatGp(wanted[0].price)}</b>.{" "}
                <a className={v.a} href={marketHref({ item })}>
                  See who
                </a>
              </>
            )}
          </p>
        ) : null}
        {state.kind === "failed" ? (
          <p className={s.err} role="alert">
            {state.error}
          </p>
        ) : null}
        <button type="submit" className={s.btn} disabled={state.kind === "sending"}>
          {state.kind === "sending" ? "Posting…" : "Post offer"}
        </button>
        <p className={s.dim}>{own ? "You already have this offer up: posting updates it." : `If you already have an offer to ${side} this item, this updates it.`}</p>
      </div>
    </form>
  );
}

/** Your offers: live, then expired (renew them), then any staff removed, with why. */
function Mine() {
  const loaded = useJson("/api/market/mine", parseMineBody);
  const [written, setWritten] = useState<MyOffer[] | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  // The offer whose Take down is waiting on a second press, in its own row.
  const [confirming, setConfirming] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mine = written ?? (loaded.kind === "ok" ? loaded.data : null);

  async function send(url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const sent = await sendMarket(url, method, body);
    setBusy(false);
    if (!sent.ok) return setError(sent.error);
    try {
      setWritten(parseMineBody(sent.body));
      setEditing(null);
      setConfirming(null);
    } catch {
      setError(marketMessage("unavailable"));
    }
  }

  if (mine === null) return <BoardStatus>{loaded.kind === "failed" ? marketMessage("unavailable") : "Loading…"}</BoardStatus>;
  if (mine.length === 0)
    return (
      <p className={v.quiet}>
        You have no offers up.{" "}
        <a className={v.a} href="/market/post">
          Post one
        </a>
        .
      </p>
    );

  const groups = [
    [`Live (${mine.filter((o) => o.state === "live").length} of ${MAX_LIVE})`, mine.filter((o) => o.state === "live")],
    ["Expired — renew to put them back", mine.filter((o) => o.state === "expired")],
    ["Removed by staff", mine.filter((o) => o.state === "removed")],
  ] as const;

  return (
    <>
      {error ? (
        <p className={s.err} role="alert">
          {error}
        </p>
      ) : null}
      {groups.map(([title, offers]) =>
        offers.length === 0 ? null : (
          <Fragment key={title}>
            <h3 className={s.h3}>{title}</h3>
            <div className={`${s.well} ${r.scroll}`}>
              <table className={`${s.table} ${r.table}`}>
                <tbody>
                  {offers.map((offer) =>
                    editing === offer.id ? (
                      <EditRow key={offer.id} offer={offer} busy={busy} onCancel={() => setEditing(null)} onSave={(edit) => send(`/api/market/offers/${offer.id}`, "PATCH", edit)} />
                    ) : (
                      <Fragment key={offer.id}>
                        <tr>
                          <td className={r.icon}>
                            <ItemIcon id={offer.item} size={24} />
                          </td>
                          <td className={m.item}>
                            <a className={v.a} href={marketHref({ item: offer.item })}>
                              {itemName(offer.item)}
                            </a>
                            {offer.note ? <div className={m.note}>“{offer.note}”</div> : null}
                            {offer.state === "removed" ? (
                              <div className={s.err}>
                                {offer.staffReason}. You can post it again after {day(freedAt(offer.staffRemovedAt ?? offer.bumpedAt))}.
                              </div>
                            ) : null}
                          </td>
                          <td className={offer.side === "sell" ? m.sell : m.buy}>{offer.side === "sell" ? "Sell" : "Buy"}</td>
                          <td className={s.r}>{offer.quantity.toLocaleString("en-US")}</td>
                          <td className={`${s.r} ${r.price} ${m.price}`}>{formatGp(offer.price)}</td>
                          <td className={`${s.dim} ${r.mid}`}>
                            {offer.state === "live" ? `Until ${day(offer.expiresAt)}` : offer.state === "expired" ? `Gone ${day(deletedAt(offer.bumpedAt))}` : ""}
                          </td>
                          <td>
                            {offer.state === "removed" ? null : (
                              <div className={m.actions}>
                                <button type="button" className={s.linkBtn} disabled={busy} onClick={() => send(`/api/market/offers/${offer.id}/bump`, "POST")}>
                                  {offer.state === "live" ? "Bump" : "Renew"}
                                </button>
                                <button type="button" className={s.linkBtn} disabled={busy} onClick={() => (setEditing(offer.id), setConfirming(null))}>
                                  Edit
                                </button>
                                <button type="button" className={s.linkBtn} disabled={busy} aria-expanded={confirming === offer.id} onClick={() => setConfirming(offer.id)}>
                                  Take down
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                        {/* Take down asks again, in a row of its own under the offer: the kit's buttons, not the browser's dialog. */}
                        {confirming === offer.id ? (
                          <tr className={m.confirmRow}>
                            <td />
                            <td colSpan={6}>
                              <div className={m.confirm} role="group" aria-label="Take it down?">
                                <span>
                                  Take down your offer to {offer.side} {itemName(offer.item)}?
                                </span>
                                <button type="button" className={`${s.btn} ${s.btnRed}`} disabled={busy} onClick={() => void send(`/api/market/offers/${offer.id}`, "DELETE")}>
                                  Take it down
                                </button>
                                <button type="button" className={s.btn} disabled={busy} autoFocus onClick={() => setConfirming(null)}>
                                  Keep it
                                </button>
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </Fragment>
        ),
      )}
    </>
  );
}

function EditRow({ offer, busy, onCancel, onSave }: { offer: MyOffer; busy: boolean; onCancel(): void; onSave(edit: { quantity: number; price: number; note: string }): void }) {
  const [quantity, setQuantity] = useState(String(offer.quantity));
  const [price, setPrice] = useState(String(offer.price));
  const [note, setNote] = useState(offer.note);
  const [error, setError] = useState<string | null>(null);

  function save() {
    const q = parseAmount(quantity);
    if (q === null) return setError(marketMessage("bad_quantity"));
    const p = parseAmount(price);
    if (p === null) return setError(marketMessage("bad_price"));
    onSave({ quantity: q, price: p, note });
  }

  return (
    <tr>
      <td className={r.icon}>
        <ItemIcon id={offer.item} size={24} />
      </td>
      <td colSpan={6}>
        <b>{itemName(offer.item)}</b> <span className={s.dim}>({offer.side === "sell" ? "selling" : "buying"})</span>
        <div className={m.edit}>
          <input className={s.input} type="text" value={quantity} maxLength={16} aria-label="Quantity" onChange={(event) => setQuantity(event.target.value)} />
          <input className={s.input} type="text" value={price} maxLength={16} aria-label="Price each" onChange={(event) => setPrice(event.target.value)} />
          <input className={s.input} type="text" value={note} maxLength={NOTE_MAX} aria-label="Note" placeholder="Note" onChange={(event) => setNote(event.target.value)} />
          <span className={m.actions}>
            <button type="button" className={s.linkBtn} disabled={busy} onClick={save}>
              Save
            </button>
            <button type="button" className={s.linkBtn} disabled={busy} onClick={onCancel}>
              Cancel
            </button>
          </span>
        </div>
        {error ? <p className={s.err}>{error}</p> : null}
      </td>
    </tr>
  );
}

function About() {
  return (
    <div className={r.prose}>
      <p>
        The market is a noticeboard. Players post what they want to buy or sell, how many, and for how much each. It holds no items or coins, and
        nothing changes hands here.
      </p>
      <p>
        Every offer shows who posted it and whether they are in the game now, and on which world. Add them as a friend, send them a message, and meet
        up. The trade happens in the game, through the trade window. <b>Check the trade window before you accept:</b> staff never vouch for a trade.
      </p>
      <p>
        You can have one offer to buy and one to sell for each item, and up to {MAX_LIVE} at once. An offer lasts seven days; bump it to keep it up.
        An expired offer waits 30 days for you to renew it. A noted item and the item itself are one market.
      </p>
      <p>
        Staff can remove an offer; you will see why, and cannot post the same offer again for seven days. A muted player can still post, without a
        note.
      </p>
    </div>
  );
}
