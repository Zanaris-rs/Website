"use client";

import { useState } from "react";

import ItemIcon from "@/components/game/ItemIcon";
import {
  AREAS,
  NAMED,
  PAGE_ROWS,
  RULES,
  SPAWNS,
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
  type Query,
} from "@/lib/ground-items/spawns";
import { formatNumber } from "@/lib/hiscores/format";
import { spawnHref } from "@/lib/map/areas";

import s from "../Play.module.css";
import type { ViewCtx } from "./NativeView";
import { ViewLinks } from "./NativeView";
import r from "./Reference.module.css";
import v from "./Views.module.css";

const ITEM_COUNT = new Set(SPAWNS.map((spawn) => spawn.id)).size;

/**
 * Ground items as a tool: every spawn the map files lay down, searched in the
 * pane. The data ships with the app (`lib/ground-items/spawns.json`, the
 * same table `/grounditems` reads), so a search is a filter over twelve
 * hundred rows in the browser, with nothing to fetch.
 *
 * The address is the whole state, as on the website page, so a search can be
 * copied and shared. Changing a filter, a sort or a page puts the new address
 * in place (`ctx.replace`) rather than stepping the pane's back arrow; opening
 * an item's spawns from the item list is a step, so back returns to the list.
 */
export default function GroundItemsView({ ctx }: { ctx: ViewCtx }) {
  const query = parseQuery(Object.fromEntries(new URL(ctx.address, "http://x").searchParams));
  const set = (patch: Partial<Query>) => ctx.replace(queryHref(query, { page: 1, ...patch }));
  const matches = filterSpawns(query);

  return (
    <ViewLinks key={ctx.address} ctx={ctx}>
      <Filters query={query} set={set} />
      {query.view === "items" ? <ItemList query={query} matches={matches} set={set} /> : <SpawnList query={query} matches={matches} set={set} />}
      <Notes />
    </ViewLinks>
  );
}

type Patch = (patch: Partial<Query>) => void;

function Filters({ query, set }: { query: Query; set: Patch }) {
  // The box is typed into freely and searched on Enter; the address only
  // changes then, so typing never steps anything.
  const [text, setText] = useState(query.q);
  return (
    <div className={r.filters}>
      <form
        className={v.boardSearch}
        onSubmit={(e) => {
          e.preventDefault();
          set({ q: text.trim().slice(0, 64) });
        }}
      >
        <input
          className={s.input}
          type="search"
          value={text}
          maxLength={64}
          onChange={(e) => setText(e.target.value)}
          placeholder="Item name or id"
          aria-label="Item name or id"
          autoComplete="off"
        />
        <button type="submit" className={s.btn}>
          Search
        </button>
      </form>
      <select className={`${s.input} ${r.select}`} aria-label="Area" value={query.area} onChange={(e) => set({ area: e.target.value })}>
        <option value="">Anywhere</option>
        {AREAS.map((area) => (
          <option key={area} value={area}>
            {area}
          </option>
        ))}
      </select>
      <select className={`${s.input} ${r.select}`} aria-label="Worlds" value={query.world} onChange={(e) => set({ world: e.target.value as Query["world"] })}>
        <option value="">All worlds</option>
        <option value="free">On free worlds</option>
        <option value="members">Members only</option>
      </select>
      <select
        className={`${s.input} ${r.select}`}
        aria-label="Floor"
        value={query.level === null ? "" : String(query.level)}
        onChange={(e) => set({ level: e.target.value === "" ? null : Number(e.target.value) })}
      >
        <option value="">Any floor</option>
        <option value="0">Ground</option>
        <option value="1">1st floor</option>
        <option value="2">2nd floor</option>
        <option value="3">3rd floor</option>
      </select>
      <select className={`${s.input} ${r.select}`} aria-label="Wilderness" value={query.wild} onChange={(e) => set({ wild: e.target.value as Query["wild"] })}>
        <option value="">Wilderness or not</option>
        <option value="in">In the Wilderness</option>
        <option value="out">Outside it</option>
      </select>
      <div className={s.seg} role="tablist" aria-label="List">
        {(
          [
            ["spawns", "Every spawn"],
            ["items", "By item"],
          ] as const
        ).map(([view, label]) => (
          <button
            key={view}
            type="button"
            role="tab"
            aria-selected={query.view === view}
            onClick={() => {
              if (query.view !== view) set({ view, sort: view === "items" ? "spawns" : "item", dir: defaultDir(view === "items" ? "spawns" : "item") });
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function SortHead({ query, sort, label, right, set }: { query: Query; sort: string; label: string; right?: boolean; set: Patch }) {
  const current = query.sort === sort;
  const dir = current ? (query.dir === 1 ? -1 : 1) : defaultDir(sort);
  return (
    <th className={right ? s.r : undefined} aria-sort={current ? (query.dir === 1 ? "ascending" : "descending") : undefined}>
      <button type="button" className={`${r.sort} ${current ? r.sorted : ""}`} onClick={() => set({ sort, dir })}>
        {label}
        {current ? (query.dir === 1 ? " ▲" : " ▼") : null}
      </button>
    </th>
  );
}

function Heading({ query, shown, of, noun, set }: { query: Query; shown: number; of: number; noun: [string, string]; set: Patch }) {
  const filtered = Boolean(query.q || query.area || query.world || query.level !== null || query.wild);
  return (
    <p className={r.heading}>
      {formatNumber(shown)} {shown === 1 ? noun[0] : noun[1]}
      {filtered ? ` of ${formatNumber(of)}` : ""}
      {query.q ? ` matching “${query.q}”` : ""}
      {query.area ? ` in ${query.area}` : ""}
      {filtered ? (
        <>
          {" · "}
          <button type="button" className={s.linkBtn} onClick={() => set({ q: "", area: "", world: "", level: null, wild: "" })}>
            Clear
          </button>
        </>
      ) : null}
    </p>
  );
}

function Pager({ query, total, set }: { query: Query; total: number; set: Patch }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_ROWS));
  if (pages === 1) return null;
  const page = Math.min(query.page, pages);
  return (
    <div className={r.pager}>
      <button type="button" className={s.btn} disabled={page <= 1} onClick={() => set({ page: page - 1 })}>
        Previous
      </button>
      <span className={s.dim}>
        Page {page} of {pages}
      </span>
      <button type="button" className={s.btn} disabled={page >= pages} onClick={() => set({ page: page + 1 })}>
        Next
      </button>
    </div>
  );
}

function pageOf<T>(rows: T[], query: Query): T[] {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_ROWS));
  const page = Math.min(query.page, pages);
  return rows.slice((page - 1) * PAGE_ROWS, page * PAGE_ROWS);
}

const coins = (value: number | null) => (value === null ? <span className={s.faint}>–</span> : formatNumber(value));

function Respawn({ ticks, own }: { ticks: number; own: boolean }) {
  return (
    <span title={`${ticks} ticks with nobody online; ${busyRespawn(ticks)} at ${formatNumber(RULES.busyPlayers)} players`}>
      {own ? <b>{formatRespawn(ticks)}</b> : formatRespawn(ticks)}
    </span>
  );
}

function SpawnList({ query, matches, set }: { query: Query; matches: ReturnType<typeof filterSpawns>; set: Patch }) {
  const rows = pageOf(sortSpawns(matches, query.sort, query.dir), query);
  return (
    <>
      <Heading query={query} shown={matches.length} of={SPAWNS.length} noun={["spawn", "spawns"]} set={set} />
      {matches.length === 0 ? (
        <p className={v.quiet}>Nothing lies on the ground that matches. Try fewer filters.</p>
      ) : (
        <div className={`${s.well} ${r.scroll}`}>
          <table className={`${s.table} ${r.table}`}>
            <thead>
              <tr>
                <th aria-label="Icon" />
                <SortHead query={query} sort="item" label="Item" set={set} />
                <SortHead query={query} sort="count" label="Qty" right set={set} />
                <SortHead query={query} sort="area" label="Where" set={set} />
                <SortHead query={query} sort="x" label="X" right set={set} />
                <SortHead query={query} sort="z" label="Y" right set={set} />
                <SortHead query={query} sort="level" label="Floor" right set={set} />
                <SortHead query={query} sort="wild" label="Wild" right set={set} />
                <SortHead query={query} sort="respawn" label="Respawn" right set={set} />
                <th>Worlds</th>
                <SortHead query={query} sort="high" label="High" right set={set} />
                <SortHead query={query} sort="low" label="Low" right set={set} />
              </tr>
            </thead>
            <tbody>
              {rows.map((spawn) => {
                const item = itemOf(spawn);
                return (
                  <tr key={`${spawn.x}_${spawn.z}_${spawn.level}_${spawn.id}_${spawn.count}`}>
                    <td className={r.icon}>
                      <ItemIcon id={spawn.id} size={24} />
                    </td>
                    <td className={r.name}>
                      {item.name}
                      {item.note ? <span className={s.dim}> (noted)</span> : null}
                    </td>
                    <td className={s.r}>{formatNumber(spawn.count)}</td>
                    <td className={r.name} title={spawn.dist === null ? NAMED[spawn.area] : `${spawn.dist} tiles from the label on the world map`}>
                      <a className={v.a} href={spawnHref(spawn)}>
                        {spawn.area}
                      </a>
                    </td>
                    <td className={s.r}>{spawn.x}</td>
                    <td className={s.r}>{spawn.z}</td>
                    <td className={s.r}>{spawn.level}</td>
                    <td className={s.r}>{spawn.wild || <span className={s.faint}>–</span>}</td>
                    <td className={s.r}>
                      <Respawn ticks={item.respawn} own={item.respawnSet} />
                    </td>
                    <td>{onFreeWorlds(spawn) ? "All" : <span className={s.dim}>Members</span>}</td>
                    <td className={s.r}>{coins(item.high)}</td>
                    <td className={s.r}>{coins(item.low)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager query={query} total={matches.length} set={set} />
    </>
  );
}

function ItemList({ query, matches, set }: { query: Query; matches: ReturnType<typeof filterSpawns>; set: Patch }) {
  const all = sortItems(rollup(matches), query.sort, query.dir);
  const rows = pageOf(all, query);
  return (
    <>
      <Heading query={query} shown={all.length} of={ITEM_COUNT} noun={["item", "items"]} set={set} />
      {all.length === 0 ? (
        <p className={v.quiet}>Nothing lies on the ground that matches. Try fewer filters.</p>
      ) : (
        <div className={`${s.well} ${r.scroll}`}>
          <table className={`${s.table} ${r.table}`}>
            <thead>
              <tr>
                <th aria-label="Icon" />
                <SortHead query={query} sort="item" label="Item" set={set} />
                <SortHead query={query} sort="spawns" label="Spawns" right set={set} />
                <SortHead query={query} sort="total" label="Total" right set={set} />
                <SortHead query={query} sort="respawn" label="Respawn" right set={set} />
                <th>Worlds</th>
                <SortHead query={query} sort="cost" label="Value" right set={set} />
                <SortHead query={query} sort="high" label="High" right set={set} />
                <SortHead query={query} sort="low" label="Low" right set={set} />
                <th>Where</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className={r.icon}>
                    <ItemIcon id={row.id} size={24} />
                  </td>
                  <td className={r.name}>
                    {/* A step, not a change of filter: back returns to this list. */}
                    <a className={v.a} href={queryHref(query, { q: String(row.id), view: "spawns", sort: "area", dir: 1, page: 1 })}>
                      {row.item.name}
                    </a>
                    {row.item.note ? <span className={s.dim}> (noted)</span> : null}
                  </td>
                  <td className={s.r}>{formatNumber(row.spawns)}</td>
                  <td className={s.r}>{formatNumber(row.total)}</td>
                  <td className={s.r}>
                    <Respawn ticks={row.item.respawn} own={row.item.respawnSet} />
                  </td>
                  <td>{row.item.members ? <span className={s.dim}>Members</span> : "All"}</td>
                  <td className={s.r}>{formatNumber(row.item.cost)}</td>
                  <td className={s.r}>{coins(row.item.high)}</td>
                  <td className={s.r}>{coins(row.item.low)}</td>
                  <td className={r.where}>{row.areas.map(({ area, spawns }) => (spawns > 1 ? `${area} ×${spawns}` : area)).join("; ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager query={query} total={all.length} set={set} />
    </>
  );
}

function Notes() {
  const [highNum, highDen] = RULES.high;
  const [lowNum, lowDen] = RULES.low;
  return (
    <details className={r.notes}>
      <summary>How this list works</summary>
      <p>
        Every row is an item the game’s map files lay on the ground when the server starts, generated from the game’s own content
        and engine. A members item is only there on members worlds, and a free world also skips any spawn outside the free part of
        the map.
      </p>
      <p>
        <b>Respawn.</b> Take an item and it comes back after the time shown: set per item (bold when the item sets its own),{" "}
        {formatRespawn(RULES.defaultRespawn)} otherwise. A busier world waits less: respawn × (4000 − players) ÷ 4000, counting
        players up to {formatNumber(RULES.busyPlayers)}. A tick is {RULES.tickMs / 1000} seconds.
      </p>
      <p>
        <b>Alchemy.</b> High alchemy pays {highNum}/{highDen} of an item’s value and low alchemy {lowNum}/{lowDen}, rounded down
        and never under one coin. A dash means the spell refuses the item.
      </p>
      <p>
        <b>Where.</b> The nearest town or landmark on the world map; point at it for the distance in tiles. Underground spawns are
        named after the place above them. Places the map doesn’t name:
      </p>
      <ul>
        {Object.entries(NAMED).map(([name, why]) => (
          <li key={name}>
            {name} <span className={s.dim}>— {why}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
