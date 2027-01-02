import type { Metadata } from "next";
import { notFound } from "next/navigation";

import drop from "@/components/drops/Drops.module.css";
import DropsSections from "@/components/drops/DropsSections";
import ItemIcon from "@/components/game/ItemIcon";
import styles from "@/components/public/Public.module.css";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import { COMBAT_PATH } from "@/lib/calc/query";
import { TABLES, countText, dropIcon, dropName, monsterById, monsterHref, monsterLabel, placeNear, rateText, rateTitle, scriptLink, sections, type Kind } from "@/lib/drops/drops";
import { npcHref } from "@/lib/map/areas";
import { formatNumber } from "@/lib/public/format";

export async function generateMetadata({ params }: PageProps<"/drops/[id]">): Promise<Metadata> {
  const found = monsterById((await params).id);
  if (!found) return { title: "Drop table" };
  const title = `${monsterLabel(found)} drops`;
  const description = `What a ${found.name}${found.level ? ` (level ${found.level})` : ""} drops in Zanaris, with the exact chance of each drop.`;
  return {
    title,
    description,
    // The picture is `opengraph-image.tsx` beside this page; Next adds it.
    openGraph: { title, description },
    alternates: { canonical: monsterHref(found) },
  };
}

/** Where a kind stands, and how many of it. */
function KindLine({ kind, name }: { kind: Kind; name: string }) {
  if (!kind.at) return <>Not placed on the map: it appears during a fight or a quest.</>;
  const place = placeNear(kind.at);
  return (
    <>
      {kind.n} on the map, the most{" "}
      <a href={npcHref(name, kind.at)} title="Everyone of this name, marked on the map" className={frame.link}>
        {place ?? `at ${kind.at[0]}, ${kind.at[1]}`}
      </a>
    </>
  );
}

function KindTables({ kind }: { kind: Kind }) {
  const parts = sections(kind);
  if (parts.length === 0) return <p>It drops nothing.</p>;
  return (
    <>
      {parts.map(({ via, drops, chance }) => (
        <div key={via ?? "own"}>
          <div className={`${styles.blockTitle} ${drop.section}`}>
            {via ? TABLES[via].name : "Its own table"}
            {chance ? (
              <span className={drop.dim} title={rateTitle(chance[0], chance[1])}>
                {" "}
                · {rateText(chance[0], chance[1])} of kills roll here
              </span>
            ) : null}
          </div>
          {via ? <p className={drop.dim}>{TABLES[via].about} The chances below are per kill.</p> : null}
          <div className={`${styles.scroll} ${drop.words}`}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th aria-label="Icon" />
                  <th>Item</th>
                  <th className={styles.figure}>Quantity</th>
                  <th className={styles.figure}>Chance</th>
                </tr>
              </thead>
              <tbody>
                {drops.map((d) => {
                  const icon = dropIcon(d.item);
                  return (
                    <tr key={`${d.item}-${d.lo}-${d.hi}-${d.again}`} className={styles.itemRow}>
                      <td className={styles.icon}>{icon === null ? null : <ItemIcon id={icon} />}</td>
                      <td className={drop.nowrap}>
                        {dropName(d.item)}
                        {d.again ? <span className={drop.dim}> · {d.again === 1 ? "a second pile" : `pile ${d.again + 1}`}</span> : null}
                      </td>
                      <td className={styles.figure}>{countText(d)}</td>
                      <td className={`${styles.figure} ${d.n >= d.d ? drop.always : drop.rate}`} title={rateTitle(d.n, d.d)}>
                        {rateText(d.n, d.d)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </>
  );
}

/**
 * `/drops/<id>` — one monster's drop table, section by section: its own
 * table, a clue scroll's roll, and each shared table it rolls on. The ids are
 * the combat calculator's, so the two link to each other.
 */
export default async function MonsterDropsPage({ params }: PageProps<"/drops/[id]">) {
  const found = monsterById((await params).id);
  if (!found) notFound();
  const [first, ...others] = found.kinds;

  return (
    <>
      <DropsSections title={monsterLabel(found)} />

      <Panel align="left">
        <div className={drop.terms}>
          <span>
            <span className={drop.termValue}>{found.level || "–"}</span>
            <span className={drop.termLabel}>combat level</span>
          </span>
          <span>
            <span className={drop.termValue}>{found.hp}</span>
            <span className={drop.termLabel}>hitpoints</span>
          </span>
          <span>
            <span className={drop.termValue}>{found.worth ? formatNumber(found.worth) : "–"}</span>
            <span className={drop.termLabel}>coins a kill, on average</span>
          </span>
        </div>
        <p className={drop.dim}>
          <KindLine kind={first} name={found.name} />
          {" · "}
          <a href={`${COMBAT_PATH}?npc=${encodeURIComponent(found.id)}`} className={frame.link}>
            fight it in the combat calculator
          </a>
          {first.src ? (
            <>
              {" · "}
              <a href={scriptLink(first.src)} className={frame.link}>
                death script
              </a>
            </>
          ) : null}
        </p>
        <KindTables kind={first} />
      </Panel>

      {others.map((kind, index) => (
        <Panel key={kind.src ?? index} align="left">
          <div className={styles.blockTitle}>Another {found.name} that drops differently</div>
          <p className={drop.dim}>
            It looks and fights the same. <KindLine kind={kind} name={found.name} />
            {kind.src ? (
              <>
                {" · "}
                <a href={scriptLink(kind.src)} className={frame.link}>
                  death script
                </a>
              </>
            ) : null}
          </p>
          <KindTables kind={kind} />
        </Panel>
      ))}

      <Panel align="left">
        <p className={drop.dim}>
          Every chance is worked out from the monster’s own death script, roll by roll, so it is exact rather than counted from kills.
          It is what a member gets who has done no quests, wears nothing special and holds no clue scroll: a drop that waits on a
          quest is not shown. A range of quantities is equally likely to land on any number in it.
        </p>
      </Panel>
    </>
  );
}
