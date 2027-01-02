import type { Metadata } from "next";

import ClueList from "@/components/clues/ClueList";
import TierCards from "@/components/clues/TierCards";
import styles from "@/components/public/Public.module.css";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { CLUES, parseClueFilter, searchClues } from "@/lib/clues/clues";

export const metadata: Metadata = {
  title: "Clue scrolls",
  description: "Every easy, medium and hard clue scroll in Zanaris, solved from the game's own trail scripts, with what to take on each tier: spade, teleports, sextant kit, gear for the wizards.",
};

/**
 * `/clues` — the three tiers with their load-outs at a glance, and a box that
 * finds a clue by its words. Reads `?q=`, so it renders per request; the
 * clues are a committed JSON file, so a search is a filter over 186 rows.
 */
export default async function CluesPage({ searchParams }: PageProps<"/clues">) {
  const filter = parseClueFilter(await searchParams);
  const found = filter.query ? searchClues(null, filter) : [];

  return (
    <>
      <TitleBox title="Clue scrolls" width="min(420px, 100%)" />

      <Panel>
        <form action="/clues" className={styles.search}>
          <div className={frame.stone}>
            <b>Find a clue</b>
            <br />
            <input type="text" name="q" size={24} maxLength={64} defaultValue={filter.query} autoComplete="off" aria-label="Words from the scroll, a person or a place" />
            <br />
            <input className={styles.searchButton} type="submit" value="Search" />
          </div>
        </form>
        <p className={styles.blockNote}>
          Type a few words of the scroll, a person or a place. {CLUES.length} clues, each solved from the trail’s own scripts.
        </p>
      </Panel>

      {filter.query ? (
        <Panel align="left">
          <div className={styles.blockTitle}>{found.length === 0 ? `No clue matches “${filter.query}”` : `${found.length} ${found.length === 1 ? "clue matches" : "clues match"} “${filter.query}”`}</div>
          <ClueList clues={found} link={frame.link} grouped={false} />
        </Panel>
      ) : null}

      <Panel align="left">
        <div className={styles.blockTitle}>The three tiers</div>
        <TierCards link={frame.link} />
      </Panel>
    </>
  );
}
