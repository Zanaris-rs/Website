"use client";

import ItemIcon from "@/components/game/ItemIcon";
import { GROUPS, type Kind } from "@/lib/map/kinds";

import s from "../Play.module.css";
import m from "./Map.module.css";

/** The map's key: every kind of place, each pressed to mark all of them. */
export default function PlacesPanel({ kinds, marked, symbols, onToggle, onStep, at, onClear }: { kinds: readonly Kind[]; marked: readonly string[]; symbols: readonly (string | undefined)[]; onToggle: (kind: Kind) => void; /** To the next of a kind, or the one before. */ onStep: (kind: Kind, by: 1 | -1) => void; /** Which one it is at, by kind. */ at: Readonly<Record<string, number>>; onClear: () => void }) {
  return (
    <div className={m.panel} data-panel>
      <p className={s.dim}>
        Pick any to ring them on the map. Pick it again to go to the next one.
        {marked.length > 0 ? (
          <>
            {" "}
            <button type="button" className={s.linkBtn} onClick={onClear}>
              Clear {marked.length}
            </button>
          </>
        ) : null}
      </p>
      {GROUPS.map((group) => {
        const list = kinds.filter((k) => k.group === group);
        if (list.length === 0) return null;
        return (
          <section key={group} className={m.kinds}>
            <h3 className={s.h3}>{group}</h3>
            {list.map((kind) => (
              <div key={kind.name} className={marked.includes(kind.name) ? m.on : undefined}>
              <button type="button" className={m.kind} title={marked.includes(kind.name) ? "To the next one" : "Ring them on the map"} onClick={() => (marked.includes(kind.name) ? onStep(kind, 1) : onToggle(kind))}>
                <span className={m.kindIcon}>
                  {kind.item !== null ? (
                    <ItemIcon id={kind.item} size={20} />
                  ) : symbols[kind.symbol!] ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a data address the map worker drew
                    <img src={symbols[kind.symbol!]} width={15} height={15} alt="" />
                  ) : null}
                </span>
                {kind.name}
                <span className={s.dim}>{marked.includes(kind.name) && at[kind.name] !== undefined ? `${at[kind.name] + 1} of ${kind.at.length}` : kind.at.length}</span>
              </button>
              {marked.includes(kind.name) ? (
                <>
                  <button type="button" className={m.small} aria-label={`${kind.name}: the one before`} title="The one before" onClick={() => onStep(kind, -1)}>
                    ◀
                  </button>
                  <button type="button" className={m.small} aria-label={`${kind.name}: the next one`} title="The next one" onClick={() => onStep(kind, 1)}>
                    ▶
                  </button>
                  <button type="button" className={m.small} aria-label={`${kind.name}: stop ringing them`} title="Stop ringing them" onClick={() => onToggle(kind)}>
                    ×
                  </button>
                </>
              ) : null}
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
