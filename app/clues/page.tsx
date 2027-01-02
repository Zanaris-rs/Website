import type { Metadata } from "next";

import { ClueResults, ClueTiers } from "@/components/clues/ClueParts";
import styles from "@/components/public/Public.module.css";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { ALL_CLUES, searchClues } from "@/lib/clues/clues";

export const metadata: Metadata = {
  title: "Clue scrolls",
  description: "Every treasure trail clue in Zanaris with its answer, read from the game's own scripts: find yours from its words, see what to bring and what the casket holds.",
};

/**
 * `/clues` — Find my clue, then the three tiers. Reads `?q=`, so it renders
 * per request; the trails are a committed JSON file, so a render is a search
 * over a couple of hundred clues.
 */
export default async function CluesPage({ searchParams }: PageProps<"/clues">) {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw ?? "").slice(0, 64).trim();
  const found = q ? searchClues(q) : [];

  return (
    <>
      <TitleBox title="Clue scrolls" width="min(420px, 100%)" />

      <Panel>
        <form action="/clues" className={styles.search}>
          <div className={frame.stone}>
            <b>Find my clue</b>
            <br />
            <input type="text" name="q" size={28} maxLength={64} defaultValue={q} autoComplete="off" aria-label="Words off your scroll" />
            <br />
            <input className={styles.searchButton} type="submit" value="Search" />
          </div>
        </form>
        <p className={styles.blockNote}>Type any words off your scroll, an anagram, a coordinate or a name. All {ALL_CLUES.length} clues are here, each with its answer.</p>
      </Panel>

      {q ? (
        <Panel align="left">
          <div className={styles.blockTitle}>{found.length === 0 ? `No clue has the words “${q}”` : `${found.length} ${found.length === 1 ? "clue" : "clues"} matching “${q}”`}</div>
          {found.length ? <ClueResults clues={found} link={frame.link} /> : null}
        </Panel>
      ) : null}

      <Panel align="left">
        <ClueTiers link={frame.link} heading="h2" />
      </Panel>
    </>
  );
}
