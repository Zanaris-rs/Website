"use client";

import ClueCard from "@/components/clues/ClueCard";
import ClueList from "@/components/clues/ClueList";
import TierCards from "@/components/clues/TierCards";
import TierGuide from "@/components/clues/TierGuide";
import { CLUES, TIERS, TIER_NAMES, clueById, cluesHref, isTier, kindsOf, parseClueFilter, searchClues, type ClueFilter, type TierId } from "@/lib/clues/clues";
import { viewOf } from "@/lib/play/views";

import s from "../Play.module.css";
import { Finder, Heading } from "./Finder";
import type { ViewCtx } from "./NativeView";
import { ViewLinks, useViewTitle } from "./NativeView";
import r from "./Reference.module.css";
import v from "./Views.module.css";

/**
 * Clue scrolls as a tool: the three tiers, one tier's load-out and clues, or
 * one clue, in one pane that moves between them. The clues ship with the app
 * (`lib/clues/clues.json`, the one `/clues` reads), so there is nothing to
 * fetch. Going to a tier or a clue is a step on the pane's back arrow; a
 * search or a kind replaces the address.
 */
export default function CluesView({ ctx }: { ctx: ViewCtx }) {
  const params = Object.fromEntries(new URL(ctx.address, "http://x").searchParams);
  const key = viewOf(ctx.address)?.key ?? null;
  const [tierKey, clueKey] = (key ?? "").split("/");
  const tier: TierId | null = key && isTier(tierKey) ? tierKey : null;
  const clue = clueKey ? clueById(clueKey) : null;
  const filter = parseClueFilter(params);
  // The page's tab: who or what the clue sends you to, else its tier.
  useViewTitle(ctx, clue ? (clue.who ?? clue.thing ?? `${TIER_NAMES[clue.tier]} clue`) : tier ? `${TIER_NAMES[tier]} clues` : null);
  const set = (patch: Partial<ClueFilter>) => ctx.replace(cluesHref(tier, { ...filter, ...patch }));

  return (
    <ViewLinks ctx={ctx}>
      <div className={r.shops}>
        <nav className={`${s.seg} ${r.sections}`} aria-label="Clue tiers">
          <a href="/clues" aria-current={key === null ? "page" : undefined}>
            Tiers
          </a>
          {TIERS.map((t) => (
            <a key={t.tier} href={cluesHref(t.tier)} aria-current={tier === t.tier && !clue ? "page" : undefined}>
              {TIER_NAMES[t.tier]}
            </a>
          ))}
        </nav>
        {clueKey ? (
          clue && clue.tier === tier ? (
            <>
              <p className={v.crumb}>
                <a className={v.a} href={cluesHref(clue.tier)}>
                  {TIER_NAMES[clue.tier]} clues
                </a>{" "}
                › #{clue.id}
              </p>
              <div className={r.guide}>
                <ClueCard clue={clue} link={v.a} />
              </div>
            </>
          ) : (
            <p className={v.quiet}>There is no such clue.</p>
          )
        ) : tier ? (
          <TierPane tier={tier} filter={filter} set={set} />
        ) : (
          <Overview filter={filter} set={set} />
        )}
      </div>
    </ViewLinks>
  );
}

function Overview({ filter, set }: { filter: ClueFilter; set: (patch: Partial<ClueFilter>) => void }) {
  const found = filter.query ? searchClues(null, filter) : [];
  return (
    <>
      <Finder value={filter.query} label="Words from the scroll, a person or a place" on={0} onSearch={(query) => set({ query })} />
      {filter.query ? (
        <>
          <Heading onClear={() => set({ query: "" })}>
            {found.length} {found.length === 1 ? "clue" : "clues"} matching “{filter.query}”
          </Heading>
          {found.length === 0 ? <p className={v.quiet}>No clue matches. Try a few words of the scroll, a person or a place.</p> : <div className={r.guide}><ClueList clues={found} link={v.a} grouped={false} /></div>}
        </>
      ) : (
        <>
          <h3 className={s.h3}>Treasure trails</h3>
          <div className={r.guide}>
            <TierCards link={v.a} />
          </div>
        </>
      )}
      <details className={r.notes}>
        <summary>How this works</summary>
        <p>
          {CLUES.length} clues, every one the trail scripts hand out, each solved from the scripts: where it ends, what it needs, and the nearest teleports there.
          The load-outs use only items this world has.
        </p>
      </details>
    </>
  );
}

function TierPane({ tier, filter, set }: { tier: TierId; filter: ClueFilter; set: (patch: Partial<ClueFilter>) => void }) {
  const t = TIERS.find((x) => x.tier === tier)!;
  const kinds = kindsOf(tier);
  const found = searchClues(tier, filter);
  const listing = filter.kind !== "" || filter.query !== "";
  return (
    <>
      <nav className={`${s.seg} ${r.sections}`} aria-label="Which clues">
        {[{ kind: "" as const, plural: "Load-out", n: 0 }, ...kinds].map((k) => (
          <a
            key={k.kind}
            href={cluesHref(tier, { kind: k.kind })}
            aria-current={filter.kind === k.kind && (k.kind !== "" || filter.query === "") ? "page" : undefined}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              set({ kind: k.kind, query: "" });
            }}
          >
            {k.plural}
            {k.n ? ` ${k.n}` : ""}
          </a>
        ))}
      </nav>
      <Finder value={filter.query} label={`Search the ${TIER_NAMES[tier].toLowerCase()} clues`} on={0} onSearch={(query) => set({ query })} />
      {listing ? (
        <>
          <Heading onClear={filter.query ? () => set({ query: "" }) : null}>
            {found.length} {found.length === 1 ? "clue" : "clues"}
            {filter.query ? ` matching “${filter.query}”` : ""}
          </Heading>
          {found.length === 0 ? <p className={v.quiet}>No clue matches.</p> : <div className={r.guide}><ClueList clues={found} link={v.a} heading="h4" /></div>}
        </>
      ) : (
        <>
          <h3 className={s.h3}>{TIER_NAMES[tier]} clues</h3>
          <div className={r.guide}>
            <TierGuide tier={t} link={v.a} heading="h4" />
          </div>
          <p className={v.quiet}>Pick a kind above to see those clues, or search them.</p>
        </>
      )}
    </>
  );
}
