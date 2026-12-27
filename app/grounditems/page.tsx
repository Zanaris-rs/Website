import type { Metadata } from "next";

import styles from "@/components/ground-items/GroundItems.module.css";
import ItemIcon from "@/components/game/ItemIcon";
import Frame from "@/components/site/Frame";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import {
  AREAS,
  type ItemRow,
  NAMED,
  PAGE_ROWS,
  type Query,
  RULES,
  SPAWNS,
  type Spawn,
  busyRespawn,
  defaultDir,
  filterSpawns,
  formatRespawn,
  itemOf,
  onFreeWorlds,
  parseQuery,
  queryHref,
  rollup,
  sortItems,
  sortSpawns,
} from "@/lib/ground-items/spawns";
import { formatNumber } from "@/lib/hiscores/format";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "Ground Items",
  description:
    "Every item lying on the ground in the Zanaris world: where it is, how fast it comes back, and what it alchs for. Search by item, area, free or members world, and floor.",
};

const ITEM_COUNT = new Set(SPAWNS.map((spawn) => spawn.id)).size;

/**
 * The ground item spawns, searched by a plain GET form, the way the economy's
 * item search and the 2004 site's own forms work: every filter is in the URL,
 * so a search can be shared and the page needs no script.
 *
 * The data is committed (`lib/ground-items/spawns.json`) and read at render.
 * `searchParams` makes the route render per request; the filtering is a pass
 * over twelve hundred rows, which costs nothing worth caching.
 */
export default async function GroundItemsPage({ searchParams }: PageProps<"/grounditems">) {
  const query = parseQuery(await searchParams);
  const matches = filterSpawns(query);

  return (
    <Frame>
      <TitleBox title="Ground Items" links={[{ href: "/worldmap", text: "World Map" }]} />

      <Panel width="min(100%, 760px)">
        <p className={styles.lead}>
          {formatNumber(SPAWNS.length)} items lie on the ground across the {SITE_NAME} world, {formatNumber(ITEM_COUNT)}{" "}
          different kinds. Take one and it comes back where it was.
        </p>
        <SearchForm query={query} />
      </Panel>

      <Panel width="100%" align="left">
        {query.view === "items" ? <ItemList query={query} matches={matches} /> : <SpawnList query={query} matches={matches} />}
      </Panel>

      <Panel width="min(100%, 760px)" align="left">
        <Notes />
      </Panel>
    </Frame>
  );
}

function SearchForm({ query }: { query: Query }) {
  return (
    <form action="/grounditems" className={frame.stone}>
      <div className={styles.search}>
        <label className={styles.field}>
          Item
          <input type="text" name="q" maxLength={64} defaultValue={query.q} autoComplete="off" placeholder="Name or id" />
        </label>
        <label className={`${styles.field} ${styles.area}`}>
          Area
          <select name="area" defaultValue={query.area}>
            <option value="">Anywhere</option>
            {AREAS.map((area) => (
              <option key={area} value={area}>
                {area}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          Worlds
          <select name="world" defaultValue={query.world}>
            <option value="">All worlds</option>
            <option value="free">Free worlds too</option>
            <option value="members">Members only</option>
          </select>
        </label>
        <label className={styles.field}>
          Floor
          <select name="level" defaultValue={query.level === null ? "" : String(query.level)}>
            <option value="">Any</option>
            <option value="0">Ground</option>
            <option value="1">1st floor</option>
            <option value="2">2nd floor</option>
            <option value="3">3rd floor</option>
          </select>
        </label>
        <label className={styles.field}>
          Wilderness
          <select name="wild" defaultValue={query.wild}>
            <option value="">In or out</option>
            <option value="in">In the Wilderness</option>
            <option value="out">Outside it</option>
          </select>
        </label>
        <label className={styles.field}>
          List
          <select name="view" defaultValue={query.view}>
            <option value="spawns">Every spawn</option>
            <option value="items">By item</option>
          </select>
        </label>
        <input className={styles.submit} type="submit" value="Search" />
      </div>
    </form>
  );
}

/** A column heading that sorts by it, or turns the sort round if it already does. */
function SortHead({ query, sort, label, figure }: { query: Query; sort: string; label: string; figure?: boolean }) {
  const current = query.sort === sort;
  const dir = current ? (query.dir === 1 ? -1 : 1) : defaultDir(sort);
  return (
    <th className={figure ? styles.figure : undefined} aria-sort={current ? (query.dir === 1 ? "ascending" : "descending") : undefined}>
      <a href={queryHref(query, { sort, dir, page: 1 })} className={current ? `${frame.link} ${styles.sorted}` : frame.link}>
        {label}
        {current ? (query.dir === 1 ? " ▲" : " ▼") : null}
      </a>
    </th>
  );
}

function Heading({ query, shown, of, noun }: { query: Query; shown: number; of: number; noun: [string, string] }) {
  const filtered = Boolean(query.q || query.area || query.world || query.level !== null || query.wild);
  return (
    <div className={styles.heading}>
      {formatNumber(shown)} {shown === 1 ? noun[0] : noun[1]}
      {filtered ? ` of ${formatNumber(of)}` : ""}
      {query.q ? ` matching “${query.q}”` : ""}
      {query.area ? ` in ${query.area}` : ""}
      {filtered ? (
        <>
          {" "}
          &middot;{" "}
          <a href={queryHref(query, { q: "", area: "", world: "", level: null, wild: "", page: 1 })} className={frame.link}>
            Clear the search
          </a>
        </>
      ) : null}
    </div>
  );
}

function Pager({ query, total }: { query: Query; total: number }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_ROWS));
  if (pages === 1) return null;
  const page = Math.min(query.page, pages);
  return (
    <div className={styles.pager}>
      {page > 1 ? (
        <a href={queryHref(query, { page: page - 1 })} className={frame.link}>
          &laquo; Previous
        </a>
      ) : (
        <span className={styles.muted}>&laquo; Previous</span>
      )}
      <span>
        Page {page} of {pages}
      </span>
      {page < pages ? (
        <a href={queryHref(query, { page: page + 1 })} className={frame.link}>
          Next &raquo;
        </a>
      ) : (
        <span className={styles.muted}>Next &raquo;</span>
      )}
    </div>
  );
}

function pageOf<T>(rows: T[], query: Query): T[] {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_ROWS));
  const page = Math.min(query.page, pages);
  return rows.slice((page - 1) * PAGE_ROWS, page * PAGE_ROWS);
}

const coins = (value: number | null) => (value === null ? <span className={styles.muted}>&ndash;</span> : formatNumber(value));

function Respawn({ ticks, set }: { ticks: number; set: boolean }) {
  return (
    <span title={`${ticks} ticks with nobody online; ${busyRespawn(ticks)} at ${formatNumber(RULES.busyPlayers)} players`}>
      {set ? <b>{formatRespawn(ticks)}</b> : formatRespawn(ticks)}
    </span>
  );
}

function SpawnList({ query, matches }: { query: Query; matches: Spawn[] }) {
  const rows = pageOf(sortSpawns(matches, query.sort, query.dir), query);
  return (
    <>
      <Heading query={query} shown={matches.length} of={SPAWNS.length} noun={["spawn", "spawns"]} />
      {matches.length === 0 ? (
        <p className={styles.muted}>Nothing lies on the ground that matches. Try fewer filters.</p>
      ) : (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.icon} aria-label="Icon" />
                <SortHead query={query} sort="item" label="Item" />
                <SortHead query={query} sort="count" label="Qty" figure />
                <SortHead query={query} sort="area" label="Where" />
                <SortHead query={query} sort="x" label="X" figure />
                <SortHead query={query} sort="z" label="Y" figure />
                <SortHead query={query} sort="level" label="Floor" figure />
                <SortHead query={query} sort="wild" label="Wild" figure />
                <SortHead query={query} sort="respawn" label="Respawn" figure />
                <th>Worlds</th>
                <SortHead query={query} sort="high" label="High" figure />
                <SortHead query={query} sort="low" label="Low" figure />
              </tr>
            </thead>
            <tbody>
              {rows.map((spawn) => {
                const item = itemOf(spawn);
                return (
                  <tr key={`${spawn.x}_${spawn.z}_${spawn.level}_${spawn.id}_${spawn.count}`}>
                    <td className={styles.icon}>
                      <ItemIcon id={spawn.id} />
                    </td>
                    <td>
                      {item.name}
                      {item.note ? <span className={styles.muted}> (noted)</span> : null}
                    </td>
                    <td className={styles.figure}>{formatNumber(spawn.count)}</td>
                    <td title={spawn.dist === null ? NAMED[spawn.area] : `${spawn.dist} tiles from the label on the world map`}>
                      {spawn.area}
                    </td>
                    <td className={styles.figure}>{spawn.x}</td>
                    <td className={styles.figure}>{spawn.z}</td>
                    <td className={styles.figure}>{spawn.level}</td>
                    <td className={styles.figure}>{spawn.wild || <span className={styles.muted}>&ndash;</span>}</td>
                    <td className={styles.figure}>
                      <Respawn ticks={item.respawn} set={item.respawnSet} />
                    </td>
                    <td>{onFreeWorlds(spawn) ? "All" : <span className={styles.muted}>Members</span>}</td>
                    <td className={styles.figure}>{coins(item.high)}</td>
                    <td className={styles.figure}>{coins(item.low)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager query={query} total={matches.length} />
    </>
  );
}

function ItemList({ query, matches }: { query: Query; matches: Spawn[] }) {
  const all: ItemRow[] = sortItems(rollup(matches), query.sort, query.dir);
  const rows = pageOf(all, query);
  return (
    <>
      <Heading query={query} shown={all.length} of={ITEM_COUNT} noun={["item", "items"]} />
      {all.length === 0 ? (
        <p className={styles.muted}>Nothing lies on the ground that matches. Try fewer filters.</p>
      ) : (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.icon} aria-label="Icon" />
                <SortHead query={query} sort="item" label="Item" />
                <SortHead query={query} sort="spawns" label="Spawns" figure />
                <SortHead query={query} sort="total" label="Total qty" figure />
                <SortHead query={query} sort="respawn" label="Respawn" figure />
                <th>Worlds</th>
                <SortHead query={query} sort="cost" label="Value" figure />
                <SortHead query={query} sort="high" label="High" figure />
                <SortHead query={query} sort="low" label="Low" figure />
                <th>Where</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className={styles.icon}>
                    <ItemIcon id={row.id} />
                  </td>
                  <td>
                    <a href={queryHref(query, { q: String(row.id), view: "spawns", sort: "area", dir: 1, page: 1 })} className={frame.link}>
                      {row.item.name}
                    </a>
                    {row.item.note ? <span className={styles.muted}> (noted)</span> : null}
                  </td>
                  <td className={styles.figure}>{formatNumber(row.spawns)}</td>
                  <td className={styles.figure}>{formatNumber(row.total)}</td>
                  <td className={styles.figure}>
                    <Respawn ticks={row.item.respawn} set={row.item.respawnSet} />
                  </td>
                  <td>{row.item.members ? <span className={styles.muted}>Members</span> : "All"}</td>
                  <td className={styles.figure}>{formatNumber(row.item.cost)}</td>
                  <td className={styles.figure}>{coins(row.item.high)}</td>
                  <td className={styles.figure}>{coins(row.item.low)}</td>
                  <td className={styles.where}>
                    {row.areas.map(({ area, spawns }) => (spawns > 1 ? `${area} ×${spawns}` : area)).join("; ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager query={query} total={all.length} />
    </>
  );
}

function Notes() {
  const [highNum, highDen] = RULES.high;
  const [lowNum, lowDen] = RULES.low;
  return (
    <div className={styles.notes}>
      <p>
        <b>Where these come from</b>
        <br />
        Every row is an item the game&rsquo;s map files lay on the ground when the server starts. The list is
        generated from the game&rsquo;s own content and engine, not typed in, and an item in the Members column is
        only there on members worlds. A free world skips it, and also skips any spawn outside the free part of the map.
      </p>
      <p>
        <b>Respawn</b>
        <br />
        Take an item and it returns after the time shown, which is set per item (bold when the item sets its own) and
        is {formatRespawn(RULES.defaultRespawn)} otherwise. The busier the world, the sooner it comes back:
      </p>
      <p className={styles.formula}>
        wait = respawn &times; (4000 &minus; players) &divide; 4000
      </p>
      <p>
        counting players up to {formatNumber(RULES.busyPlayers)}, so a full world waits half as long. A game tick is{" "}
        {RULES.tickMs / 1000} seconds.
      </p>
      <p>
        <b>Alchemy</b>
        <br />
        High alchemy pays {highNum}/{highDen} of an item&rsquo;s value and low alchemy {lowNum}/{lowDen}, rounded down and
        never less than one coin: the High and Low columns. A dash means the spell refuses the item.
      </p>
      <p>
        <b>Where</b>
        <br />
        The nearest town or landmark on the world map; hover over it for the distance in tiles. Underground spawns are named after
        the place above them, which is not always where the way in is. Places the map does not name are named from the
        game&rsquo;s own quests and areas:
      </p>
      <ul className={styles.named}>
        {Object.entries(NAMED).map(([name, why]) => (
          <li key={name}>
            {name} <span className={styles.muted}>&mdash; {why}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
