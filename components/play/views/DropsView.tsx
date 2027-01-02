"use client";

import ItemIcon from "@/components/game/ItemIcon";
import { COMBAT_PATH } from "@/lib/calc/query";
import {
  ITEM_SORTS,
  MONSTERS,
  MONSTER_SORTS,
  TABLES,
  countText,
  dropIcon,
  dropName,
  dropsHref,
  monsterById,
  monsterHref,
  monsterLabel,
  parseDropFilter,
  placeNear,
  rateText,
  rateTitle,
  scriptLink,
  searchMonsters,
  searchSources,
  sections,
  type DropFilter,
  type DropList,
  type Kind,
  type Monster,
} from "@/lib/drops/drops";
import { formatNumber } from "@/lib/hiscores/format";
import { npcHref } from "@/lib/map/areas";
import { viewOf } from "@/lib/play/views";

import s from "../Play.module.css";
import { Finder, Heading, pageOf, Pager, SortHead } from "./Finder";
import ItemName from "./ItemName";
import type { ViewCtx } from "./NativeView";
import { ViewLinks, useViewTitle } from "./NativeView";
import r from "./Reference.module.css";
import v from "./Views.module.css";

/**
 * Drop tables as a tool: every monster, who drops an item, and one monster's
 * table, in one pane that moves between them. The table ships with the app
 * (`lib/drops/drops.json`, the one `/drops` reads), so there is nothing to
 * fetch.
 *
 * The address is the whole state. Going to a monster or a list is a step on
 * the pane's back arrow; a search, a sort or a page replaces the address.
 */
export default function DropsView({ ctx }: { ctx: ViewCtx }) {
  const params = Object.fromEntries(new URL(ctx.address, "http://x").searchParams);
  const key = viewOf(ctx.address)?.key ?? null;
  const list: DropList | null = key === "items" ? "/drops/items" : key === null ? "/drops" : null;
  const monster = list === null && key !== null ? monsterById(key) : null;
  useViewTitle(ctx, monster?.name ?? null);
  const filter = parseDropFilter(params, list === "/drops/items" ? ITEM_SORTS : MONSTER_SORTS);
  // The box's words carry over between the lists; a sort is each list's own.
  const other = (path: DropList) => dropsHref({ query: filter.query, sort: (path === "/drops" ? MONSTER_SORTS : ITEM_SORTS)[0], dir: path === "/drops" ? 1 : -1, page: 1 }, path);

  return (
    <ViewLinks ctx={ctx}>
      <div className={r.shops}>
        <nav className={`${s.seg} ${r.sections}`} aria-label="Drop tables">
          <a href={other("/drops")} aria-current={list === "/drops" ? "page" : undefined}>
            Every monster
          </a>
          <a href={other("/drops/items")} aria-current={list === "/drops/items" ? "page" : undefined}>
            Find an item
          </a>
        </nav>
        {list === "/drops" ? (
          <MonsterList filter={filter} set={(patch) => ctx.replace(dropsHref({ ...filter, page: 1, ...patch }, "/drops"))} />
        ) : list === "/drops/items" ? (
          <SourceList filter={filter} set={(patch) => ctx.replace(dropsHref({ ...filter, page: 1, ...patch }, "/drops/items"))} />
        ) : monster ? (
          <MonsterPage monster={monster} />
        ) : (
          <p className={v.quiet}>There is no such monster.</p>
        )}
        <Notes />
      </div>
    </ViewLinks>
  );
}

type ListProps = { filter: DropFilter; set: (patch: Partial<DropFilter>) => void };

function MonsterList({ filter, set }: ListProps) {
  const monsters = searchMonsters(filter);
  const head = (sort: (typeof MONSTER_SORTS)[number], label: string, right = false, className = "") => (
    <SortHead by={filter} sort={sort} label={label} right={right} className={className} first={sort === "worth" || sort === "count" ? -1 : 1} set={set} />
  );
  return (
    <>
      <Finder value={filter.query} label="Monster name or level" on={0} onSearch={(query) => set({ query })} />
      <Heading onClear={filter.query ? () => set({ query: "" }) : null}>
        {monsters.length} {monsters.length === 1 ? "monster" : "monsters"}
        {filter.query ? ` matching “${filter.query}”` : " with a drop table"}
      </Heading>
      {monsters.length === 0 ? (
        <p className={v.quiet}>No monster matches. Try part of the name.</p>
      ) : (
        <div className={`${s.well} ${r.scroll}`}>
          <table className={`${s.table} ${r.table}`}>
            <thead>
              <tr>
                {head("name", "Monster")}
                {head("level", "Level", true)}
                {head("worth", "Kill worth", true, r.mid)}
                {head("count", "On the map", true, r.low)}
              </tr>
            </thead>
            <tbody>
              {pageOf(monsters, filter.page).map((m) => (
                <tr key={m.id}>
                  <td className={r.name}>
                    <a className={v.a} href={monsterHref(m)}>
                      {m.name}
                    </a>
                  </td>
                  <td className={s.r}>{m.level || <span className={s.faint}>–</span>}</td>
                  <td className={`${s.r} ${r.mid}`}>{m.worth ? `${formatNumber(m.worth)} gp` : <span className={s.faint}>–</span>}</td>
                  <td className={`${s.r} ${r.low}`}>{m.count || <span className={s.faint}>–</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={filter.page} total={monsters.length} onPage={(page) => set({ page })} />
      <p className={v.boardNote}>Kill worth is the average a kill leaves, each item at its value in coins.</p>
    </>
  );
}

function SourceList({ filter, set }: ListProps) {
  const rows = searchSources(filter);
  const head = (sort: (typeof ITEM_SORTS)[number], label: string, right = false, className = "") => (
    <SortHead by={filter} sort={sort} label={label} right={right} className={className} first={sort === "rate" ? -1 : 1} set={set} />
  );
  return (
    <>
      <Finder value={filter.query} label="Item name or ID" on={0} onSearch={(query) => set({ query })} />
      {filter.query.length < 2 && !/^\d+$/.test(filter.query) ? (
        <p className={v.quiet}>Type an item’s name to see every monster that drops it, most likely first.</p>
      ) : (
        <>
          <Heading onClear={() => set({ query: "" })}>
            {rows.length} {rows.length === 1 ? "drop" : "drops"} matching “{filter.query}”
          </Heading>
          {rows.length === 0 ? (
            <p className={v.quiet}>
              No monster drops that. A shop may sell it:{" "}
              <a className={v.a} href={`/shops/items?q=${encodeURIComponent(filter.query)}`}>
                look in the shops
              </a>
              .
            </p>
          ) : (
            <div className={`${s.well} ${r.scroll}`}>
              <table className={`${s.table} ${r.table}`}>
                <thead>
                  <tr>
                    <th aria-label="Icon" />
                    {head("item", "Item")}
                    {head("monster", "Monster")}
                    {head("level", "Level", true, r.low)}
                    {head("rate", "Chance", true)}
                  </tr>
                </thead>
                <tbody>
                  {pageOf(rows, filter.page).map((row) => {
                    const icon = dropIcon(row.item);
                    return (
                      <tr key={`${row.monster.id}-${row.item}`}>
                        <td className={r.icon}>{icon === null ? null : <ItemIcon id={icon} size={24} />}</td>
                        <td className={r.name}>
                          <ItemName id={typeof row.item === "number" ? row.item : null}>{row.name}</ItemName> <span className={s.dim}>× {countText(row)}</span>
                        </td>
                        <td className={r.name}>
                          <a className={v.a} href={monsterHref(row.monster)}>
                            {row.monster.name}
                          </a>
                        </td>
                        <td className={`${s.r} ${r.low}`}>{row.monster.level || <span className={s.faint}>–</span>}</td>
                        <td className={`${s.r} ${row.n >= row.d ? r.always : r.rate}`} title={rateTitle(row.n, row.d)}>
                          {rateText(row.n, row.d)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pager page={filter.page} total={rows.length} onPage={(page) => set({ page })} />
        </>
      )}
    </>
  );
}

function KindLine({ kind, name }: { kind: Kind; name: string }) {
  if (!kind.at) return <>Not placed on the map: it appears during a fight or a quest.</>;
  const place = placeNear(kind.at);
  return (
    <>
      {kind.n} on the map, the most{" "}
      <a className={v.a} href={npcHref(name, kind.at)} title="Everyone of this name, marked on the map">
        {place ?? `at ${kind.at[0]}, ${kind.at[1]}`}
      </a>
    </>
  );
}

function Source({ kind }: { kind: Kind }) {
  return kind.src ? (
    <>
      {" · "}
      <a className={v.a} href={scriptLink(kind.src)} title={kind.src.replace(/^scripts\//, "")}>
        death script
      </a>
    </>
  ) : null;
}

function KindTables({ kind }: { kind: Kind }) {
  const parts = sections(kind);
  if (parts.length === 0) return <p className={v.quiet}>It drops nothing.</p>;
  return (
    <>
      {parts.map(({ via, drops, chance }) => (
        <section key={via ?? "own"} className={r.dropSection}>
          <h4 className={r.dropHead}>
            {via ? TABLES[via].name : "Its own table"}
            {chance ? (
              <span className={s.dim} title={rateTitle(chance[0], chance[1])}>
                {" "}
                · {rateText(chance[0], chance[1])} of kills roll here
              </span>
            ) : null}
          </h4>
          {via ? <p className={v.boardNote}>{TABLES[via].about} Chances are per kill.</p> : null}
          <div className={`${s.well} ${r.scroll}`}>
            <table className={`${s.table} ${r.table}`}>
              <thead>
                <tr>
                  <th aria-label="Icon" />
                  <th>Item</th>
                  <th className={s.r}>Qty</th>
                  <th className={s.r}>Chance</th>
                </tr>
              </thead>
              <tbody>
                {drops.map((d) => {
                  const icon = dropIcon(d.item);
                  return (
                    <tr key={`${d.item}-${d.lo}-${d.hi}-${d.again}`}>
                      <td className={r.icon}>{icon === null ? null : <ItemIcon id={icon} size={24} />}</td>
                      <td className={r.name}>
                        <ItemName id={typeof d.item === "number" ? d.item : null}>{dropName(d.item)}</ItemName>
                        {d.again ? <span className={s.dim}> · {d.again === 1 ? "a second pile" : `pile ${d.again + 1}`}</span> : null}
                      </td>
                      <td className={s.r}>{countText(d)}</td>
                      <td className={`${s.r} ${d.n >= d.d ? r.always : r.rate}`} title={rateTitle(d.n, d.d)}>
                        {rateText(d.n, d.d)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}

function MonsterPage({ monster }: { monster: Monster }) {
  const [first, ...others] = monster.kinds;
  return (
    <>
      <h3 className={s.h3}>{monsterLabel(monster)}</h3>
      <div className={r.terms}>
        <span title="Combat level">
          <b>{monster.level || "–"}</b> combat
        </span>
        <span title="Hitpoints">
          <b>{monster.hp}</b> HP
        </span>
        <span title="Coins a kill, on average">
          <b>{monster.worth ? formatNumber(monster.worth) : "–"}</b> gp a kill
        </span>
      </div>
      <p className={r.para}>
        <KindLine kind={first} name={monster.name} />
        {" · "}
        <a className={v.a} href={`${COMBAT_PATH}?npc=${encodeURIComponent(monster.id)}`}>
          fight it in the combat calculator
        </a>
        <Source kind={first} />
      </p>
      <KindTables kind={first} />
      {others.map((kind, index) => (
        <section key={kind.src ?? index} className={r.dropKind}>
          <h3 className={s.h3}>Another {monster.name} that drops differently</h3>
          <p className={r.para}>
            It looks and fights the same. <KindLine kind={kind} name={monster.name} />
            <Source kind={kind} />
          </p>
          <KindTables kind={kind} />
        </section>
      ))}
    </>
  );
}

function Notes() {
  return (
    <details className={r.notes}>
      <summary>How this works</summary>
      <p>
        Every chance is worked out from the monster’s own death script in the game’s content, roll by roll, so it is exact rather
        than counted from kills: {MONSTERS.length} monsters in all. Point at a chance for the exact fraction.
      </p>
      <p>
        <b>Who it is for.</b> A member who has done no quests, wears nothing special and holds no clue scroll. A drop that waits on a
        quest is not shown, and a clue scroll never drops on a free world or while you hold one.
      </p>
      <p>
        <b>Shared tables.</b> Many monsters roll on the same herb, gem and rare drop tables. Each shows how often a kill rolls there,
        and the chance of each item in it per kill, the roll onto the table included.
      </p>
      <p>
        <b>Quantities.</b> A range is equally likely to land on any number in it. Kill worth prices each item at its value in coins,
        clue scrolls at nothing, as the combat calculator does.
      </p>
    </details>
  );
}
