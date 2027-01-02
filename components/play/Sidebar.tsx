"use client";

/* eslint-disable @next/next/no-img-element -- the kit's pixel sprites, at their exact size */

import { useModKey } from "@/lib/play/keys";
import type { SidebarEntry, SidebarSection } from "@/lib/play/sidebar";

import * as I from "./Glyphs";
import { iconFor } from "./icons";
import sb from "./Sidebar.module.css";

/** How a click asks for a place: the sidebar's own way (a pane of its own), a new pane, or a new tab. */
export type PickHow = "default" | "pane" | "tab";

type Props = {
  sections: readonly SidebarSection[];
  /** The entries whose pane is open in this tab. */
  lit: ReadonlySet<string>;
  /** The entry the Look is showing, outlined: open, but not kept. */
  looking?: string | null;
  /** Folded to a column of icons, their names as tooltips. */
  folded: boolean;
  /** Folded for room rather than by the player: it can't open until there is room. */
  foldedForRoom: boolean;
  /** Counts beside an entry: unread messages, new chat lines, finished timers. */
  counts: Readonly<Record<string, number>>;
  onPick(entry: SidebarEntry, how: PickHow): void;
  /** Right-click on an entry, at a point on the screen. */
  onMenu(entry: SidebarEntry, x: number, y: number): void;
  /** The entry under the pointer, for the dashed box of where it would open. */
  onHover?(entry: SidebarEntry | null): void;
  onFold(folded: boolean): void;
  /** Go to anything (Ctrl+K). */
  onFind(): void;
  /** Drawn in a sheet (a phone): no folding. */
  sheet?: boolean;
};

const ICON_OF = (entry: SidebarEntry) => (entry.helper === "game" ? "/play/img/appicon.png" : iconFor(entry.tool));

/**
 * Every kind of pane in one list, your own things first. Click opens one in
 * a pane of its own; ctrl- or ⌘-click in a new tab; right-click for the rest.
 * The fold and Go to sit at the top, where nothing else on the page covers them.
 */
export default function Sidebar({ sections, lit, looking = null, folded, foldedForRoom, counts, onPick, onMenu, onHover, onFold, onFind, sheet = false }: Props) {
  const small = folded && !sheet;
  const mod = useModKey();
  return (
    <nav className={`${sb.sidebar} ${small ? sb.sidebarFolded : ""} ${sheet ? sb.sidebarSheet : ""}`} style={sheet ? undefined : { width: small ? 48 : 208 }} aria-label="Everything you can open">
      <div className={sb.sideHead}>
        <button type="button" className={sb.sideFind} title={`Go to anything: a player, a clan, a page (${mod}${mod === "Ctrl" ? "+" : ""}K)`} aria-label="Go to anything" onClick={onFind}>
          <I.Search size={14} />
          {small ? null : (
            <>
              <span>Go to…</span>
              <kbd>{mod} K</kbd>
            </>
          )}
        </button>
        {sheet ? null : (
          <button
            type="button"
            className={sb.sideFold}
            disabled={folded && foldedForRoom}
            title={folded ? (foldedForRoom ? "No room to open the list: the window is narrow" : "Show the names") : "Fold the list to icons"}
            aria-label={folded ? "Open the list" : "Fold the list"}
            aria-expanded={!folded}
            onClick={() => onFold(!folded)}
          >
            <I.NavArrow forward={folded} size={16} />
          </button>
        )}
      </div>
      {sections.map((section) => (
        <div key={section.title} className={sb.sideSection}>
          {small ? <div className={sb.sideRule} aria-hidden /> : <div className={sb.sideTitle}>{section.title}</div>}
          {section.entries.map((entry) => {
            const on = lit.has(entry.id);
            const count = counts[entry.id] ?? 0;
            return (
              <button
                key={entry.id}
                type="button"
                className={sb.sideItem}
                aria-current={on ? "page" : undefined}
                data-looking={!on && looking === entry.id ? "" : undefined}
                title={`${entry.label}${count ? ` (${count})` : ""}${on ? ": kept as a pane, click to show it" : entry.helper ? "" : " · click to look, Shift-click to keep as a pane"} · right-click for more`}
                onClick={(e) => onPick(entry, e.ctrlKey || e.metaKey ? "tab" : e.shiftKey ? "pane" : "default")}
                onAuxClick={(e) => {
                  if (e.button !== 1) return;
                  e.preventDefault();
                  onPick(entry, "pane");
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onMenu(entry, e.clientX, e.clientY);
                }}
                onMouseEnter={() => onHover?.(entry)}
                onMouseLeave={() => onHover?.(null)}
                onFocus={() => onHover?.(entry)}
                onBlur={() => onHover?.(null)}
              >
                <img src={ICON_OF(entry)} alt="" draggable={false} />
                {small ? null : <span className={sb.sideLabel}>{entry.label}</span>}
                {count ? <span className={small ? sb.sideDot : sb.sideCount}>{small ? "" : count}</span> : null}
              </button>
            );
          })}
        </div>
      ))}
      {small || sheet ? null : (
        <div className={sb.sideArt} aria-hidden>
          <div className={`${sb.sideArtScene} ${sb.sideArtMoonrise}`} />
        </div>
      )}
    </nav>
  );
}
