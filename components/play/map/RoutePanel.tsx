"use client";

import SkillIcon from "@/components/game/SkillIcon";
import { SKILLS } from "@/lib/calc/query";
import { AREAS, areaOf, MAX_STOPS, OFF, type MapQuery, type Spot } from "@/lib/map/areas";
import { statOfCategory } from "@/lib/skills/icons";
import type { Leg, Route } from "@/lib/nav/route";
import { TICK_MS } from "@/lib/nav/route";

import { duration, LevelsFrom, Picker } from "../calc/parts";
import type { Levels } from "../calc/useLevels";
import s from "../Play.module.css";
import m from "./Map.module.css";
import type { MapInfo } from "./tiles";
import type { RouteState } from "./useRoute";

/** The skills a way can ask for. */
const ROUTE_SKILLS = SKILLS.filter(([key]) => ["agility", "magic", "thieving", "mining", "strength", "ranged", "prayer", "cooking", "crafting", "fishing"].includes(key));

type Place = MapInfo["labels"][number];

const time = (ticks: number) => duration((ticks * TICK_MS) / 1000);
const OFF_LABELS: Readonly<Record<(typeof OFF)[number], string>> = { run: "Run", members: "Members", spells: "Teleport spells", jewellery: "Teleport jewellery", levels: "Only at these levels" };
const sum = (routes: readonly Route[], of: "ticks" | "tiles") => routes.reduce((n, r) => n + r[of], 0);

/** Where a spot is: the map's own label nearest it, when one is near. */
export function nameSpot(spot: Spot, places: readonly Place[]): string {
  let near: Place | null = null;
  let best = 48;
  for (const p of places) {
    const d = Math.max(Math.abs(p.x - spot.x), Math.abs(p.z - spot.z));
    if (d < best) [near, best] = [p, d];
  }
  const floor = spot.level > 0 ? `, floor ${spot.level}` : "";
  return `${near ? `${best > 8 ? "Near " : ""}${near.name}` : `${spot.x}, ${spot.z}`}${floor}`;
}

function stepText(leg: Leg, next: Leg | undefined, run: boolean, places: readonly Place[]): string {
  if (leg.kind === "walk") {
    const where = !next ? "to the end" : next.kind === "link" ? `to the ${next.thing.toLowerCase().replace(/^the /, "")}` : "to where you can teleport";
    return `${run ? "Run" : "Walk"} ${leg.tiles} tile${leg.tiles === 1 ? "" : "s"} ${where}${leg.doors > 0 ? `, through ${leg.doors} door${leg.doors === 1 ? "" : "s"}` : ""}`;
  }
  if (leg.kind === "teleport") return leg.spell ? `Cast ${leg.name}` : `Rub the ${leg.name.toLowerCase()}`;
  // A ship or a glider: say where it goes. A dungeon is 6400 from what is above it, and no journey.
  const far = Math.max(Math.abs(leg.to.x - leg.from.x), Math.abs((leg.to.z % 6400) - (leg.from.z % 6400))) > 100;
  const where = far ? nameSpot(leg.to, places) : "";
  return `${leg.verb.replaceAll("-", " ")} ${leg.thing}${where && !/^\d/.test(where) ? `, to ${where.replace(/^Near /, "near ")}` : ""}`;
}

type Props = {
  query: MapQuery;
  set: (patch: Partial<MapQuery>) => void;
  state: RouteState;
  places: readonly Place[];
  levels: Levels;
  onShow: (spot: Spot) => void;
  onStop: (spot: Spot) => void;
  onRetry: () => void;
};

/**
 * The route planner. While it is open a click on the map adds a stop, so a
 * route is as many clicks as it has stops; they are listed here in order.
 */
export default function RoutePanel({ query, set, state, places, levels, onShow, onStop, onRetry }: Props) {
  const { stops } = query;
  const swap = (i: number, j: number) => {
    const next = [...stops];
    [next[i], next[j]] = [next[j], next[i]];
    set({ stops: next });
  };
  const routes = state.kind === "found" ? state.routes : null;
  const needs = [...new Map((routes ?? []).flatMap((r) => r.needs.map((n) => [n.key, n] as const))).values()];
  const toggle = (o: (typeof OFF)[number]) => (
    <label key={o}>
      <input type="checkbox" checked={!query.off.includes(o)} onChange={(e) => set({ off: e.target.checked ? query.off.filter((x) => x !== o) : [...query.off, o] })} /> {OFF_LABELS[o]}
    </label>
  );
  return (
    <div className={m.panel} data-panel>
      <ol className={m.stops}>
        {stops.map((stop, i) => (
          <li key={i}>
            <span className={`${m.stop} ${i === 0 ? m.first : i === stops.length - 1 ? m.last : ""}`}>{i + 1}</span>
            <button type="button" className={`${s.linkBtn} ${m.stopName}`} title="Show it on the map" onClick={() => onShow(stop)}>
              {nameSpot(stop, places)}
            </button>
            <button type="button" className={m.small} aria-label={`Move stop ${i + 1} up`} title="Sooner" disabled={i === 0} onClick={() => swap(i, i - 1)}>
              ▲
            </button>
            <button type="button" className={m.small} aria-label={`Move stop ${i + 1} down`} title="Later" disabled={i === stops.length - 1} onClick={() => swap(i, i + 1)}>
              ▼
            </button>
            <button type="button" className={m.small} aria-label={`Remove stop ${i + 1}`} title="Remove" onClick={() => set({ stops: stops.filter((_, j) => j !== i) })}>
              ×
            </button>
          </li>
        ))}
        {stops.length < MAX_STOPS ? (
          <li>
            <span className={m.stop}>{stops.length + 1}</span>
            <Picker
              label={stops.length === 0 ? "Where the route starts" : "Next stop"}
              placeholder={stops.length === 0 ? "Start: click the map, or a name" : "Next: click the map, or a name"}
              items={places}
              id={(p) => `${p.name}-${p.x}-${p.z}`}
              text={(p) => p.name}
              detail={(p) => AREAS[areaOf(p.x, p.z)]?.name.toLowerCase()}
              onPick={(p) => {
                const spot = { x: p.x, z: p.z, level: 0 };
                onStop(spot);
                onShow(spot);
              }}
            />
          </li>
        ) : null}
      </ol>
      {stops.length > 0 ? (
        <p className={m.links}>
          {stops.length > 1 ? (
            <>
              <button type="button" className={s.linkBtn} onClick={() => set({ stops: [...stops].reverse() })}>
                Turn it round
              </button>
              {stops.length < MAX_STOPS && String(Object.values(stops[0])) !== String(Object.values(stops.at(-1)!)) ? (
                <button type="button" className={s.linkBtn} onClick={() => set({ stops: [...stops, stops[0]] })}>
                  And back
                </button>
              ) : null}
            </>
          ) : null}
          <button type="button" className={s.linkBtn} onClick={() => set({ stops: [], avoid: [] })}>
            Clear
          </button>
        </p>
      ) : null}

      <section className={m.can}>
        <h3 className={s.h3}>What you can use</h3>
        <LevelsFrom levels={levels} onWho={(who) => set({ who })} />
        {levels.level && !query.off.includes("levels") ? (
          <p className={m.levels}>
            {ROUTE_SKILLS.map(([skill, name, category]) => (
              <span key={skill} title={name}>
                <SkillIcon stat={statOfCategory(category)} />
                {levels.level!(skill)}
              </span>
            ))}
          </p>
        ) : null}
        <div className={m.toggles}>{OFF.map(toggle)}</div>
      </section>

      <div aria-live="polite">
        {state.kind === "looking" ? <p className={s.dim}>Finding the quickest way…</p> : null}
        {state.kind === "nowhere" ? (
          <p className={s.warn}>
            No way from {state.leg + 1} to {state.leg + 2}
            {query.avoid.length > 0 || query.off.length > 0 || (levels.level !== null && !query.off.includes("levels")) ? " with these settings" : " that this map knows of"}.
          </p>
        ) : null}
        {state.kind === "failed" ? (
          <p>
            The route data didn’t load.{" "}
            <button type="button" className={s.linkBtn} onClick={onRetry}>
              Try again
            </button>
          </p>
        ) : null}
        {routes ? (
          <p className={m.total}>
            <b>{time(sum(routes, "ticks"))}</b> <span className={s.dim}>{sum(routes, "tiles").toLocaleString("en-GB")} tiles on foot</span>
          </p>
        ) : null}
        {needs.length > 0 ? (
          <p className={m.chips}>
            <span className={s.dim}>You need:</span>
            {needs.map((n) => (
              <button key={n.key} type="button" title="Find a way without it" onClick={() => set({ avoid: [...query.avoid, n.key] })}>
                {n.label} ×
              </button>
            ))}
          </p>
        ) : null}
        {query.avoid.length > 0 ? (
          <p className={m.chips}>
            <span className={s.dim}>Without:</span>
            {query.avoid.map((a) => (
              <button key={a} type="button" title="Allow it again" onClick={() => set({ avoid: query.avoid.filter((x) => x !== a) })}>
                {a} ×
              </button>
            ))}
          </p>
        ) : null}
        {routes?.map((route, i) => (
          <section key={i}>
            {routes.length > 1 ? (
              <h3 className={m.leg}>
                {i + 1} to {i + 2} <span>{time(route.ticks)}</span>
              </h3>
            ) : null}
            <Steps places={places} route={route} run={!query.off.includes("run")} onShow={onShow} />
          </section>
        ))}
      </div>

      <details className={m.about}>
        <summary>What this counts</summary>
        <p>
          The quickest way by the game’s own collision map and scripts: every step, door, ladder, ship, shortcut and teleport, in game ticks. Running assumes your energy lasts. It can’t see
          monsters, and leaves out places you reach only during a quest.
        </p>
      </details>
    </div>
  );
}

function Steps({ places, route, run, onShow }: { places: readonly Place[]; route: Route; run: boolean; onShow: (spot: Spot) => void }) {
  return (
    <ol className={m.steps}>
      {route.legs.map((leg, i) => (
        <li key={i}>
          <button type="button" onClick={() => onShow(leg.kind === "walk" ? leg.from : leg.to)}>
            {stepText(leg, route.legs[i + 1], run, places)}
          </button>
          <span className={s.dim}>{time(leg.ticks)}</span>
        </li>
      ))}
    </ol>
  );
}
