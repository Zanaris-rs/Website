"use client";

/* eslint-disable @next/next/no-img-element -- the kit's pixel sprites, at their exact size */

import type { SidebarEntry, SidebarSection } from "@/lib/play/sidebar";

import * as I from "./Glyphs";
import { iconFor } from "./icons";
import st from "./Stage.module.css";

type Props = {
  sections: readonly SidebarSection[];
  lit: string | null;
  /** Folded to a column of icons, their names as tooltips. */
  folded: boolean;
  /** Folded for room rather than by the player: it can't open until there is room. */
  foldedForRoom: boolean;
  /** Counts beside an entry: unread messages, new chat lines, finished timers. */
  counts: Readonly<Record<string, number>>;
  /** The drawer's open tab, lit like a place. */
  drawer: string | null;
  /** `newTab`: a ctrl-, ⌘- or middle-click, for a place in a new tab. */
  onPick(entry: SidebarEntry, newTab: boolean): void;
  onFold(folded: boolean): void;
  /** Its column's width; none in a sheet. */
  width?: number;
  /** Drawn in a sheet (a phone): no folding. */
  sheet?: boolean;
};

/** Every place in one list, your own things first: the stage's sidebar. */
export default function StageSidebar({ sections, lit, folded, foldedForRoom, counts, drawer, onPick, onFold, width, sheet = false }: Props) {
  const small = folded && !sheet;
  return (
    <nav className={`${st.sidebar} ${small ? st.sidebarFolded : ""} ${sheet ? st.sidebarSheet : ""}`} style={width === undefined ? undefined : { width }} aria-label="All places">
      {sections.map((section) => (
        <div key={section.title} className={st.sideSection}>
          {small ? <div className={st.sideRule} aria-hidden /> : <div className={st.sideTitle}>{section.title}</div>}
          {section.entries.map((entry) => {
            const on = entry.drawer ? drawer === entry.drawer : lit === entry.id;
            const count = counts[entry.id] ?? 0;
            return (
              <button
                key={entry.id}
                type="button"
                className={st.sideItem}
                aria-current={on ? "page" : undefined}
                title={small ? `${entry.label}${count ? ` (${count})` : ""}` : undefined}
                onClick={(e) => onPick(entry, e.ctrlKey || e.metaKey)}
                onAuxClick={(e) => {
                  if (e.button === 1 && entry.address) {
                    e.preventDefault();
                    onPick(entry, true);
                  }
                }}
              >
                <img src={iconFor(entry.tool)} alt="" />
                {small ? null : <span className={st.sideLabel}>{entry.label}</span>}
                {count ? <span className={small ? st.sideDot : st.sideCount}>{small ? "" : count}</span> : null}
              </button>
            );
          })}
        </div>
      ))}
      {sheet ? null : (
        <button
          type="button"
          className={st.sideFold}
          disabled={folded && foldedForRoom}
          title={folded ? (foldedForRoom ? "No room to open the list: the window is narrow" : "Show the names") : "Fold the list to icons"}
          aria-label={folded ? "Open the list" : "Fold the list"}
          onClick={() => onFold(!folded)}
        >
          <I.NavArrow forward={folded} size={16} />
          {small ? null : <span>Fold</span>}
        </button>
      )}
    </nav>
  );
}
