"use client";

/* eslint-disable @next/next/no-img-element -- the game's item icons, at their exact size */

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { formatNumber } from "@/lib/hiscores/format";
import { useEscape } from "@/lib/play/escape";
import type { ItemPeek, MonsterPeek, PeekCard, PeekKind, PlayerPeek } from "@/lib/play/peek";

import p from "./Peek.module.css";

/** Where a card hangs: the link's box on the screen. */
export type PeekRect = { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };

/** What a card is for, and where. */
export type PeekAt = { readonly address: string; readonly rect: PeekRect };

/**
 * The cards read lately, by address; null for an address with none.
 * Hovering the same link again shows it at once. Each keeps as long as the
 * server says it does (an item's prices half a minute, a player a minute, a
 * monster's table till the page is loaded again), and the oldest go first.
 */
const cards = new Map<string, { card: PeekCard | null; read: number }>();
const KEEP_MS: Readonly<Record<PeekKind | "none", number>> = { item: 30_000, player: 60_000, monster: Infinity, none: 60_000 };
const MOST_CARDS = 200;

function cached(address: string): PeekCard | null | undefined {
  const hit = cards.get(address);
  if (!hit) return undefined;
  if (Date.now() - hit.read > KEEP_MS[hit.card?.kind ?? "none"]) {
    cards.delete(address);
    return undefined;
  }
  return hit.card;
}

function keep(address: string, card: PeekCard | null) {
  cards.delete(address);
  cards.set(address, { card, read: Date.now() });
  while (cards.size > MOST_CARDS) cards.delete(cards.keys().next().value!);
}

/** The gap between the link and the card, and the card and the window's edge. */
const GAP = 4;
const EDGE = 8;

/**
 * A peek card: the game's own mouse-over, a few facts about the player,
 * item or monster a link names, in a small stone box beside the link. It
 * takes no pointer and no focus; the link under it still does what it does.
 * Drawn in `container` (the app), over the panes and the Look, under menus.
 */
export default function Peek({ at, container, anchor, onClose }: { at: PeekAt; container: Element; anchor: Element | null; onClose(): void }) {
  const [loaded, setLoaded] = useState<{ address: string; card: PeekCard | null } | null>(null);
  const [kept] = useState(() => cached(at.address));
  const card = loaded?.address === at.address ? loaded.card : kept;
  const box = useRef<HTMLDivElement>(null);
  const id = useId();

  // Escape is the card's only while there is a card to see: a link with none
  // (still coming, or nothing to say) leaves the key to the window under it.
  useEscape(Boolean(card), onClose, { returnFocus: false });

  // The link is described by its card, for a screen reader, while it shows.
  useEffect(() => {
    if (!card || !anchor) return;
    const was = anchor.getAttribute("aria-describedby");
    anchor.setAttribute("aria-describedby", was ? `${was} ${id}` : id);
    return () => {
      if (was === null) anchor.removeAttribute("aria-describedby");
      else anchor.setAttribute("aria-describedby", was);
    };
  }, [card, anchor, id]);

  useEffect(() => {
    if (kept !== undefined) return;
    const address = at.address;
    const abort = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/play/peek?at=${encodeURIComponent(address)}`, { signal: abort.signal });
        // A failed read is tried again next time; "there is none" is kept.
        if (!response.ok && response.status !== 404 && response.status !== 400) return;
        const read = response.ok ? ((await response.json()) as PeekCard) : null;
        keep(address, read);
        setLoaded({ address, card: read });
      } catch {
        // Left before it came, or the network failed: no card.
      }
    })();
    return () => abort.abort();
  }, [at.address, kept]);

  // Under the link, or over it when there is no room below, inside the window.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const below = at.rect.bottom + GAP;
    const top = below + height <= window.innerHeight - EDGE ? below : Math.max(EDGE, at.rect.top - GAP - height);
    const left = Math.max(EDGE, Math.min(at.rect.left, window.innerWidth - EDGE - width));
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
    el.style.visibility = "visible";
  }, [card, at.rect]);

  if (!card) return null;
  return createPortal(
    <div ref={box} id={id} className={`${p.peek} ${p[card.kind]}`} role="tooltip">
      <div className={p.strip}>{card.name}</div>
      {card.kind === "player" ? <Player card={card} /> : card.kind === "item" ? <Item card={card} /> : <Monster card={card} />}
    </div>,
    container,
  );
}

function Player({ card }: { card: PlayerPeek }) {
  return (
    <div className={p.body}>
      {card.title ? <p className={p.title}>{card.title}</p> : null}
      <dl className={p.facts}>
        <dt>Combat</dt>
        <dd>{card.combat}</dd>
        <dt>Total level</dt>
        <dd>{card.total === null ? <span className={p.faint}>not ranked</span> : formatNumber(card.total)}</dd>
        {card.clan ? (
          <>
            <dt>Clan</dt>
            <dd>
              {card.clan.name} <span className={p.faint}>({card.clan.rank})</span>
            </dd>
          </>
        ) : null}
      </dl>
    </div>
  );
}

const offers = (n: number) => `${n} ${n === 1 ? "offer" : "offers"}`;

function Item({ card }: { card: ItemPeek }) {
  const { market } = card;
  return (
    <div className={`${p.body} ${p.withIcon}`}>
      {card.icon ? <img className={p.icon} src={card.icon} alt="" width={32} height={32} /> : null}
      <dl className={p.facts}>
        {market === null ? null : market.sell === null && market.buy === null ? (
          <>
            <dt>Market</dt>
            <dd className={p.faint}>no offers up</dd>
          </>
        ) : (
          <>
            {market.sell ? (
              <>
                <dt>Selling</dt>
                <dd>
                  {formatNumber(market.sell.price)} gp <span className={p.faint}>({offers(market.sell.offers)})</span>
                </dd>
              </>
            ) : null}
            {market.buy ? (
              <>
                <dt>Buying</dt>
                <dd>
                  {formatNumber(market.buy.price)} gp <span className={p.faint}>({offers(market.buy.offers)})</span>
                </dd>
              </>
            ) : null}
          </>
        )}
        <dt>Shops</dt>
        <dd>{card.shops ? `${card.shops} ${card.shops === 1 ? "shop" : "shops"}` : <span className={p.faint}>none</span>}</dd>
        <dt>Dropped by</dt>
        <dd>{card.droppers ? `${card.droppers} ${card.droppers === 1 ? "monster" : "monsters"}` : <span className={p.faint}>none</span>}</dd>
      </dl>
    </div>
  );
}

function Monster({ card }: { card: MonsterPeek }) {
  return (
    <div className={p.body}>
      <dl className={p.facts}>
        <dt>Combat</dt>
        <dd>{card.level || <span className={p.faint}>–</span>}</dd>
        <dt>Hitpoints</dt>
        <dd>{card.hp}</dd>
        {card.near ? (
          <>
            <dt>Found</dt>
            <dd>{card.near}</dd>
          </>
        ) : null}
      </dl>
      {card.drops.length ? (
        <ul className={p.drops}>
          {card.drops.map((drop, i) => (
            <li key={`${i}:${drop.name}`}>
              {drop.icon ? <img src={drop.icon} alt="" width={32} height={32} /> : <span className={p.noIcon} />}
              <span className={p.dropName}>{drop.name}</span>
              <span className={p.rate}>{drop.rate}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
