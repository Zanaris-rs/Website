"use client";

import { ClueGuide, ClueResults, ClueTierGuide, ClueTiers } from "@/components/clues/ClueParts";
import { ALL_CLUES, clueById, cluesHref, searchClues, TIER_NAMES, tierByName, tierHref } from "@/lib/clues/clues";
import { viewOf } from "@/lib/play/views";

import s from "../Play.module.css";
import { Heading, LiveSearch } from "./Finder";
import type { ViewCtx } from "./NativeView";
import { ViewLinks, useViewTitle } from "./NativeView";
import r from "./Reference.module.css";
import v from "./Views.module.css";

/**
 * Clue scrolls as a tool: Find my clue and the three tiers, a tier's load-out
 * and casket, and one clue's answer. The trails ship with the app
 * (`lib/clues/clues.json`, the one `/clues` reads), so there is nothing to
 * fetch. Typing replaces the address; going to a tier or a clue is a step on
 * the pane's back arrow.
 */
export default function CluesView({ ctx }: { ctx: ViewCtx }) {
  const q = new URL(ctx.address, "http://x").searchParams.get("q") ?? "";
  const key = viewOf(ctx.address)?.key ?? null;
  const [tierName, id] = key ? key.split("/") : [];
  const tier = tierName ? tierByName(tierName) : null;
  const clue = tier && id ? clueById(tier.tier, id) : null;
  useViewTitle(ctx, clue ? clue.answer : tier ? `${TIER_NAMES[tier.tier]} clues` : null);

  return (
    <ViewLinks ctx={ctx}>
      <div className={r.shops}>
        {key === null ? (
          <Find q={q} ctx={ctx} />
        ) : !tier || (id && !clue) ? (
          <p className={v.quiet}>There is no such clue.</p>
        ) : clue ? (
          <>
            <p className={v.crumb}>
              <a className={v.a} href="/clues">
                Clue scrolls
              </a>{" "}
              ›{" "}
              <a className={v.a} href={tierHref(tier.tier)}>
                {TIER_NAMES[tier.tier]}
              </a>
            </p>
            <div className={r.guide}>
              <ClueGuide clue={clue} link={v.a} heading="h4" />
            </div>
          </>
        ) : (
          <>
            <p className={v.crumb}>
              <a className={v.a} href="/clues">
                Clue scrolls
              </a>{" "}
              › {TIER_NAMES[tier.tier]}
            </p>
            <h3 className={s.h3}>
              {TIER_NAMES[tier.tier]} clues · {tier.clues.length}
            </h3>
            <div className={r.guide}>
              <ClueTierGuide tier={tier} link={v.a} heading="h4" />
            </div>
          </>
        )}
      </div>
    </ViewLinks>
  );
}

function Find({ q, ctx }: { q: string; ctx: ViewCtx }) {
  const found = searchClues(q);
  return (
    <>
      <h3 className={s.h3}>Find my clue</h3>
      <LiveSearch value={q} label="Words off your scroll: “duke”, “OK CO”, “05 minutes north”" onSearch={(text) => ctx.replace(cluesHref(text))} />
      {q ? (
        <>
          <Heading onClear={() => ctx.replace("/clues")}>
            {found.length === 0 ? "No clue" : found.length === 1 ? "One clue" : `${found.length} clues`} matching “{q}”
          </Heading>
          {found.length === 0 ? (
            <p className={v.quiet}>No clue has those words. Type a few words just as the scroll has them, or the name of someone it sends you to.</p>
          ) : (
            <div className={r.guide}>
              <ClueResults clues={found} link={v.a} />
            </div>
          )}
        </>
      ) : (
        <p className={v.quiet}>Type any words off your scroll, an anagram, a coordinate or a name: every one of the {ALL_CLUES.length} clues is here, with its answer.</p>
      )}
      <div className={r.guide}>
        <ClueTiers link={v.a} heading="h4" />
      </div>
    </>
  );
}
