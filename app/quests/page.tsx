import type { Metadata } from "next";

import styles from "@/components/public/Public.module.css";
import QuestTable from "@/components/quests/QuestTable";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { QUESTS, TOTAL_POINTS, parseQuestFilter, questsHref, searchQuests } from "@/lib/quests/quests";

export const metadata: Metadata = {
  title: "Quest guides",
  description: "A step-by-step guide to every quest in Zanaris, written from the game's own quest scripts: where each starts, what it needs and what it gives.",
};

const SHOWS = [
  { show: "", text: "All" },
  { show: "free", text: "Free" },
  { show: "members", text: "Members" },
] as const;

/**
 * `/quests` — every quest in the quest tab's order, free then members, with a
 * box to find one. Reads `?q=` and `?show=`, so it renders per request; the
 * guides are a committed JSON file, so a render is a filter over 68 rows.
 */
export default async function QuestsPage({ searchParams }: PageProps<"/quests">) {
  const filter = parseQuestFilter(await searchParams);
  const found = searchQuests(filter);
  const free = found.filter((q) => !q.members);
  const members = found.filter((q) => q.members);

  return (
    <>
      <TitleBox title="Quest guides" width="min(420px, 100%)" />

      <Panel>
        <form action="/quests" className={styles.search}>
          <div className={frame.stone}>
            <b>Find a quest</b>
            <br />
            <input type="text" name="q" size={24} maxLength={64} defaultValue={filter.query} autoComplete="off" aria-label="Quest name, place or skill" />
            {filter.show ? <input type="hidden" name="show" value={filter.show} /> : null}
            <br />
            <input className={styles.searchButton} type="submit" value="Search" />
          </div>
        </form>
        <p className={styles.blockNote}>
          {SHOWS.map((s, i) => (
            <span key={s.show}>
              {i ? " - " : ""}
              {filter.show === s.show ? (
                <b>{s.text}</b>
              ) : (
                <a href={questsHref({ ...filter, show: s.show })} className={frame.link}>
                  {s.text}
                </a>
              )}
            </span>
          ))}
          <br />
          {QUESTS.length} quests and {TOTAL_POINTS} quest points, each guide written from the quest’s own scripts.
        </p>
      </Panel>

      <Panel align="left">
        <div className={styles.blockTitle}>{found.length === QUESTS.length ? "Every quest" : found.length === 0 ? `No quest matches “${filter.query}”` : `${found.length} of ${QUESTS.length} quests`}</div>
        <div className={styles.scroll}>
          <QuestTable quests={free} link={frame.link} table={styles.table} caption="Free quests" />
          {free.length && members.length ? <br /> : null}
          <QuestTable quests={members} link={frame.link} table={styles.table} caption="Members’ quests" />
        </div>
      </Panel>
    </>
  );
}
