"use client";

import QuestGuide from "@/components/quests/QuestGuide";
import QuestTable from "@/components/quests/QuestTable";
import { viewOf } from "@/lib/play/views";
import { QUESTS, TOTAL_POINTS, parseQuestFilter, questById, questsHref, searchQuests, type QuestFilter } from "@/lib/quests/quests";

import s from "../Play.module.css";
import { Finder, Heading } from "./Finder";
import type { ViewCtx } from "./NativeView";
import { ViewLinks } from "./NativeView";
import r from "./Reference.module.css";
import v from "./Views.module.css";

/**
 * Quest guides as a tool: the quest list and one quest's guide, in one pane
 * that moves between them. The guides ship with the app
 * (`lib/quests/quests.json`, the one `/quests` reads), so there is nothing to
 * fetch. Going to a quest is a step on the pane's back arrow; a search or a
 * free/members pick replaces the address.
 */
export default function QuestsView({ ctx }: { ctx: ViewCtx }) {
  const params = Object.fromEntries(new URL(ctx.address, "http://x").searchParams);
  const key = viewOf(ctx.address)?.key ?? null;
  const quest = key === null ? null : questById(key);
  const filter = parseQuestFilter(params);
  const set = (patch: Partial<QuestFilter>) => ctx.replace(questsHref({ ...filter, ...patch }));

  return (
    <ViewLinks ctx={ctx}>
      <div className={r.shops}>
        {key === null ? (
          <QuestList filter={filter} set={set} />
        ) : quest ? (
          <>
            <p className={v.crumb}>
              <a className={v.a} href="/quests">
                Every quest
              </a>{" "}
              › {quest.name}
            </p>
            <h3 className={s.h3}>{quest.name}</h3>
            <div className={r.guide}>
              <QuestGuide quest={quest} link={v.a} heading="h4" />
            </div>
          </>
        ) : (
          <p className={v.quiet}>There is no such quest.</p>
        )}
      </div>
    </ViewLinks>
  );
}

function QuestList({ filter, set }: { filter: QuestFilter; set: (patch: Partial<QuestFilter>) => void }) {
  const found = searchQuests(filter);
  return (
    <>
      <nav className={`${s.seg} ${r.sections}`} aria-label="Which quests">
        {(["", "free", "members"] as const).map((show) => (
          <a
            key={show}
            href={questsHref({ ...filter, show })}
            aria-current={filter.show === show ? "page" : undefined}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              set({ show });
            }}
          >
            {show === "" ? "All" : show === "free" ? "Free" : "Members"}
          </a>
        ))}
      </nav>
      <Finder value={filter.query} label="Quest name, place or skill" on={0} onSearch={(query) => set({ query })} />
      <Heading onClear={filter.query ? () => set({ query: "" }) : null}>
        {found.length} {found.length === 1 ? "quest" : "quests"}
        {filter.query ? ` matching “${filter.query}”` : ` · ${TOTAL_POINTS} quest points in all`}
      </Heading>
      {found.length === 0 ? (
        <p className={v.quiet}>No quest matches. Try part of the name, a place or a skill.</p>
      ) : (
        <div className={`${s.well} ${r.scroll}`}>
          <QuestTable quests={found.filter((q) => !q.members)} link={v.a} table={`${s.table} ${r.table}`} caption="Free quests" />
          <QuestTable quests={found.filter((q) => q.members)} link={v.a} table={`${s.table} ${r.table}`} caption="Members’ quests" />
        </div>
      )}
      <details className={r.notes}>
        <summary>How this works</summary>
        <p>
          {QUESTS.length} quests, in the quest tab’s order. Each guide is written from the quest’s own scripts, so it is this world’s quest, step by step.
        </p>
      </details>
    </>
  );
}
