"use client";

import ItemIcon from "@/components/game/ItemIcon";
import { GROUPS, type Kind } from "@/lib/map/kinds";

import s from "../Play.module.css";
import m from "./Map.module.css";

/** The map's key: every kind of place, each pressed to mark all of them. */
export default function PlacesPanel({ kinds, marked, symbols, onToggle, onClear }: { kinds: readonly Kind[]; marked: readonly string[]; symbols: readonly (string | undefined)[]; onToggle: (kind: Kind) => void; onClear: () => void }) {
  return (
    <div className={m.panel} data-panel>
      <p className={s.dim}>
        Pick any to ring them on the map.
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
              <button key={kind.name} type="button" aria-pressed={marked.includes(kind.name)} onClick={() => onToggle(kind)}>
                <span className={m.kindIcon}>
                  {kind.item !== null ? (
                    <ItemIcon id={kind.item} size={20} />
                  ) : symbols[kind.symbol!] ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a data address the map worker drew
                    <img src={symbols[kind.symbol!]} width={15} height={15} alt="" />
                  ) : null}
                </span>
                {kind.name}
                <span className={s.dim}>{kind.at.length}</span>
              </button>
            ))}
          </section>
        );
      })}
    </div>
  );
}
