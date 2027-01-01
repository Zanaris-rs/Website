"use client";

import { useMemo, useRef, useState } from "react";

import SkillIcon from "@/components/game/SkillIcon";
import { statOfCategory } from "@/lib/skills/icons";
import ItemIcon from "@/components/game/ItemIcon";
import {
  attacks,
  best,
  BONUSES,
  DEFAULT_STATS,
  bonuses,
  boosted,
  gearFor,
  missing,
  NPCS,
  POTIONS,
  PRAYERS,
  rankWeapons,
  HOW,
  fightingWith,
  PRESETS,
  presetWorn,
  weaponFor,
  special,
  spellbook,
  SPELLS,
  wear,
  worth,
  type Gear,
  type Npc,
  type Outcome,
  type Potion,
  type Slot,
} from "@/lib/calc/combat";
import { COMBAT_STATS, combatLevel, MAX_LEVEL, toNextCombat, type CombatStat } from "@/lib/calc/levels";
import { combatHref, nameIn, parseCombat, SKILLS, type CombatQuery } from "@/lib/calc/query";

import s from "../Play.module.css";
import { Tabs } from "../views/Finder";
import type { ViewCtx } from "../views/NativeView";
import { ViewLinks } from "../views/NativeView";
import r from "../views/Reference.module.css";
import v from "../views/Views.module.css";
import c from "./Calc.module.css";
import { count, duration, LevelsFrom, NumberBox, Picker } from "./parts";
import { useLevels, type Levels } from "./useLevels";

const KINDS = [["melee", "Melee"], ["ranged", "Ranged"], ["magic", "Staffs"]] as const;

/** The slots as the game's worn equipment tab lays them out; null is a gap. */
const SLOTS: readonly (readonly [Slot, string] | null)[] = [
  null,
  ["hat", "Head"],
  null,
  ["back", "Cape"],
  ["front", "Neck"],
  ["quiver", "Ammo"],
  ["righthand", "Weapon"],
  ["torso", "Body"],
  ["lefthand", "Shield"],
  null,
  ["legs", "Legs"],
  null,
  ["hands", "Hands"],
  ["feet", "Feet"],
  ["ring", "Ring"],
];
const SLOT_NAMES = new Map<string, string>(SLOTS.flatMap((x) => (x ? [x] : [])));

const category = (stat: CombatStat) => SKILLS.find(([key]) => key === stat)![2];
const name = (stat: CombatStat) => SKILLS.find(([key]) => key === stat)![1];
const percent = (chance: number | null) => (chance === null ? "–" : `${(chance * 100).toFixed(1)}%`);

/**
 * Max hits, accuracy and time to kill, for a setup against a monster, by the
 * game's own formulas (`lib/calc/combat.ts`). The address is the setup.
 */
export default function CombatCalcView({ ctx }: { ctx: ViewCtx }) {
  const named = nameIn(new URL(ctx.address, "http://x").searchParams.get("who"));
  const levels = useLevels(ctx.account, named);
  const mine = JSON.stringify(levels.stats ?? DEFAULT_STATS);
  const q = useMemo(() => parseCombat(new URL(ctx.address, "http://x").searchParams, JSON.parse(mine)), [ctx.address, mine]);
  const set = (patch: Partial<CombatQuery>) => ctx.replace(combatHref({ ...q, ...patch }));
  return (
    <ViewLinks ctx={ctx}>
      <div className={c.combat}>
        <div className={c.side}>
          <You q={q} set={set} levels={levels} />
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

function You({ q, set, levels }: Part & { levels: Levels }) {
  const now = boosted(q);
  const next = toNextCombat(q.stats);
  const ways = COMBAT_STATS.filter((stat) => next[stat] !== null);
  return (
    <section className={c.box}>
      <h2 className={c.title}>Combat level {combatLevel(q.stats)}</h2>
      <LevelsFrom levels={levels} changed={q.typed} onWho={(who) => set({ who, typed: false })} />
      <div className={c.stats}>
        {COMBAT_STATS.map((stat) => (
          <label key={stat} title={name(stat)}>
            <SkillIcon stat={statOfCategory(category(stat))} />
            <NumberBox label={name(stat)} value={q.stats[stat]} low={1} high={MAX_LEVEL} onValue={(n) => n !== q.stats[stat] && set({ stats: { ...q.stats, [stat]: n }, typed: true })} />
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
        <label>
          <span className={s.dim}>Potion</span>
          <select className={s.input} value={q.potion} onChange={(e) => set({ potion: e.target.value as Potion })}>
            {POTIONS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {(["attack", "strength"] as const).map((which) => (
          <label key={which}>
            <span className={s.dim}>{name(which)} prayer</span>
            <select
              className={s.input}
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
          </label>
        ))}
      </div>
    </section>
  );
}

function Worn({ q, set }: Part) {
  const total = bonuses(q.worn);
  const lacks = q.worn.map((g) => ({ g, needs: missing(g, q.stats) })).filter(({ needs }) => needs.length > 0);
  const [slot, setSlot] = useState<Slot | null>(null);
  const doll = useRef<HTMLDivElement>(null);
  const how = fightingWith(q.worn, q.spell);
  const [kind, setKind] = useState<(typeof HOW)[number]>(how);
  const preset = presetWorn(q.worn, q.spell);
  const on = (at: string) => q.worn.find((g) => g.slot === at);
  /** Shuts the list, with the keyboard back on the slot it was for. */
  const shut = () => {
    doll.current?.querySelector<HTMLElement>(`[data-slot="${slot}"]`)?.focus();
    setSlot(null);
  };
  const detail = (g: Gear) => {
    const needs = missing(g, q.stats);
    return needs.length > 0 ? <span className={s.warn}>{needs.join(", ")}</span> : worth(g);
  };
  return (
    <section className={c.box}>
      <h2 className={c.title}>
        Worn
        {q.worn.length > 0 || q.spell ? (
          <button type="button" className={s.linkBtn} onClick={() => (set({ worn: [], spell: null }), setSlot(null))}>
            Reset
          </button>
        ) : null}
      </h2>
      <select
        className={`${s.input} ${c.preset}`}
        aria-label="Wear a preset"
        value={preset?.name ?? ""}
        onChange={(e) => {
          const chosen = PRESETS.find((p) => p.name === e.target.value);
          if (!chosen) return;
          set({ worn: [...chosen.gear], spell: chosen.spell });
          setSlot(null);
        }}
      >
        <option value="">{q.worn.length > 0 ? "Your own mix" : "Wear a preset…"}</option>
        {(["Melee", "Ranged", "Magic"] as const).map((group) => (
          <optgroup key={group} label={group}>
            {PRESETS.filter((p) => p.group === group).map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <div className={c.worn}>
        <div ref={doll} className={c.doll}>
          {SLOTS.map((x, i) => {
            if (!x) return <span key={i} />;
            const [key, label] = x;
            const gear = on(key);
            const text = gear ? `${label}: ${gear.name}` : `${label}: nothing`;
            return (
              <button key={key} type="button" data-slot={key} title={text} aria-label={text} aria-expanded={slot === key} onClick={() => {
                setSlot(slot === key ? null : key);
                const worn = on("righthand");
                setKind(worn ? weaponFor(worn) : how);
              }}>
                {gear ? <ItemIcon id={gear.id} size={32} /> : label}
              </button>
            );
          })}
        </div>
        <table className={c.bonuses}>
          <thead>
            <tr>
              <th aria-label="Bonus" />
              <th>Att.</th>
              <th>Def.</th>
            </tr>
          </thead>
          <tbody>
            {BONUSES.slice(0, 5).map((label, i) => (
              <tr key={label}>
                <th>{label}</th>
                <td>{signed(total[i])}</td>
                <td>{signed(total[i + 5])}</td>
              </tr>
            ))}
            {([["Strength", 10], ["Rng. str", 12], ["Prayer", 11]] as const).map(([label, i]) => (
              <tr key={label}>
                <th>{label}</th>
                <td>{signed(total[i])}</td>
                <td />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {slot ? (
        <div className={c.choose}>
          <p>
            <b>{SLOT_NAMES.get(slot)}</b>
            {on(slot) ? (
              <button
                type="button"
                className={s.linkBtn}
                onClick={() => {
                  set({ worn: q.worn.filter((g) => g.slot !== slot) });
                  shut();
                }}
              >
                Take off {on(slot)!.name}
              </button>
            ) : null}
            <button type="button" className={s.linkBtn} onClick={shut}>
              Close
            </button>
          </p>
          {slot === "righthand" ? <Tabs label="Kind of weapon" value={kind} options={KINDS} onPick={setKind} /> : null}
          <Picker
            key={slot}
            inline
            label={`${SLOT_NAMES.get(slot)}: find one`}
            placeholder="Type to narrow"
            items={gearFor(slot, slot === "righthand" ? kind : how)}
            all={slot === "righthand" ? HOW.flatMap((h) => gearFor(slot, h)) : undefined}
            id={(g) => String(g.id)}
            text={(g) => g.name}
            icon={(g) => <ItemIcon id={g.id} size={24} />}
            detail={detail}
            onPick={(g) => {
              set({ worn: wear(q.worn, g) });
              shut();
            }}
            onClose={shut}
          />
        </div>
      ) : null}
      {lacks.map(({ g, needs }) => (
        <p key={g.id} className={`${c.note} ${s.warn}`}>
          {g.name} needs {needs.join(" and ")}.
        </p>
      ))}
    </section>
  );
}

const signed = (n: number) => (n < 0 ? String(n) : `+${n}`);

function Target({ q, set }: Part) {
  const { npc } = q;
  return (
    <section className={c.box}>
      <h2 className={c.title}>
        {npc ? npc.name : "Monster"}
        {npc ? (
          <button type="button" className={s.linkBtn} onClick={() => set({ npc: null })}>
            Clear
          </button>
        ) : null}
      </h2>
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
            <p className={c.note}>
              Level {npc.level || "hidden"} · {npc.hp} hitpoints · {npc.def} Defence · {npc.mag} Magic
              {npc.undead ? " · undead" : ""}
              {npc.demon ? " · weak to Silverlight" : ""}
              {npc.cap ? ` · no hit does more than ${npc.cap}` : ""}
              {npc.loot ? (
                <>
                  {" · "}
                  <a className={v.a} href={`/drops/${npc.id}`}>
                    what it drops
                  </a>
                </>
              ) : null}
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
        <td colSpan={npc ? 5 : 2} className={s.dim}>
          {o.cannot}
        </td>
      ) : (
        <>
          {npc ? (
            <>
              <td className={`${s.r} ${c.key}`}>{o.dps?.toFixed(2)}</td>
              <td className={`${s.r} ${c.key} ${r.mid}`} title={xpTitle(o)}>
                {xpAnHour(o)}
              </td>
            </>
          ) : null}
          <td className={s.r}>{o.max}</td>
          {npc ? (
            <>
              <td className={`${s.r} ${r.low}`}>{percent(o.chance)}</td>
              <td className={`${s.r} ${r.slim}`}>{duration(o.kill ?? Infinity)}</td>
            </>
          ) : (
            <td className={s.r}>{(o.speed * 0.6).toFixed(1)} s</td>
          )}
        </>
      )}
    </tr>
  ));
}

/** XP a kill outside Hitpoints, in tenths. */
const trained = (o: Outcome) => Object.entries(o.xp ?? {}).reduce((sum, [stat, xp]) => (stat === "hitpoints" ? sum : sum + xp), 0);
const xpAnHour = (o: Outcome) => (o.xp && o.kill && Number.isFinite(o.kill) ? count((trained(o) * 360) / o.kill) : "–");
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
        {npc ? (
          <>
            <th className={s.r} title="Damage a second">
              DPS
            </th>
            <th className={`${s.r} ${r.mid}`} title="In the skill you train, while fighting">
              XP an hour
            </th>
          </>
        ) : null}
        <th className={s.r}>Max hit</th>
        {npc ? (
          <>
            <th className={`${s.r} ${r.low}`}>Hits</th>
            <th className={`${s.r} ${r.slim}`}>To kill</th>
          </>
        ) : (
          <th className={s.r}>Every</th>
        )}
      </tr>
    </thead>
  );
}

/** The best attack, in the figures people come for. */
function Figures({ top, npc }: { top: Outcome; npc: Npc | null }) {
  return (
    <dl className={c.figures}>
      {npc ? (
        <>
          <div className={c.big}>
            <dt>Damage a second</dt>
            <dd>{top.dps?.toFixed(2)}</dd>
          </div>
          <div className={c.big} title={xpTitle(top)}>
            <dt>XP an hour</dt>
            <dd>{xpAnHour(top)}</dd>
          </div>
        </>
      ) : null}
      <div>
        <dt>Max hit</dt>
        <dd>{top.max}</dd>
      </div>
      {npc ? (
        <>
          <div>
            <dt>Hits</dt>
            <dd>{percent(top.chance)}</dd>
          </div>
          <div>
            <dt>To kill</dt>
            <dd>{duration(top.kill ?? Infinity)}</dd>
          </div>
        </>
      ) : null}
    </dl>
  );
}

function Results({ q }: { q: CombatQuery }) {
  const rows = attacks(q, q.npc);
  const top = best(rows);
  const spec = special(q, q.npc);
  return (
    <section>
      <h2 className={c.title}>
        Your attacks
        {top && rows.length > 1 ? <span>
            best: {top.label.toLowerCase()}, every {(top.speed * 0.6).toFixed(1)} s
          </span> : null}
      </h2>
      {top ? <Figures top={top} npc={q.npc} /> : null}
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

const SHOWN = 5;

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
              <th className={s.r} title="Damage a second">
                DPS
              </th>
              <th className={`${s.r} ${r.mid}`}>XP an hour</th>
              <th className={s.r}>Max hit</th>
              <th className={`${s.r} ${r.low}`}>Hits</th>
              <th className={`${s.r} ${r.low}`}>To kill</th>
              <th className={r.mid}>Style</th>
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
                <td className={`${s.r} ${c.key}`}>{top.dps?.toFixed(2)}</td>
                <td className={`${s.r} ${c.key} ${r.mid}`} title={xpTitle(top)}>
                  {xpAnHour(top)}
                </td>
                <td className={s.r}>{top.max}</td>
                <td className={`${s.r} ${r.low}`}>{percent(top.chance)}</td>
                <td className={`${s.r} ${r.low}`}>{duration(top.kill ?? Infinity)}</td>
                <td className={r.mid}>{top.label}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ranked.length === 0 ? <p className={v.quiet}>Nothing you can wield hurts it.</p> : null}
      {ranked.length > SHOWN ? (
        <button type="button" className={`${s.linkBtn} ${c.all}`} onClick={() => setAll(!all)}>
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
        Time to kill counts the damage your last hit wastes. It doesn’t count the first swing’s wait, the monster healing, poison, special attacks, a ring of recoil, or walking to the next one, so XP an hour is the most you
        could get. Runes and ammunition are assumed not to run out.
      </p>
      <p>It assumes a members world: on a free one a members’ weapon fights as bare fists.</p>
    </details>
  );
}
