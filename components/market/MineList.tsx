"use client";

import { Fragment, useState } from "react";

import ItemIcon from "@/components/game/ItemIcon";
import styles from "@/components/public/Public.module.css";
import frame from "@/components/site/Frame.module.css";
import { itemName } from "@/lib/items/names";
import { marketMessage } from "@/lib/market/messages";
import type { MyOffer } from "@/lib/market/queries";
import {
  deletedAt,
  formatGp,
  freedAt,
  marketHref,
  NOTE_MAX,
  parseAmount,
} from "@/lib/market/rules";

import m from "./Market.module.css";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/**
 * Your offers, live first, then expired (renew within thirty days), then
 * any staff removed, with the reason. Every change goes to the API, which
 * answers with the whole list as it now is.
 */
export default function MineList({ initial }: { initial: MyOffer[] }) {
  const [mine, setMine] = useState(initial);
  const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(url: string, method: string, body?: unknown) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(url, {
        method,
        headers:
          body === undefined
            ? undefined
            : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const answer = (await response.json().catch(() => null)) as {
        mine?: MyOffer[];
        error?: string;
      } | null;
      if (response.ok && answer?.mine) {
        setMine(answer.mine);
        setEditing(null);
      } else {
        setError(marketMessage(answer?.error ?? "unavailable"));
      }
    } catch {
      setError(marketMessage("unavailable"));
    } finally {
      setBusy(false);
    }
  }

  const live = mine.filter((offer) => offer.state === "live");
  const expired = mine.filter((offer) => offer.state === "expired");
  const removed = mine.filter((offer) => offer.state === "removed");

  if (mine.length === 0) {
    return (
      <p>
        You have no offers up.{" "}
        <a className={frame.link} href="/market/post">
          Post one
        </a>
        .
      </p>
    );
  }

  const rows = (offers: MyOffer[]) =>
    offers.map((offer) =>
      editing === offer.id ? (
        <EditRow
          key={offer.id}
          offer={offer}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSave={(edit) =>
            send(`/api/market/offers/${offer.id}`, "PATCH", edit)
          }
        />
      ) : (
        <Fragment key={offer.id}>
          <tr className={styles.itemRow}>
            <td className={styles.icon}>
              <ItemIcon id={offer.item} />
            </td>
            <td>
              <a className={frame.link} href={marketHref({ item: offer.item })}>
                {itemName(offer.item)}
              </a>
              {offer.note ? (
                <div className={m.note}>&ldquo;{offer.note}&rdquo;</div>
              ) : null}
            </td>
            <td className={offer.side === "sell" ? m.sell : m.buy}>
              {offer.side === "sell" ? "Sell" : "Buy"}
            </td>
            <td className={styles.figure}>
              {offer.quantity.toLocaleString("en-US")}
            </td>
            <td className={styles.figure}>{formatGp(offer.price)}</td>
            <td className={styles.when}>
              {offer.state === "live"
                ? `Until ${day(offer.expiresAt)}`
                : offer.state === "expired"
                  ? `Gone ${day(deletedAt(offer.bumpedAt))}`
                  : ""}
            </td>
            <td className={styles.when}>
              {offer.state === "live" ? (
                <button
                  type="button"
                  className={m.small}
                  disabled={busy}
                  onClick={() =>
                    send(`/api/market/offers/${offer.id}/bump`, "POST")
                  }
                >
                  Bump
                </button>
              ) : null}
              {offer.state === "expired" ? (
                <button
                  type="button"
                  className={m.small}
                  disabled={busy}
                  onClick={() =>
                    send(`/api/market/offers/${offer.id}/bump`, "POST")
                  }
                >
                  Renew
                </button>
              ) : null}
              {offer.state !== "removed" ? (
                <>
                  <button
                    type="button"
                    className={m.small}
                    disabled={busy}
                    onClick={() => setEditing(offer.id)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className={m.small}
                    disabled={busy}
                    onClick={() =>
                      send(`/api/market/offers/${offer.id}`, "DELETE")
                    }
                  >
                    Take down
                  </button>
                </>
              ) : null}
            </td>
          </tr>
          {offer.state === "removed" ? (
            <tr>
              <td />
              <td colSpan={6} className={m.error}>
                Removed by staff: {offer.staffReason}. You can post it again
                after {day(freedAt(offer.staffRemovedAt ?? offer.bumpedAt))}.
              </td>
            </tr>
          ) : null}
        </Fragment>
      ),
    );

  const section = (title: string, offers: MyOffer[]) =>
    offers.length === 0 ? null : (
      <>
        <tr>
          <th colSpan={7} className={styles.blockTitle}>
            {title}
          </th>
        </tr>
        {rows(offers)}
      </>
    );

  return (
    <>
      {error ? (
        <p className={m.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.scroll}>
        <table className={styles.table}>
          <tbody>
            {section(`Live (${live.length} of 20)`, live)}
            {section("Expired — renew to put them back", expired)}
            {section("Removed by staff", removed)}
          </tbody>
        </table>
      </div>
    </>
  );
}

function EditRow({
  offer,
  busy,
  onCancel,
  onSave,
}: {
  offer: MyOffer;
  busy: boolean;
  onCancel(): void;
  onSave(edit: { quantity: number; price: number; note: string }): void;
}) {
  const [quantity, setQuantity] = useState(String(offer.quantity));
  const [price, setPrice] = useState(String(offer.price));
  const [note, setNote] = useState(offer.note);
  const [error, setError] = useState<string | null>(null);

  function save() {
    const q = parseAmount(quantity);
    const p = parseAmount(price);
    if (q === null) return setError(marketMessage("bad_quantity"));
    if (p === null) return setError(marketMessage("bad_price"));
    onSave({ quantity: q, price: p, note });
  }

  return (
    <tr className={`${styles.itemRow} ${m.editRow}`}>
      <td className={styles.icon}>
        <ItemIcon id={offer.item} />
      </td>
      <td colSpan={6}>
        <b>{itemName(offer.item)}</b> (
        {offer.side === "sell" ? "selling" : "buying"})
        <br />
        Qty{" "}
        <input
          type="text"
          value={quantity}
          maxLength={16}
          onChange={(event) => setQuantity(event.target.value)}
          aria-label="Quantity"
        />{" "}
        at{" "}
        <input
          type="text"
          value={price}
          maxLength={16}
          onChange={(event) => setPrice(event.target.value)}
          aria-label="Price each"
        />{" "}
        each
        <br />
        Note{" "}
        <input
          className={m.noteInput}
          type="text"
          value={note}
          maxLength={NOTE_MAX}
          onChange={(event) => setNote(event.target.value)}
          aria-label="Note"
        />
        <br />
        <button
          type="button"
          className={m.small}
          disabled={busy}
          onClick={save}
        >
          Save
        </button>
        <button
          type="button"
          className={m.small}
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </button>
        {error ? <span className={m.error}> {error}</span> : null}
      </td>
    </tr>
  );
}
