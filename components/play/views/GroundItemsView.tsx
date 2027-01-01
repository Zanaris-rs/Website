"use client";

import ItemIcon from "@/components/game/ItemIcon";
import {
  AREAS,
  NAMED,
  RULES,
  busyRespawn,
  defaultDir,
  filterSpawns,
  formatRespawn,
  itemOf,
  onFreeWorlds,
  parseQuery,
  queryHref,
  sortSpawns,
  type Query,
} from "@/lib/ground-items/spawns";
import { formatNumber } from "@/lib/hiscores/format";
import { spawnHref } from "@/lib/map/areas";

import s from "../Play.module.css";
import { Choice, Finder, Heading, pageOf, Pager, SortHead } from "./Finder";
import ItemName from "./ItemName";
import type { ViewCtx } from "./NativeView";
import { ViewLinks } from "./NativeView";
import r from "./Reference.module.css";
import v from "./Views.module.css";

/**
 * Ground items as a tool: every spawn the map files lay down, searched in the
 * pane. The data ships with the app (`lib/ground-items/spawns.json`, the
 * same table `/grounditems` reads), so a search is a filter over twelve
 * hundred rows in the browser, with nothing to fetch.
 *
 * The address is the whole state, as on the website page, so a search can be
 * copied and shared. Changing a filter, a sort or a page puts the new address
 * in place (`ctx.replace`) rather than stepping the pane's back arrow.
 */
export default function GroundItemsView({ ctx }: { ctx: ViewCtx }) {
  const query = parseQuery(Object.fromEntries(new URL(ctx.address, "http://x").searchParams));
  const set = (patch: Partial<Query>) => ctx.replace(queryHref(query, { page: 1, ...patch }));
  const matches = filterSpawns(query);

  return (
    <ViewLinks ctx={ctx} className={`${v.view} ${v.full}`}>
      <Filters query={query} set={set} />
      <SpawnList query={query} matches={matches} set={set} />
      <Notes />
    </ViewLinks>
  );
}

type Patch = (patch: Partial<Query>) => void;

const FLOORS = [["", "Any floor"], ["0", "Ground"], ["1", "1st floor"], ["2", "2nd floor"], ["3", "3rd floor"]] as const;
const WORLDS = [["", "All worlds"], ["free", "On free worlds"], ["members", "Members only"]] as const;
const WILD = [["", "In or out"], ["in", "In the Wilderness"], ["out", "Outside it"]] as const;
const PLACES = [["", "Anywhere"], ...AREAS.map((area) => [area, area] as const)] as const;

function Filters({ query, set }: { query: Query; set: Patch }) {
  const on = [query.area, query.world, query.level === null ? "" : "floor", query.wild].filter(Boolean).length;
  return (
    <Finder value={query.q} label="Item name or ID" on={on} onSearch={(q) => set({ q })}>
      <Choice label="Where" value={query.area} options={PLACES} onPick={(area) => set({ area })} />
      <Choice label="Worlds" value={query.world} options={WORLDS} onPick={(world) => set({ world })} />
      <Choice label="Floor" value={query.level === null ? "" : (String(query.level) as "0")} options={FLOORS} onPick={(level) => set({ level: level === "" ? null : Number(level) })} />
      <Choice label="Wilderness" value={query.wild} options={WILD} onPick={(wild) => set({ wild })} />
    </Finder>
  );
}

/** The filters in words, since they may be out of sight. */
function inWords(query: Query): string {
  return [
    query.q ? `matching “${query.q}”` : "",
    query.area ? `in ${query.area}` : "",
    query.world === "free" ? "on free worlds" : query.world === "members" ? "on members worlds only" : "",
    query.level === null ? "" : query.level === 0 ? "on the ground floor" : `on floor ${query.level}`,
    query.wild === "in" ? "in the Wilderness" : query.wild === "out" ? "outside the Wilderness" : "",
  ]
    .filter(Boolean)
    .join(", ");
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
  const rows = pageOf(sortSpawns(matches, query.sort, query.dir), query.page);
  const words = inWords(query);
  const head = (sort: string, label: string, right = false, className = "") => <SortHead by={query} sort={sort} label={label} right={right} className={className} first={defaultDir(sort)} set={set} />;
  return (
    <>
      <Heading onClear={words ? () => set({ q: "", area: "", world: "", level: null, wild: "" }) : null}>
        {formatNumber(matches.length)} {matches.length === 1 ? "spawn" : "spawns"}
        {words ? ` ${words}` : " on the ground"}
      </Heading>
      {matches.length === 0 ? (
        <p className={v.quiet}>Nothing lies on the ground that matches. Try fewer filters.</p>
      ) : (
        <div className={`${s.well} ${r.scroll}`}>
          <table className={`${s.table} ${r.table}`}>
            <thead>
              <tr>
                <th aria-label="Icon" />
                {head("item", "Item")}
                {head("count", "Qty", true, r.mid)}
                {head("area", "Where")}
                {head("x", "X", true, r.wide)}
                {head("z", "Y", true, r.wide)}
                {head("level", "Floor", true, r.low)}
                {head("wild", "Wild", true, r.low)}
                {head("respawn", "Respawn", true, r.slim)}
                <th className={r.mid}>Worlds</th>
                {head("high", "High", true, r.low)}
                {head("low", "Low", true, r.low)}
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
                      <ItemName id={spawn.id}>{item.name}</ItemName>
                      {item.note ? <span className={s.dim}> (noted)</span> : null}
                    </td>
                    <td className={`${s.r} ${r.mid}`}>{formatNumber(spawn.count)}</td>
                    <td className={r.name} title={spawn.dist === null ? NAMED[spawn.area] : `${spawn.dist} tiles from the label on the world map`}>
                      <a className={v.a} href={spawnHref(spawn, item.name)}>
                        {spawn.area}
                      </a>
                    </td>
                    <td className={`${s.r} ${r.wide}`}>{spawn.x}</td>
                    <td className={`${s.r} ${r.wide}`}>{spawn.z}</td>
                    <td className={`${s.r} ${r.low}`}>{spawn.level}</td>
                    <td className={`${s.r} ${r.low}`}>{spawn.wild || <span className={s.faint}>–</span>}</td>
                    <td className={`${s.r} ${r.slim}`}>
                      <Respawn ticks={item.respawn} own={item.respawnSet} />
                    </td>
                    <td className={r.mid}>{onFreeWorlds(spawn) ? "All" : <span className={s.dim}>Members</span>}</td>
                    <td className={`${s.r} ${r.low}`}>{coins(item.high)}</td>
                    <td className={`${s.r} ${r.low}`}>{coins(item.low)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={query.page} total={matches.length} onPage={(page) => set({ page })} />
    </>
  );
}

function Notes() {
  const [highNum, highDen] = RULES.high;
  const [lowNum, lowDen] = RULES.low;
  return (
    <details className={r.notes}>
      <summary>How this works</summary>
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
