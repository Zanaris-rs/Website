"use client";

import { useEffect, useState } from "react";

import ItemIcon from "@/components/game/ItemIcon";
import frame from "@/components/site/Frame.module.css";
import { itemName } from "@/lib/items/names";
import { searchListable } from "@/lib/market/items";
import { marketMessage } from "@/lib/market/messages";
import { formatGp, marketHref, NOTE_MAX, parseAmount, type Side } from "@/lib/market/rules";

import m from "./Market.module.css";

type Other = { count: number; best: number | null } | null;

type State = { kind: "editing" } | { kind: "sending" } | { kind: "failed"; error: string } | { kind: "done"; item: number };

/**
 * Post an offer: pick an item by name, say buying or selling, how many and
 * for how much each (`250k` and `1.5m` work), and a short note. Before you
 * send it, it shows the other side of that item's market, so you can see
 * who to talk to straight away.
 *
 * Posting again for the same item and side updates your offer: the API
 * answers the same either way.
 */
export default function OfferForm({ initialItem, initialSide }: { initialItem: number | null; initialSide: Side }) {
  const [item, setItem] = useState<number | null>(initialItem);
  const [search, setSearch] = useState("");
  const [side, setSide] = useState<Side>(initialSide);
  const [quantity, setQuantity] = useState("1");
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<State>({ kind: "editing" });
  const [other, setOther] = useState<Other>(null);

  const matches = item === null ? searchListable(search, 12) : [];
  const otherSide: Side = side === "sell" ? "buy" : "sell";

  useEffect(() => {
    if (item === null) return;
    let live = true;
    fetch(`/api/market/offers?item=${item}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { offers?: { side: Side; price: number }[] } | null) => {
        if (!live || !body?.offers) return;
        const wanted = body.offers.filter((offer) => offer.side === otherSide);
        setOther({ count: wanted.length, best: wanted[0]?.price ?? null });
      })
      .catch(() => undefined);
    return () => {
      live = false;
      setOther(null);
    };
  }, [item, otherSide]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (state.kind === "sending") return;
    if (item === null) return setState({ kind: "failed", error: marketMessage("bad_item") });
    const q = parseAmount(quantity);
    if (q === null) return setState({ kind: "failed", error: marketMessage("bad_quantity") });
    const p = parseAmount(price);
    if (p === null) return setState({ kind: "failed", error: marketMessage("bad_price") });

    setState({ kind: "sending" });
    try {
      const response = await fetch("/api/market/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ side, item, quantity: q, price: p, note }),
      });
      if (response.ok) return setState({ kind: "done", item });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setState({ kind: "failed", error: marketMessage(body?.error ?? "unavailable") });
    } catch {
      setState({ kind: "failed", error: marketMessage("unavailable") });
    }
  }

  if (state.kind === "done") {
    return (
      <div className={m.form}>
        <p className={m.success}>
          <b>Your offer is up.</b> It lasts seven days; bump it from Your offers to keep it longer.
        </p>
        <p className={m.success}>
          <a className={frame.link} href={marketHref({ item: state.item })}>
            See {itemName(state.item)} on the market
          </a>
          {" - "}
          <a className={frame.link} href="/market/mine">
            Your offers
          </a>
        </p>
      </div>
    );
  }

  return (
    // method="post": the app's frame loads a GET form's address in place,
    // before React sees the submit. This form never really posts.
    <form className={m.form} method="post" onSubmit={onSubmit}>
      <div className={m.fields}>
        <span>I want to:</span>
        <span className={m.radios}>
          <label>
            <input type="radio" name="side" checked={side === "sell"} onChange={() => setSide("sell")} /> Sell
          </label>
          <label>
            <input type="radio" name="side" checked={side === "buy"} onChange={() => setSide("buy")} /> Buy
          </label>
        </span>

        <label htmlFor="market-item">Item:</label>
        {item === null ? (
          <div className={m.picker}>
            <input
              id="market-item"
              type="text"
              value={search}
              maxLength={64}
              autoComplete="off"
              placeholder="Type an item's name"
              onChange={(event) => setSearch(event.target.value)}
            />
            {matches.length > 0 ? (
              <ul className={m.matches}>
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
              <div className={m.hint}>No item you can trade has that name.</div>
            ) : null}
          </div>
        ) : (
          <span className={m.chosen}>
            <ItemIcon id={item} size={24} />
            <b>{itemName(item)}</b>
            <button
              type="button"
              className={m.small}
              onClick={() => {
                setItem(null);
                setSearch("");
              }}
            >
              Change
            </button>
          </span>
        )}

        <label htmlFor="market-quantity">Quantity:</label>
        <input id="market-quantity" type="text" inputMode="numeric" value={quantity} maxLength={16} onChange={(event) => setQuantity(event.target.value)} />

        <label htmlFor="market-price">Price each:</label>
        <input
          id="market-price"
          type="text"
          value={price}
          maxLength={16}
          placeholder="e.g. 250 or 1.5k"
          onChange={(event) => setPrice(event.target.value)}
        />

        <label htmlFor="market-note">Note:</label>
        <input
          id="market-note"
          type="text"
          value={note}
          maxLength={NOTE_MAX}
          placeholder="Optional, e.g. meet at Draynor bank"
          onChange={(event) => setNote(event.target.value)}
        />
      </div>

      {item !== null && other !== null ? (
        <p className={m.other}>
          {other.count === 0 ? (
            <>Nobody is {otherSide === "buy" ? "buying" : "selling"} this right now.</>
          ) : (
            <>
              {other.count} {other.count === 1 ? "player is" : "players are"} {otherSide === "buy" ? "buying" : "selling"} this, best{" "}
              <b>{formatGp(other.best ?? 0)}</b>.{" "}
              <a className={frame.link} href={marketHref({ item })}>
                See who
              </a>
            </>
          )}
        </p>
      ) : null}

      {state.kind === "failed" ? (
        <p className={m.error} role="alert">
          {state.error}
        </p>
      ) : null}

      <div className={m.actions}>
        <button className={m.submit} type="submit" disabled={state.kind === "sending"}>
          {state.kind === "sending" ? "Posting..." : "Post offer"}
        </button>
      </div>
      <p className={m.hint}>
        If you already have an offer to {side} this item, this updates it. Your name and whether you are in the game are shown with it.
      </p>
    </form>
  );
}
