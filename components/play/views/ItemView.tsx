"use client";

import { useEffect, useState } from "react";

import ItemIcon from "@/components/game/ItemIcon";
import w from "@/components/items/Items.module.css";
import ItemWays, { ItemHits } from "@/components/items/ItemWays";
import { itemsHref } from "@/lib/items/href";
import type { ItemHit, ItemReading } from "@/lib/items/sources";
import { viewOf, type ViewResponse } from "@/lib/play/views";

import s from "../Play.module.css";
import { Finder, Heading } from "./Finder";
import NativeView, { type ViewCtx, ViewLinks } from "./NativeView";
import r from "./Reference.module.css";
import v from "./Views.module.css";

/**
 * Items as a place: one item and every way to get it, or the search for one.
 * The shop, drop and spawn tables stay on the server (`lib/items/sources.ts`)
 * and the pane is sent one item's answer, through the same data path as the
 * Square. Going to an item is a step on the pane's back arrow; typing in the
 * search replaces the address.
 */
export default function ItemView({ ctx }: { ctx: ViewCtx }) {
  if (viewOf(ctx.address)?.key === null) return <ItemSearch ctx={ctx} />;
  return <NativeView ctx={ctx} render={({ view }) => (view.kind === "item" && view.page === "item" ? <ItemPage item={view.item} ctx={ctx} /> : null)} />;
}

function ItemPage({ item, ctx }: { item: ItemReading; ctx: ViewCtx }) {
  const here = new URL(ctx.address, "http://x").pathname;
  // A slug with other words, or a note's id, finds the item: the pane then shows its own address.
  useEffect(() => {
    if (here !== `/items/${item.slug}`) ctx.replace(`/items/${item.slug}`);
  }, [item.slug, here, ctx]);

  return (
    <div className={r.shops}>
      <p className={v.crumb}>
        <a className={v.a} href="/items">
          Find an item
        </a>{" "}
        › {item.name}
      </p>
      <div className={w.title}>
        <ItemIcon id={item.id} size={32} alt="" />
        <h3 className={s.h3}>{item.name}</h3>
      </div>
      <ItemWays item={item} link={v.a} table={s.table} box={s.well} heading="h4" />
    </div>
  );
}

type Found = { q: string; hits: ItemHit[] } | { q: string; failed: true };

/**
 * The search, drawn here rather than through `NativeView`: that one shows
 * "Loading…" for every new address, which would take the box away between
 * two letters. The answers asked for last are kept until the next arrive.
 */
function ItemSearch({ ctx }: { ctx: ViewCtx }) {
  const q = new URL(ctx.address, "http://x").searchParams.get("q")?.trim() ?? "";
  const [found, setFound] = useState<Found | null>(null);

  useEffect(() => {
    let live = true;
    const wait = window.setTimeout(async () => {
      let next: Found;
      try {
        const response = await fetch(`/api/play/view?at=${encodeURIComponent(itemsHref(q))}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const { view } = (await response.json()) as ViewResponse;
        next = view.kind === "item" && view.page === "search" ? { q, hits: view.hits } : { q, failed: true };
      } catch {
        next = { q, failed: true };
      }
      if (live) setFound(next);
    }, 150);
    return () => {
      live = false;
      window.clearTimeout(wait);
    };
  }, [q]);

  const hits = found && "hits" in found ? found.hits : [];
  return (
    <ViewLinks ctx={ctx}>
      <div className={r.shops}>
        <Finder value={q} label="Item name or ID" on={0} onSearch={(text) => ctx.replace(itemsHref(text))} />
        {found && "hits" in found && found.q && hits.length ? (
          <Heading onClear={() => ctx.replace(itemsHref())}>
            {hits.length} {hits.length === 1 ? "item" : "items"} matching “{found.q}”
          </Heading>
        ) : null}
        <div className={`${s.well} ${r.scroll}`}>
          {found === null ? (
            <p className={v.quiet}>Loading…</p>
          ) : "failed" in found ? (
            <p className={v.quiet}>Unavailable right now. Try again shortly.</p>
          ) : (
            <ItemHits hits={hits} q={found.q} link={v.a} />
          )}
        </div>
      </div>
    </ViewLinks>
  );
}
