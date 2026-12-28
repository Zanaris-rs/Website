"use client";

import { useState } from "react";

import SkillIcon from "@/components/game/SkillIcon";
import { statOfCategory } from "@/lib/skills/icons";
import ItemIcon from "@/components/game/ItemIcon";
import { actionsFor, actionsLeft, chosenActions, type Action } from "@/lib/calc/actions";
import { levelForXp, MAX_LEVEL, MAX_XP, xpForLevel } from "@/lib/calc/levels";
import { parseXp, SKILLS, xpHref, type SkillKey, type XpQuery } from "@/lib/calc/query";
import type { PlayerResponse } from "@/lib/hiscores/api";
import { mapHref } from "@/lib/map/areas";

import s from "../Play.module.css";
import { Choice, Finder, Heading, SortHead } from "../views/Finder";
import type { ViewCtx } from "../views/NativeView";
import { ViewLinks } from "../views/NativeView";
import r from "../views/Reference.module.css";
import v from "../views/Views.module.css";
import c from "./Calc.module.css";
import { count, fromTenths, LevelsFrom, NumberBox } from "./parts";

const FIGHTING = new Set<SkillKey>(["attack", "strength", "defence", "hitpoints", "ranged"]);

const WORLDS = [["", "All worlds"], ["free", "Free worlds"], ["members", "Members only"]] as const;
const LEVELS = [["", "Any level"], ["1", "Up to mine"]] as const;

/**
 * How many of anything reach a level. The address holds the skill, the XP and
 * the goal; a player's other skills are kept here, so changing skill after a
 * look-up brings that skill's XP with it.
 */
export default function XpCalcView({ ctx }: { ctx: ViewCtx }) {
  const query = parseXp(new URL(ctx.address, "http://x").searchParams);
  const [known, setKnown] = useState<PlayerResponse["skills"]>([]);
  const set = (patch: Partial<XpQuery>) => ctx.replace(xpHref({ ...query, ...patch }));

  const level = levelForXp(query.xp);
  const to = Math.max(query.to ?? 0, Math.min(MAX_LEVEL, level + 1));
  const goal = xpForLevel(to);
  const left = Math.max(0, goal - query.xp);
  const from = xpForLevel(level);
  const part = goal > from ? Math.min(1, (query.xp - from) / (goal - from)) : 1;

  const xpOf = (skill: SkillKey, skills = known) => skills.find((k) => k.category === SKILLS.find(([key]) => key === skill)![2])?.xp;
  const fighting = FIGHTING.has(query.skill);
  const actions = chosenActions(query, level);
  const kinds = [...new Set(actionsFor(query.skill).flatMap((a) => a.group ?? []))];
  const grouped = kinds.length > 1;
  const on = [query.kind, query.world, query.can].filter(Boolean).length;
  const words = [query.q ? `matching “${query.q}”` : "", query.kind ? `in ${query.kind.toLowerCase()}` : "", query.world === "free" ? "on free worlds" : query.world === "members" ? "for members only" : "", query.can ? "at your level" : ""].filter(Boolean).join(", ");
  const head = (sort: XpQuery["sort"], label: string, right = false) => (
    <SortHead by={query} sort={sort} label={label} right={right} first={sort === "xp" ? -1 : 1} set={(order) => set({ sort: order.sort as XpQuery["sort"], dir: order.dir })} />
  );

  return (
    <ViewLinks ctx={ctx}>
      <div className={c.skills} role="tablist" aria-label="Skill">
        {SKILLS.map(([key, name, category]) => (
          <button key={key} type="button" role="tab" aria-selected={key === query.skill} title={name} aria-label={name} onClick={() => set({ skill: key, xp: xpOf(key) ?? 0, to: null, q: "", kind: "" })}>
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
        <LevelsFrom
          account={ctx.account}
          onSkills={(skills) => {
            setKnown(skills);
            const xp = xpOf(query.skill, skills);
            if (xp !== undefined) set({ xp, to: query.to !== null && query.to > levelForXp(xp) ? query.to : null });
          }}
        />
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

      <Finder value={query.q} label={fighting ? "Monster" : "Find a way to train"} max={40} on={on} onSearch={(q) => set({ q })}>
        {fighting ? null : (
          <>
            {grouped ? <Choice label="Kind" value={query.kind} options={[["", "Every kind"], ...kinds.map((kind) => [kind, kind] as const)]} onPick={(kind) => set({ kind })} /> : null}
            <Choice label="Worlds" value={query.world} options={WORLDS} onPick={(world) => set({ world })} />
            <Choice label="Level" value={query.can ? "1" : ""} options={LEVELS} onPick={(can) => set({ can: can === "1" })} />
          </>
        )}
      </Finder>
      <Heading onClear={words ? () => set({ q: "", kind: "", world: "", can: false }) : null}>
        {actions.length} {fighting ? (actions.length === 1 ? "monster" : "monsters") : actions.length === 1 ? "way to train" : "ways to train"}
        {words ? ` ${words}` : ""}
      </Heading>

      {actions.length === 0 ? (
        <p className={v.quiet}>Nothing matches. Try fewer filters.</p>
      ) : (
        <div className={`${s.well} ${r.scroll}`}>
          <table className={`${s.table} ${r.table}`}>
            <thead>
              <tr>
                {fighting ? null : (
                  <>
                    <th aria-label="Icon" />
                    {head("level", "Level", true)}
                  </>
                )}
                {head("name", fighting ? "Kill" : "Action")}
                {grouped ? <th>Kind</th> : null}
                {head("xp", "XP each", true)}
                <th className={s.r}>To level {to}</th>
              </tr>
            </thead>
            <tbody>
              {actions.map((a, i) => (
                <Row key={`${a.name}-${a.level}-${i}`} action={a} fighting={fighting} onKind={grouped ? (kind) => set({ kind }) : null} level={level} left={actionsLeft(query.xp, goal, a)} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <details className={r.notes}>
        <summary>Where these numbers come from</summary>
        <p>Every level and XP amount is read from the game’s own content, so it is what this server pays. Dimmed rows are above your level.</p>
        {FIGHTING.has(query.skill) ? (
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

function Row({ action, fighting, onKind, level, left }: { action: Action; fighting: boolean; onKind: ((kind: string) => void) | null; level: number; left: number }) {
  return (
    <tr className={action.level > level ? c.above : undefined}>
      {fighting ? null : (
        <>
          <td className={r.icon}>{action.item === null ? null : <ItemIcon id={action.item} size={24} />}</td>
          <td className={s.r}>{action.level}</td>
        </>
      )}
      <td className={r.name}>
        {action.at ? (
          <a className={v.a} title="See it on the map" href={mapHref({ at: { x: action.at[0], z: action.at[1], zoom: 8 } })}>
            {action.name}
          </a>
        ) : (
          action.name
        )}
        {action.members ? (
          <span className={s.faint} title="Members only">
            {" "}
            (m)
          </span>
        ) : null}
      </td>
      {onKind ? (
        <td>
          {action.group ? (
            <button type="button" className={r.sort} title={`Only ${action.group.toLowerCase()}`} onClick={() => onKind(action.group!)}>
              {action.group}
            </button>
          ) : null}
        </td>
      ) : null}
      <td className={s.r}>{fromTenths(action.xp)}</td>
      <td className={s.r}>{count(left)}</td>
    </tr>
  );
}
