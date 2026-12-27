"use client";

import { useState } from "react";

import { AREAS, areaOf, OFF, type MapQuery, type Spot } from "@/lib/map/areas";
import type { Leg, Options, Route } from "@/lib/nav/route";
import { TICK_MS } from "@/lib/nav/route";
import type { PlayAccount } from "@/lib/play/account";
import { SKILLS } from "@/lib/calc/query";

import { duration, LevelsFrom, Picker } from "../calc/parts";
import s from "../Play.module.css";
import m from "./Map.module.css";
import type { MapInfo } from "./tiles";
import type { RouteState } from "./useRoute";

type Place = MapInfo["labels"][number];
export type End = "from" | "to";

const time = (ticks: number) => duration((ticks * TICK_MS) / 1000);
const OFF_LABELS: Readonly<Record<(typeof OFF)[number], string>> = { run: "Run", members: "Members", spells: "Teleport spells", jewellery: "Teleport jewellery" };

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

export default function RoutePanel({
  query,
  set,
  state,
  places,
  picking,
  setPicking,
  onShow,
  onLevels,
  haveLevels,
  account,
  onRetry,
}: {
  query: MapQuery;
  set: (patch: Partial<MapQuery>) => void;
  state: RouteState;
  places: readonly Place[];
  picking: End | null;
  setPicking: (end: End | null) => void;
  onShow: (spot: Spot) => void;
  onLevels: (levels: Options["levels"]) => void;
  haveLevels: boolean;
  account: PlayAccount | null;
  onRetry: () => void;
}) {
  return (
    <div className={m.route} data-route>
      {(["from", "to"] as const).map((end) => {
        const spot = query[end];
        return (
          <div key={end} className={m.end}>
            <span className={s.dim}>{end === "from" ? "From" : "To"}</span>
            {spot ? (
              <>
                <button type="button" className={s.linkBtn} onClick={() => onShow(spot)}>
                  {nameSpot(spot, places)}
                </button>
                <button type="button" className={s.linkBtn} aria-label={`Clear ${end}`} onClick={() => set({ [end]: null })}>
                  Clear
                </button>
              </>
            ) : (
              <>
                <Picker
                  label={end === "from" ? "Start of the route" : "End of the route"}
                  placeholder="Place name"
                  items={places}
                  id={(p) => `${p.name}-${p.x}-${p.z}`}
                  text={(p) => p.name}
                  detail={(p) => AREAS[areaOf(p.x, p.z)]?.name.toLowerCase()}
                  onPick={(p) => {
                    const to = { x: p.x, z: p.z, level: 0 };
                    set({ [end]: to });
                    onShow(to);
                  }}
                />
                <button type="button" className={s.linkBtn} aria-pressed={picking === end} onClick={() => setPicking(picking === end ? null : end)}>
                  {picking === end ? "Click the map…" : "On the map"}
                </button>
              </>
            )}
          </div>
        );
      })}
      {query.from && query.to ? (
        <button type="button" className={s.linkBtn} onClick={() => set({ from: query.to, to: query.from })}>
          Swap them
        </button>
      ) : null}

      <div className={m.toggles}>
        {OFF.map((o) => (
          <label key={o}>
            <input type="checkbox" checked={!query.off.includes(o)} onChange={(e) => set({ off: e.target.checked ? query.off.filter((x) => x !== o) : [...query.off, o] })} /> {OFF_LABELS[o]}
          </label>
        ))}
      </div>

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

      <div aria-live="polite">
        {state.kind === "looking" ? <p className={s.dim}>Finding the quickest way…</p> : null}
        {state.kind === "nowhere" ? <p>No way there{query.avoid.length > 0 || query.off.length > 0 || haveLevels ? " with these settings" : " that this map knows of"}.</p> : null}
        {state.kind === "failed" ? (
          <p>
            The route data didn’t load.{" "}
            <button type="button" className={s.linkBtn} onClick={onRetry}>
              Try again
            </button>
          </p>
        ) : null}
        {state.kind === "found" ? <Steps places={places} route={state.route} run={!query.off.includes("run")} onShow={onShow} onAvoid={(key) => set({ avoid: [...query.avoid, key] })} /> : null}
      </div>

      <Levels account={account} onLevels={onLevels} haveLevels={haveLevels} />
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

function Steps({ places, route, run, onShow, onAvoid }: { places: readonly Place[]; route: Route; run: boolean; onShow: (spot: Spot) => void; onAvoid: (key: string) => void }) {
  return (
    <>
      <p className={m.total}>
        <b>{time(route.ticks)}</b> <span className={s.dim}>({route.tiles.toLocaleString("en-GB")} tiles on foot)</span>
      </p>
      {route.needs.length > 0 ? (
        <p className={m.chips}>
          <span className={s.dim}>You need:</span>
          {route.needs.map((n) => (
            <button key={n.key} type="button" title="Find a way without it" onClick={() => onAvoid(n.key)}>
              {n.label} ×
            </button>
          ))}
        </p>
      ) : null}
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
    </>
  );
}

function Levels({ account, onLevels, haveLevels }: { account: PlayAccount | null; onLevels: (levels: Options["levels"]) => void; haveLevels: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className={s.linkBtn} onClick={() => setOpen(true)}>
        {haveLevels ? "Levels are being checked" : "Only shortcuts I have the levels for"}
      </button>
    );
  }
  return (
    <div>
      <LevelsFrom
        account={account}
        onSkills={(skills) => {
          const levels: Record<string, number> = {};
          // Off the hiscores means too low to be ranked: taken as level 1.
          for (const [key, , category] of SKILLS) levels[key] = skills.find((k) => k.category === category)?.level ?? 1;
          onLevels(levels);
        }}
      />
      {haveLevels ? (
        <button type="button" className={s.linkBtn} onClick={() => onLevels({})}>
          Stop checking levels
        </button>
      ) : null}
    </div>
  );
}
