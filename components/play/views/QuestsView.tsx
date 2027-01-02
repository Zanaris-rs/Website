"use client";

import QuestGuide from "@/components/quests/QuestGuide";
import QuestStory from "@/components/quests/QuestStory";
import QuestTable from "@/components/quests/QuestTable";
import { useQuestText } from "@/components/quests/useQuestText";
import { viewOf } from "@/lib/play/views";
import { QUESTS, TOTAL_POINTS, parseQuestFilter, questById, questHref, questsHref, searchQuests, type Quest, type QuestFilter } from "@/lib/quests/quests";

import s from "../Play.module.css";
import { Finder, Heading } from "./Finder";
import type { ViewCtx } from "./NativeView";
import { ViewLinks, useViewTitle } from "./NativeView";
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
  const reading = key?.endsWith("/story") ?? false;
  const quest = key === null ? null : questById(reading ? key.slice(0, -"/story".length) : key);
  const filter = parseQuestFilter(params);
  useViewTitle(ctx, quest ? (reading ? `${quest.name}: the story` : quest.name) : null);
  const set = (patch: Partial<QuestFilter>) => ctx.replace(questsHref({ ...filter, ...patch }));

  return (
    <ViewLinks ctx={ctx}>
      <div className={r.shops}>
        {key === null ? (
          <QuestList filter={filter} set={set} />
        ) : quest && reading ? (
          <StoryPane quest={quest} />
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

/** The story in the pane: fetched, since the stories are too big to ship with the guides. */
function StoryPane({ quest }: { quest: Quest }) {
  const text = useQuestText(quest.id, Boolean(quest.story));
  return (
    <>
      <nav className={`${s.seg} ${r.sections}`} aria-label="Quests">
        <a href="/quests">Every quest</a>
        <a href={questHref(quest)}>The guide</a>
      </nav>
      <h3 className={s.h3}>{text?.story?.title ?? quest.name}</h3>
      {!quest.story ? (
        <p className={v.quiet}>This quest has no story yet.</p>
      ) : text === undefined ? (
        <p className={v.quiet}>Loading the story…</p>
      ) : !text?.story ? (
        <p className={v.quiet}>The story could not be loaded.</p>
      ) : (
        <QuestStory quest={quest} story={text.story} link={v.a} heading="h4" />
      )}
    </>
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
