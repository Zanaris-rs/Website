"use client";

import { useMemo, useState } from "react";

import SkillIcon from "@/components/game/SkillIcon";
import { statOfCategory } from "@/lib/skills/icons";
import ItemIcon from "@/components/game/ItemIcon";
import {
  attacks,
  best,
  BONUSES,
  bonuses,
  boosted,
  GEAR,
  missing,
  NPCS,
  POTIONS,
  PRAYERS,
  rankWeapons,
  special,
  spellbook,
  SPELLS,
  wear,
  type Gear,
  type Npc,
  type Outcome,
  type Potion,
  type Slot,
} from "@/lib/calc/combat";
import { COMBAT_STATS, combatLevel, MAX_LEVEL, toNextCombat, type CombatStat } from "@/lib/calc/levels";
import { combatHref, parseCombat, SKILLS, type CombatQuery } from "@/lib/calc/query";

import s from "../Play.module.css";
import type { ViewCtx } from "../views/NativeView";
import { ViewLinks } from "../views/NativeView";
import r from "../views/Reference.module.css";
import v from "../views/Views.module.css";
import c from "./Calc.module.css";
import { count, duration, LevelsFrom, NumberBox, Picker } from "./parts";

const SLOTS: readonly (readonly [Slot, string])[] = [
  ["righthand", "Weapon"],
  ["quiver", "Ammunition"],
  ["lefthand", "Shield"],
  ["hat", "Head"],
  ["front", "Neck"],
  ["back", "Cape"],
  ["torso", "Body"],
  ["legs", "Legs"],
  ["hands", "Hands"],
  ["feet", "Feet"],
  ["ring", "Ring"],
];
const BY_SLOT = new Map(SLOTS.map(([slot]) => [slot, GEAR.filter((g) => g.slot === slot)]));

const KINDS: Readonly<Record<string, string>> = {
  "2h_sword": "Two-handed swords",
  axe: "Axes",
  blunt: "Maces and hammers",
  pickaxe: "Pickaxes",
  scythe: "Scythes",
  slash: "Longswords and scimitars",
  claws: "Claws",
  spear: "Spears",
  spiked: "Spiked maces",
  stab: "Daggers and swords",
  staff: "Staffs",
  polearm: "Halberds",
  bow: "Bows",
  crossbow: "Crossbows",
  thrown: "Thrown",
  javelin: "Javelins",
  unarmed: "Held, fought with as fists",
};

const category = (stat: CombatStat) => SKILLS.find(([key]) => key === stat)![2];
const name = (stat: CombatStat) => SKILLS.find(([key]) => key === stat)![1];
const percent = (chance: number | null) => (chance === null ? "–" : `${(chance * 100).toFixed(1)}%`);

/**
 * Max hits, accuracy and time to kill, for a setup against a monster, by the
 * game's own formulas (`lib/calc/combat.ts`). The address is the setup.
 */
export default function CombatCalcView({ ctx }: { ctx: ViewCtx }) {
  const q = useMemo(() => parseCombat(new URL(ctx.address, "http://x").searchParams), [ctx.address]);
  const set = (patch: Partial<CombatQuery>) => ctx.replace(combatHref({ ...q, ...patch }));
  return (
    <ViewLinks ctx={ctx}>
      <div className={c.combat}>
        <div className={c.side}>
          <You q={q} set={set} ctx={ctx} />
          <Worn q={q} set={set} />
        </div>
        <div className={c.main}>
          <Target q={q} set={set} />
          <Results q={q} />
          {q.npc ? <Weapons q={q} npc={q.npc} set={set} /> : null}
          <Spells q={q} set={set} />
          <Notes />
        </div>
      </div>
    </ViewLinks>
  );
}

type Part = { q: CombatQuery; set: (patch: Partial<CombatQuery>) => void };

function You({ q, set, ctx }: Part & { ctx: ViewCtx }) {
  const now = boosted(q);
  const next = toNextCombat(q.stats);
  const ways = COMBAT_STATS.filter((stat) => next[stat] !== null);
  return (
    <section className={c.box}>
      <h2 className={c.title}>Combat level {combatLevel(q.stats)}</h2>
      <LevelsFrom
        account={ctx.account}
        onSkills={(skills) => {
          const stats = { ...q.stats };
          for (const stat of COMBAT_STATS) {
            const level = skills.find((k) => k.category === category(stat))?.level;
            if (level !== undefined) stats[stat] = Math.min(MAX_LEVEL, Math.max(1, level));
          }
          set({ stats });
        }}
      />
      <div className={c.stats}>
        {COMBAT_STATS.map((stat) => (
          <label key={stat} title={name(stat)}>
            { }
            <SkillIcon stat={statOfCategory(category(stat))} />
            <NumberBox label={name(stat)} value={q.stats[stat]} low={1} high={MAX_LEVEL} onValue={(n) => set({ stats: { ...q.stats, [stat]: n } })} />
            {now[stat] !== q.stats[stat] ? <span className={s.good}>{now[stat]}</span> : null}
          </label>
        ))}
      </div>
      {ways.length > 0 ? (
        <p className={c.note}>
          Next combat level: {ways.map((stat) => `${next[stat]} ${name(stat)}`).join(", or ")}.
        </p>
      ) : null}
      <div className={c.picks}>
        <select className={s.input} aria-label="Potion" value={q.potion} onChange={(e) => set({ potion: e.target.value as Potion })}>
          {POTIONS.map((p) => (
            <option key={p.key} value={p.key}>
              {p.name}
            </option>
          ))}
        </select>
        {(["attack", "strength"] as const).map((which) => (
          <select
            key={which}
            className={s.input}
            aria-label={`${name(which)} prayer`}
            value={which === "attack" ? q.attackPrayer : q.strengthPrayer}
            onChange={(e) => set(which === "attack" ? { attackPrayer: Number(e.target.value) } : { strengthPrayer: Number(e.target.value) })}
          >
            {PRAYERS[which].map(([boost, label, level]) => (
              <option key={boost} value={boost}>
                {label}
                {level > q.stats.prayer ? ` (${level} Prayer)` : ""}
              </option>
            ))}
          </select>
        ))}
      </div>
    </section>
  );
}

function Worn({ q, set }: Part) {
  const total = bonuses(q.worn);
  const lacks = q.worn.map((g) => ({ g, needs: missing(g, q.stats) })).filter(({ needs }) => needs.length > 0);
  const put = (slot: Slot, id: string) => {
    const gear = BY_SLOT.get(slot)?.find((g) => String(g.id) === id);
    set({ worn: gear ? wear(q.worn, gear) : q.worn.filter((g) => g.slot !== slot) });
  };
  return (
    <section className={c.box}>
      <h2 className={c.title}>
        Worn
        {q.worn.length > 0 ? (
          <button type="button" className={s.linkBtn} onClick={() => set({ worn: [] })}>
            Take it all off
          </button>
        ) : null}
      </h2>
      <div className={c.gear}>
        {SLOTS.map(([slot, label]) => {
          const list = BY_SLOT.get(slot) ?? [];
          const on = q.worn.find((g) => g.slot === slot);
          if (list.length === 0) return null;
          return (
            <label key={slot}>
              <span className={c.slot}>{on ? <ItemIcon id={on.id} size={24} /> : null}</span>
              <select className={s.input} aria-label={label} value={on ? String(on.id) : ""} onChange={(e) => put(slot, e.target.value)}>
                <option value="">{slot === "righthand" ? "No weapon" : `${label}: nothing`}</option>
                {slot === "righthand"
                  ? Object.entries(KINDS).map(([kind, title]) => (
                      <optgroup key={kind} label={title}>
                        {list.filter((g) => g.kind === kind).map((g) => gearOption(g, q))}
                      </optgroup>
                    ))
                  : list.map((g) => gearOption(g, q))}
              </select>
            </label>
          );
        })}
      </div>
      {lacks.map(({ g, needs }) => (
        <p key={g.id} className={`${c.note} ${s.warn}`}>
          {g.name} needs {needs.join(" and ")}.
        </p>
      ))}
      <table className={c.bonuses}>
        <thead>
          <tr>
            <th />
            {BONUSES.slice(0, 5).map((label) => (
              <th key={label}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>Attack</th>
            {total.slice(0, 5).map((n, i) => (
              <td key={i}>{signed(n)}</td>
            ))}
          </tr>
          <tr>
            <th>Defence</th>
            {total.slice(5, 10).map((n, i) => (
              <td key={i}>{signed(n)}</td>
            ))}
          </tr>
        </tbody>
      </table>
      <p className={c.note}>
        Strength {signed(total[10])} · Ranged strength {signed(total[12])} · Prayer {signed(total[11])}
      </p>
    </section>
  );
}

const signed = (n: number) => (n < 0 ? String(n) : `+${n}`);

function gearOption(g: Gear, q: CombatQuery) {
  const needs = missing(g, q.stats);
  return (
    <option key={g.id} value={g.id}>
      {g.name}
      {needs.length > 0 ? ` (${needs.join(", ")})` : ""}
    </option>
  );
}

function Target({ q, set }: Part) {
  const { npc } = q;
  return (
    <section className={c.box}>
      <div className={c.target}>
        <Picker
          label="Monster"
          placeholder={npc ? "Another monster" : "Choose a monster"}
          items={NPCS}
          id={(n) => n.id}
          text={(n) => n.name}
          detail={(n) => `level ${n.level || "hidden"}, ${n.hp} hp`}
          onPick={(n) => set({ npc: n })}
        />
        {npc ? (
          <div>
            <h2 className={c.title}>
              {npc.name}
              <button type="button" className={s.linkBtn} onClick={() => set({ npc: null })}>
                Clear
              </button>
            </h2>
            <p className={c.note}>
              Level {npc.level || "hidden"} · {npc.hp} hitpoints · {npc.def} Defence · {npc.mag} Magic
              {npc.undead ? " · undead" : ""}
              {npc.demon ? " · weak to Silverlight" : ""}
              {npc.cap ? ` · no hit does more than ${npc.cap}` : ""}
            </p>
            <p className={c.note}>
              Defence bonuses: stab {signed(npc.d[0])}, slash {signed(npc.d[1])}, crush {signed(npc.d[2])}, magic {signed(npc.d[4])}, ranged {signed(npc.d[3])}
            </p>
            {npc.key === "count_draynor" ? (
              <label className={c.check}>
                <input type="checkbox" checked={q.garlic} onChange={(e) => set({ garlic: e.target.checked })} /> Garlic in your pack
              </label>
            ) : null}
          </div>
        ) : (
          <p className={c.note}>With no monster chosen you get max hits. Choose one for accuracy, damage a second and time to kill.</p>
        )}
      </div>
    </section>
  );
}

function OutcomeRows({ rows, top, npc, onPick }: { rows: readonly Outcome[]; top: Outcome | null; npc: Npc | null; onPick?: (o: Outcome) => void }) {
  return rows.map((o) => (
    <tr key={o.id} className={o.cannot ? c.above : o.id === top?.id ? c.best : undefined}>
      <td className={r.name}>
        {onPick ? (
          <button type="button" className={s.linkBtn} onClick={() => onPick(o)}>
            {o.label}
          </button>
        ) : (
          o.label
        )}
      </td>
      {o.cannot ? (
        <td colSpan={npc ? 6 : 2} className={s.dim}>
          {o.cannot}
        </td>
      ) : (
        <>
          <td className={s.r}>{o.max}</td>
          <td className={s.r}>{(o.speed * 0.6).toFixed(1)} s</td>
          {npc ? (
            <>
              <td className={s.r}>{percent(o.chance)}</td>
              <td className={s.r}>{o.dps?.toFixed(2)}</td>
              <td className={s.r}>{duration(o.kill ?? Infinity)}</td>
              <td className={s.r} title={xpTitle(o)}>
                {o.xp && o.kill && Number.isFinite(o.kill) ? count((trained(o) * 360) / o.kill) : "–"}
              </td>
            </>
          ) : null}
        </>
      )}
    </tr>
  ));
}

/** XP a kill outside Hitpoints, in tenths. */
const trained = (o: Outcome) => Object.entries(o.xp ?? {}).reduce((sum, [stat, xp]) => (stat === "hitpoints" ? sum : sum + xp), 0);
const xpTitle = (o: Outcome) =>
  o.xp && Number.isFinite(o.kill)
    ? `A kill: ${Object.entries(o.xp)
        .map(([stat, xp]) => `${count(xp / 10)} ${name(stat as CombatStat)}`)
        .join(", ")} XP`
    : undefined;

function Head({ first, npc }: { first: string; npc: Npc | null }) {
  return (
    <thead>
      <tr>
        <th>{first}</th>
        <th className={s.r}>Max hit</th>
        <th className={s.r}>Every</th>
        {npc ? (
          <>
            <th className={s.r}>Hits</th>
            <th className={s.r} title="Damage a second">
              DPS
            </th>
            <th className={s.r}>To kill</th>
            <th className={s.r} title="In the skill you train, while fighting">
              XP an hour
            </th>
          </>
        ) : null}
      </tr>
    </thead>
  );
}

function Results({ q }: { q: CombatQuery }) {
  const rows = attacks(q, q.npc);
  const top = best(rows);
  const spec = special(q, q.npc);
  return (
    <section>
      <div className={`${s.well} ${r.scroll}`}>
        <table className={`${s.table} ${r.table}`}>
          <Head first="Attack" npc={q.npc} />
          <tbody>
            <OutcomeRows rows={rows} top={rows.length > 1 ? top : null} npc={q.npc} />
          </tbody>
        </table>
      </div>
      {spec ? (
        <p className={c.note}>
          <b>{spec.name}</b> (special, {spec.energy / 10}% energy): {spec.hits > 1 ? `${spec.hits} hits of up to ${spec.max}` : `up to ${spec.max}`}
          {spec.average === null ? "" : `, ${percent(spec.chance)} to land${spec.hits > 1 ? " each" : ""}, ${spec.average.toFixed(1)} damage on average`}.
        </p>
      ) : null}
    </section>
  );
}

const SHOWN = 10;

function Weapons({ q, npc, set }: Part & { npc: Npc }) {
  const [free, setFree] = useState(false);
  const [all, setAll] = useState(false);
  const ranked = useMemo(() => rankWeapons(q, npc, free), [q, npc, free]);
  return (
    <section>
      <h2 className={c.title}>
        Best weapons for this
        <label className={c.check}>
          <input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} /> Free to play only
        </label>
      </h2>
      <div className={`${s.well} ${r.scroll}`}>
        <table className={`${s.table} ${r.table}`}>
          <thead>
            <tr>
              <th aria-label="Icon" />
              <th>Weapon</th>
              <th>Style</th>
              <th className={s.r}>Max hit</th>
              <th className={s.r}>Hits</th>
              <th className={s.r}>DPS</th>
              <th className={s.r}>To kill</th>
            </tr>
          </thead>
          <tbody>
            {ranked.slice(0, all ? undefined : SHOWN).map(({ weapon, worn, ammo, best: top }) => (
              <tr key={weapon.id} className={q.worn.some((g) => g.id === weapon.id) ? c.best : undefined}>
                <td className={r.icon}>
                  <ItemIcon id={weapon.id} size={24} />
                </td>
                <td className={r.name}>
                  <button type="button" className={s.linkBtn} title="Wield it" onClick={() => set({ worn })}>
                    {weapon.name}
                  </button>
                  {ammo ? <span className={s.dim}> with {ammo.name.toLowerCase()}</span> : null}
                </td>
                <td>{top.label}</td>
                <td className={s.r}>{top.max}</td>
                <td className={s.r}>{percent(top.chance)}</td>
                <td className={s.r}>{top.dps?.toFixed(2)}</td>
                <td className={s.r}>{duration(top.kill ?? Infinity)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ranked.length === 0 ? <p className={v.quiet}>Nothing you can wield hurts it.</p> : null}
      {ranked.length > SHOWN ? (
        <button type="button" className={s.linkBtn} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${ranked.length}`}
        </button>
      ) : null}
    </section>
  );
}

function Spells({ q, set }: Part) {
  const rows = spellbook(q, q.npc);
  return (
    <details className={c.spells} open={q.spell !== null || undefined}>
      <summary>Spells</summary>
      <p className={c.note}>
        Choose one to put it beside your weapon.{" "}
        <label className={c.check}>
          <input type="checkbox" checked={q.charge} onChange={(e) => set({ charge: e.target.checked })} /> Charge is on
        </label>
        {q.spell ? (
          <button type="button" className={s.linkBtn} onClick={() => set({ spell: null })}>
            Put {q.spell.name} away
          </button>
        ) : null}
      </p>
      <div className={`${s.well} ${r.scroll}`}>
        <table className={`${s.table} ${r.table}`}>
          <Head first="Spell" npc={q.npc} />
          <tbody>
            <OutcomeRows rows={rows} top={best(rows)} npc={q.npc} onPick={(o) => set({ spell: SPELLS.find((x) => `spell:${x.key}` === o.id) ?? null })} />
          </tbody>
        </table>
      </div>
    </details>
  );
}

function Notes() {
  return (
    <details className={r.notes}>
      <summary>How this is worked out</summary>
      <p>
        These are this server’s own combat scripts, step for step, with every stat, bonus and monster read from the game’s content. Both sides roll from nothing up to their best, and you hit when
        yours is higher; a hit then does anything from 0 to your max.
      </p>
      <p>
        Time to kill counts the damage your last hit wastes. It doesn’t count the first swing’s wait, the monster healing, poison, special attacks, or walking to the next one, so XP an hour is the most you
        could get. Runes and ammunition are assumed not to run out.
      </p>
      <p>It assumes a members world: on a free one a members’ weapon fights as bare fists.</p>
    </details>
  );
}
