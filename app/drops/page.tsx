import type { Metadata } from "next";

import drop from "@/components/drops/Drops.module.css";
import DropsSections from "@/components/drops/DropsSections";
import styles from "@/components/public/Public.module.css";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import { MONSTERS, MONSTER_SORTS, dropsHref, firstDir, monsterHref, parseDropFilter, searchMonsters } from "@/lib/drops/drops";
import { formatNumber } from "@/lib/public/format";

export const metadata: Metadata = {
  title: "Drop tables",
  description: "Every monster in Zanaris and what it drops, with the exact chance of each drop, read straight from the game's own death scripts.",
};

const HEADS: { sort: (typeof MONSTER_SORTS)[number]; text: string; figure?: boolean }[] = [
  { sort: "name", text: "Monster" },
  { sort: "level", text: "Level", figure: true },
  { sort: "worth", text: "Kill worth", figure: true },
  { sort: "count", text: "On the map", figure: true },
];

/**
 * `/drops` — every monster with a drop table, and a box to find one.
 *
 * Reads `?q=`, `?sort=` and `?dir=`, so it renders per request; the table is
 * a committed JSON file, so a render is a filter over a few hundred rows.
 */
export default async function DropsPage({ searchParams }: PageProps<"/drops">) {
  const filter = parseDropFilter(await searchParams);
  const monsters = searchMonsters(filter);
  const sortHref = (sort: string) => dropsHref({ ...filter, sort, page: 1, dir: filter.sort === sort ? (filter.dir === 1 ? -1 : 1) : firstDir(sort) });

  return (
    <>
      <DropsSections current="monsters" />

      <Panel>
        <form action="/drops" className={styles.search}>
          <div className={frame.stone}>
            <b>Find a monster</b>
            <br />
            <input type="text" name="q" size={24} maxLength={64} defaultValue={filter.query} autoComplete="off" aria-label="Monster name or level" />
            <br />
            <input className={styles.searchButton} type="submit" value="Search" />
          </div>
        </form>
        {filter.query ? null : (
          <p className={styles.blockNote}>
            {MONSTERS.length} monsters and what each drops, with the exact chance of every drop, worked out from the game’s own scripts.
            To see who drops a thing, <a href="/drops/items" className={frame.link}>find an item</a>.
          </p>
        )}
      </Panel>

      <Panel align="left">
        <div className={styles.blockTitle}>
          {monsters.length === MONSTERS.length
            ? "Every monster with a drop table"
            : monsters.length === 0
              ? `No monster matches “${filter.query}”`
              : `${monsters.length} of ${MONSTERS.length} monsters match “${filter.query}”`}
        </div>
        {monsters.length === 0 ? null : (
          <div className={`${styles.scroll} ${drop.words}`}>
            <table className={styles.table}>
              <thead>
                <tr>
                  {HEADS.map((h) => (
                    <th key={h.sort} className={h.figure ? styles.figure : undefined} aria-sort={filter.sort === h.sort ? (filter.dir === 1 ? "ascending" : "descending") : undefined}>
                      <a href={sortHref(h.sort)} className={frame.link}>
                        {h.text}
                        {filter.sort === h.sort ? (filter.dir === 1 ? " ▲" : " ▼") : null}
                      </a>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {monsters.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <a href={monsterHref(m)} className={frame.link}>
                        {m.name}
                      </a>
                    </td>
                    <td className={styles.figure}>{m.level || "–"}</td>
                    <td className={styles.figure}>{m.worth ? `${formatNumber(m.worth)} gp` : "–"}</td>
                    <td className={styles.figure}>{m.count || "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className={drop.dim}>Kill worth is the average a kill leaves, with each item at its value in coins. Clue scrolls count for nothing.</p>
      </Panel>
    </>
  );
}
