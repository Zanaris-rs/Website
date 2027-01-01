import type { Metadata } from "next";

import drop from "@/components/drops/Drops.module.css";
import DropsSections from "@/components/drops/DropsSections";
import ItemIcon from "@/components/game/ItemIcon";
import styles from "@/components/public/Public.module.css";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import { ITEM_SORTS, TABLES, countText, dropIcon, dropsHref, firstDir, monsterHref, parseDropFilter, rateText, rateTitle, searchSources } from "@/lib/drops/drops";

export const metadata: Metadata = {
  title: "Who drops it",
  description: "Find an item and every monster in Zanaris that drops it, most likely first, with the exact chance from the game's own scripts.",
};

const HEADS: { sort: (typeof ITEM_SORTS)[number]; text: string; figure?: boolean }[] = [
  { sort: "item", text: "Item" },
  { sort: "monster", text: "Monster" },
  { sort: "level", text: "Level", figure: true },
  { sort: "rate", text: "Chance", figure: true },
];

/** `/drops/items` — who drops an item, most likely first. */
export default async function DropItemsPage({ searchParams }: PageProps<"/drops/items">) {
  const filter = parseDropFilter(await searchParams, ITEM_SORTS);
  const rows = searchSources(filter);
  const sortHref = (sort: string) => dropsHref({ ...filter, sort, page: 1, dir: filter.sort === sort ? (filter.dir === 1 ? -1 : 1) : firstDir(sort) }, "/drops/items");

  return (
    <>
      <DropsSections current="items" />

      <Panel>
        <form action="/drops/items" className={styles.search}>
          <div className={frame.stone}>
            <b>Who drops it?</b>
            <br />
            <input type="text" name="q" size={24} maxLength={64} defaultValue={filter.query} autoComplete="off" aria-label="Item name or ID" />
            <br />
            <input className={styles.searchButton} type="submit" value="Search" />
          </div>
        </form>
      </Panel>

      {filter.query ? (
        <Panel align="left">
          <div className={styles.blockTitle}>{rows.length === 0 ? `Nothing drops “${filter.query}”` : `${rows.length} ${rows.length === 1 ? "drop" : "drops"} matching “${filter.query}”`}</div>
          {rows.length === 0 ? (
            <p>
              Try part of the name. A shop may sell it: <a href={`/shops/items?q=${encodeURIComponent(filter.query)}`} className={frame.link}>look in the shops</a>.
            </p>
          ) : (
            <div className={`${styles.scroll} ${drop.words}`}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th aria-label="Icon" />
                    {HEADS.map((h) => (
                      <th key={h.sort} className={h.figure ? styles.figure : undefined}>
                        <a href={sortHref(h.sort)} className={frame.link}>
                          {h.text}
                          {filter.sort === h.sort ? (filter.dir === 1 ? " ▲" : " ▼") : null}
                        </a>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const icon = dropIcon(row.item);
                    return (
                      <tr key={`${row.monster.id}-${row.item}`} className={styles.itemRow}>
                        <td className={styles.icon}>{icon === null ? null : <ItemIcon id={icon} />}</td>
                        <td className={drop.nowrap}>
                          {row.name} <span className={drop.dim}>× {countText(row)}</span>
                          {row.via && row.via !== "tertiary" ? <span className={drop.dim}> · {TABLES[row.via].name.toLowerCase()}</span> : null}
                        </td>
                        <td>
                          <a href={monsterHref(row.monster)} className={frame.link}>
                            {row.monster.name}
                          </a>
                        </td>
                        <td className={styles.figure}>{row.monster.level || "–"}</td>
                        <td className={`${styles.figure} ${row.n >= row.d ? drop.always : drop.rate}`} title={rateTitle(row.n, row.d)}>
                          {rateText(row.n, row.d)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      ) : null}
    </>
  );
}
