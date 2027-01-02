"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import SkillIcon from "@/components/game/SkillIcon";
import { statOfCategory } from "@/lib/skills/icons";
import ItemIcon from "@/components/game/ItemIcon";
import { actionsFor, actionsLeft, chosenActions, type Action } from "@/lib/calc/actions";
import { COMBAT_STATS, levelForXp, MAX_LEVEL, MAX_XP, xpForLevel, type Stats } from "@/lib/calc/levels";
import { combatHref, parseXp, SKILLS, xpHref, type XpQuery } from "@/lib/calc/query";
import { chosenPrey, isFighting, kitFor, preyFor, type FightingSkill, type Prey } from "@/lib/calc/training";
import { mapHref } from "@/lib/map/areas";

import s from "../Play.module.css";
import { Choice, Finder, Heading, SortHead, Tabs } from "../views/Finder";
import ItemName from "../views/ItemName";
import type { ViewCtx } from "../views/NativeView";
import { ViewLinks } from "../views/NativeView";
import r from "../views/Reference.module.css";
import v from "../views/Views.module.css";
import c from "./Calc.module.css";
import { count, fromTenths, LevelsFrom, NumberBox } from "./parts";
import { useLevels } from "./useLevels";

const WAYS = [["spells", "Spells"], ["monsters", "Monsters"]] as const;
const WORLDS = [["", "All worlds"], ["free", "Free worlds"], ["members", "Members only"]] as const;
const LEVELS = [["", "Any level"], ["1", "Up to mine"]] as const;

/**
 * How many of anything reach a level. Your own XP is there from the start
 * when you are signed in, for whichever skill is chosen; the address holds
 * the skill, the goal, and an XP that was typed over it.
 */
export default function XpCalcView({ ctx }: { ctx: ViewCtx }) {
  const asked = parseXp(new URL(ctx.address, "http://x").searchParams);
  const levels = useLevels(ctx.account, asked.who);
  const skill = asked.skill;
  const query = { ...asked, xp: asked.xp ?? levels.xp(skill) ?? (skill === "hitpoints" ? xpForLevel(10) : 0) };
  const set = (patch: Partial<XpQuery>) => ctx.replace(xpHref({ ...asked, ...patch }));
  // In a narrow pane the skills are one row that scrolls: keep the chosen one in sight.
  const skillRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = skillRow.current;
    const on = row?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!row || !on || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }, [skill]);

  const level = levelForXp(query.xp);
  const to = Math.max(query.to ?? 0, Math.min(MAX_LEVEL, level + 1));
  const goal = xpForLevel(to);
  const left = Math.max(0, goal - query.xp);
  const from = xpForLevel(level);
  const part = goal > from ? Math.min(1, (query.xp - from) / (goal - from)) : 1;

  // Magic is trained both ways, so it has both lists.
  const fighting = isFighting(skill) && (skill !== "magic" || asked.fight);
  const actions = fighting ? [] : chosenActions(query, level);
  const kinds = [...new Set(actionsFor(query.skill).flatMap((a) => a.group ?? []))];
  const grouped = kinds.length > 1;
  const on = [query.kind, query.world, query.can].filter(Boolean).length;
  const words = [query.q ? `matching “${query.q}”` : "", query.kind ? `in ${query.kind.toLowerCase()}` : "", query.world === "free" ? "on free worlds" : query.world === "members" ? "for members only" : "", query.can ? "at your level" : ""].filter(Boolean).join(", ");
  const head = (sort: XpQuery["sort"], label: string, right = false) => (
    <SortHead by={query} sort={sort} label={label} right={right} first={sort === "xp" ? -1 : 1} set={(order) => set({ sort: order.sort as XpQuery["sort"], dir: order.dir })} />
  );

  return (
    <ViewLinks ctx={ctx}>
      <div ref={skillRow} className={c.skills} role="tablist" aria-label="Skill">
        {SKILLS.map(([key, name, category]) => (
          <button key={key} type="button" role="tab" aria-selected={key === query.skill} title={name} aria-label={name} onClick={() => set({ skill: key, xp: null, to: null, q: "", kind: "", sort: "level", dir: 1 })}>
            <SkillIcon stat={statOfCategory(category)} />
          </button>
        ))}
      </div>

      <div className={c.xpTop}>
        <h2 className={c.title}>{SKILLS.find(([key]) => key === query.skill)![1]}</h2>
        <label className={s.lbl}>
          Level
          <NumberBox label="Your level" value={level} low={1} high={MAX_LEVEL} onValue={(n) => n !== level && set({ xp: xpForLevel(n), to: query.to !== null && query.to > n ? query.to : null })} />
        </label>
        <label className={s.lbl}>
          XP
          <NumberBox label="Your XP" value={query.xp} low={0} high={MAX_XP} onValue={(xp) => set({ xp })} />
        </label>
        <label className={s.lbl}>
          To level
          <NumberBox label="The level you want" value={to} low={2} high={MAX_LEVEL} onValue={(n) => set({ to: n })} />
        </label>
        <LevelsFrom levels={levels} changed={asked.xp !== null} onWho={(who) => set({ who, xp: null, to: null })} />
      </div>

      {left > 0 ? (
        <>
          <p className={c.left}>
            <b>{count(left)}</b> XP to level {to}
          </p>
          <div className={c.bar} role="progressbar" aria-label={`From level ${level} to ${to}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(part * 100)}>
            <span style={{ width: `${part * 100}%` }} />
          </div>
        </>
      ) : (
        <p className={c.left}>Level {level}, with nothing left to train.</p>
      )}

      {skill === "magic" ? <Tabs label="Train by" value={fighting ? "monsters" : "spells"} options={WAYS} onPick={(way) => set({ fight: way === "monsters", q: "", kind: "", sort: "level", dir: 1 })} /> : null}
      {fighting ? (
        <Monsters q={query} level={level} left={left} to={to} stats={levels.stats} set={set} typed={asked.xp !== null} />
      ) : (
        <>
      <Finder value={query.q} label="Find a way to train" max={40} on={on} onSearch={(q) => set({ q })}>
            {grouped ? <Choice label="Kind" value={query.kind} options={[["", "Every kind"], ...kinds.map((kind) => [kind, kind] as const)]} onPick={(kind) => set({ kind })} /> : null}
            <Choice label="Worlds" value={query.world} options={WORLDS} onPick={(world) => set({ world })} />
            <Choice label="Level" value={query.can ? "1" : ""} options={LEVELS} onPick={(can) => set({ can: can === "1" })} />
      </Finder>
      <Heading onClear={words ? () => set({ q: "", kind: "", world: "", can: false }) : null}>
        {actions.length} {actions.length === 1 ? "way to train" : "ways to train"}
        {words ? ` ${words}` : ""}
      </Heading>

      {actions.length === 0 ? (
        <p className={v.quiet}>Nothing matches. Try fewer filters.</p>
      ) : (
        <div className={`${s.well} ${r.scroll}`}>
          <table className={`${s.table} ${r.table}`}>
            <thead>
              <tr>
                <th aria-label="Icon" />
                {head("level", "Level", true)}
                {head("name", "Action")}
                {grouped ? <th className={r.low}>Kind</th> : null}
                {head("xp", "XP each", true)}
                <th className={`${s.r} ${r.slim}`}>To level {to}</th>
              </tr>
            </thead>
            <tbody>
              {actions.map((a, i) => (
                <Row key={`${a.name}-${a.level}-${i}`} action={a} onKind={grouped ? (kind) => set({ kind }) : null} level={level} left={actionsLeft(query.xp, goal, a)} />
              ))}
            </tbody>
          </table>
        </div>
      )}

        </>
      )}

      <details className={r.notes}>
        <summary>How this works</summary>
        <p>Every level and XP amount is read from the game’s own content, so it is what this server pays. Dimmed rows are above your level.</p>
        {fighting ? (
          <p>
            Monsters are listed best first: by the XP an hour they pay somebody at your levels, fighting with the usual gear for them and no prayer or potion, with up to half as much again for good
            drops. It counts a few seconds to reach the next one, and longer where only a few stand; not food, or the walk there. Loot is the average kill at the game’s own prices, without clue scrolls.
            Dimmed monsters are well above your combat level.
          </p>
        ) : null}
        {fighting ? (
          <p>
            A kill pays for the damage it takes: 4 XP a hitpoint in the skill you train, 1.33 in Hitpoints. Training on Controlled splits it three ways, and Longrange splits it between Ranged and
            Defence.
          </p>
        ) : null}
        {query.skill === "magic" ? <p>A combat spell pays the XP shown on every cast, hit or miss, and 2 more for each point of damage.</p> : null}
        {query.skill === "agility" ? <p>A lap counts every obstacle and the bonus for finishing, with no falls.</p> : null}
        {query.skill === "firemaking" || query.skill === "prayer" ? <p>A shade on a pyre pays both: Firemaking by the logs, Prayer by the remains, and a little more Prayer for better logs.</p> : null}
        {query.skill === "runecraft" ? <p>Counted for each essence, however many runes it makes.</p> : null}
      </details>
    </ViewLinks>
  );
}

function Row({ action, onKind, level, left }: { action: Action; onKind: ((kind: string) => void) | null; level: number; left: number }) {
  return (
    <tr className={action.level > level ? c.above : undefined}>
      <td className={r.icon}>{action.item === null ? null : <ItemIcon id={action.item} size={24} />}</td>
      <td className={s.r}>{action.level}</td>
      <td className={r.name}>
        {action.at ? (
          <a className={v.a} title="See it on the map" href={mapHref({ at: { x: action.at[0], z: action.at[1], zoom: 8 } })}>
            {action.name}
          </a>
        ) : (
          <ItemName id={action.item}>{action.name}</ItemName>
        )}
        {action.members ? (
          <span className={s.faint} title="Members only">
            {" "}
            (m)
          </span>
        ) : null}
      </td>
      {onKind ? (
        <td className={r.low}>
          {action.group ? (
            <button type="button" className={r.sort} title={`Only ${action.group.toLowerCase()}`} onClick={() => onKind(action.group!)}>
              {action.group}
            </button>
          ) : null}
        </td>
      ) : null}
      <td className={s.r}>{fromTenths(action.xp)}</td>
      <td className={`${s.r} ${r.slim}`}>{count(left)}</td>
    </tr>
  );
}

const PAGE = 40;
const plural = (n: number) => (n === 1 ? "monster" : "monsters");

/** What to fight for a skill, best to train on first. */
function Monsters({ q, level, left, to, stats, typed, set }: { q: XpQuery; level: number; left: number; to: number; stats: Stats | null; typed: boolean; set: (patch: Partial<XpQuery>) => void }) {
  const skill = q.skill as FightingSkill;
  // With nobody's levels to go by, the others are taken to be as high.
  const you = JSON.stringify(Object.fromEntries(COMBAT_STATS.map((stat) => [stat, stat === skill ? level : (stats?.[stat] ?? Math.max(stat === "hitpoints" ? 10 : 1, level))])));
  const all = useMemo(() => preyFor(skill, JSON.parse(you) as Stats), [skill, you]);
  const kit = useMemo(() => kitFor(skill, JSON.parse(you) as Stats), [skill, you]);
  const [shown, setShown] = useState(PAGE);
  const prey = chosenPrey(all, q);
  const on = [q.world, q.can].filter(Boolean).length;
  const words = [q.q ? `matching “${q.q}”` : "", q.world === "free" ? "on free worlds" : q.world === "members" ? "for members only" : "", q.can ? "at your level" : ""].filter(Boolean).join(", ");
  const head = (sort: XpQuery["sort"], label: string, className = "", first: 1 | -1 = -1) => (
    <SortHead by={q} sort={sort} label={label} right={sort !== "name"} className={className} first={first} set={(order) => set({ sort: order.sort as XpQuery["sort"], dir: order.dir })} />
  );
  const fight = (p: Prey) =>
    combatHref({ stats: JSON.parse(you) as Stats, typed: typed || stats === null, who: q.who, potion: "", attackPrayer: 100, strengthPrayer: 100, charge: false, garlic: false, ...kit, npc: p.npc });
  return (
    <>
      <Finder value={q.q} label="Find a monster" max={40} on={on} onSearch={(text) => set({ q: text })}>
        <Choice label="Worlds" value={q.world} options={WORLDS} onPick={(world) => set({ world })} />
        <Choice label="Level" value={q.can ? "1" : ""} options={LEVELS} onPick={(can) => set({ can: can === "1" })} />
      </Finder>
      <Heading onClear={words ? () => set({ q: "", world: "", can: false }) : null}>
        {prey.length} {plural(prey.length)}
        {words ? ` ${words}` : ""}
        {q.sort === "level" ? (
          ", best first"
        ) : (
          <>
            {" · "}
            <button type="button" className={s.linkBtn} onClick={() => set({ sort: "level", dir: 1 })}>
              Best first
            </button>
          </>
        )}
      </Heading>
      {prey.length === 0 ? (
        <p className={v.quiet}>Nothing matches. Try fewer filters.</p>
      ) : (
        <div className={`${s.well} ${r.scroll}`}>
          <table className={`${s.table} ${r.table}`}>
            <thead>
              <tr>
                {head("name", "Monster", "", 1)}
                {head("hour", "XP an hour")}
                <th className={r.mid}>Weakest to</th>
                {head("hp", "Hp", r.low, 1)}
                {head("loot", "Loot an hour", r.mid)}
                {head("xp", "XP each", r.low)}
                <th className={`${s.r} ${r.slim}`}>To level {to}</th>
                <th className={r.low} aria-label="Map" />
              </tr>
            </thead>
            <tbody>
              {prey.slice(0, shown).map((p) => (
                <tr key={p.npc.id} className={p.tough ? c.above : undefined}>
                  <td className={r.name}>
                    <a className={v.a} title="Work out the fight" href={fight(p)}>
                      {p.npc.name}
                    </a>{" "}
                    <span className={s.dim}>{p.npc.level}</span>
                  </td>
                  <td className={`${s.r} ${c.key}`}>{count(p.hour)}</td>
                  <td className={r.mid}>{p.weak.length === 0 ? <span className={s.faint}>any</span> : p.weak.length > 3 ? "all but magic" : p.weak.join(", ")}</td>
                  <td className={`${s.r} ${r.low}`}>{p.npc.hp}</td>
                  <td className={`${s.r} ${r.mid}`}>
                    {p.loot < 1 ? (
                      "–"
                    ) : (
                      <a className={v.a} title="What it drops" href={`/drops/${p.npc.id}`}>
                        {count(p.loot)} gp
                      </a>
                    )}
                  </td>
                  <td className={`${s.r} ${r.low}`}>{fromTenths(p.xp)}</td>
                  <td className={`${s.r} ${r.slim}`}>{count(Math.ceil((left * 10) / p.xp))}</td>
                  <td className={r.low}>
                    {p.npc.at ? (
                      <a className={v.a} href={mapHref({ at: { x: p.npc.at[0], z: p.npc.at[1], zoom: 4 } })}>
                        Map
                      </a>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {prey.length > shown ? (
        <button type="button" className={`${s.linkBtn} ${c.all}`} onClick={() => setShown(prey.length)}>
          Show all {prey.length}
        </button>
      ) : null}
    </>
  );
}
