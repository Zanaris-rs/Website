"use client";

/* eslint-disable @next/next/no-img-element -- the kit's pixel sprites, at their exact size */

import { useEffect, useMemo, useState } from "react";

import { type GoItem, goItems } from "@/lib/play/goto";
import { useModKey } from "@/lib/play/keys";
import { nameFragment, type Names } from "@/lib/play/names";
import type { SidebarSection } from "@/lib/play/sidebar";

import * as I from "./Glyphs";
import { iconFor } from "./icons";
import sb from "./Sidebar.module.css";

/** How long typing rests before the names are asked for. */
const REST_MS = 150;

/**
 * The players and clans whose names hold what was typed, from
 * `/api/play/names`; null until they come for this very text, so a slow
 * answer for "fi" never lands under "fish".
 */
function useNames(typed: string): Names | null {
  const wanted = nameFragment(typed) === null ? null : typed.trim();
  const [got, setGot] = useState<{ q: string; names: Names } | null>(null);
  useEffect(() => {
    if (wanted === null) return;
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/play/names?q=${encodeURIComponent(wanted)}`, { signal: abort.signal })
        .then((r) => (r.ok ? (r.json() as Promise<Names>) : null))
        .then((names) => names && setGot({ q: wanted, names }))
        .catch(() => {});
    }, REST_MS);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [wanted]);
  return got && got.q === wanted ? got.names : null;
}

/** Where a choice opens: the pane you were reading, a new pane, or a new tab. */
export type GoHow = "here" | "pane" | "tab";

/**
 * Go to anything (Ctrl+K): type a place, a player or a clan. Enter opens it
 * in the pane you were last reading, Shift+Enter in a new pane, Ctrl+Enter
 * (⌘ on a Mac) in a new tab.
 */
export default function GoTo({ sections, onGo, onClose }: { sections: readonly SidebarSection[]; onGo(item: GoItem, how: GoHow): void; onClose(): void }) {
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const mod = useModKey();
  const names = useNames(typed);
  const items = useMemo(() => goItems(sections, typed, names ?? undefined), [sections, typed, names]);
  const shown = Math.min(at, Math.max(0, items.length - 1));

  return (
    <div className={sb.goScrim} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={sb.goBox} role="dialog" aria-modal="true" aria-label="Go to anything">
        <div className={sb.goField}>
          <I.Search size={16} />
          <input
            className={sb.goInput}
            autoFocus
            value={typed}
            placeholder="A place, a player or a clan"
            aria-label="Go to"
            aria-controls="play-goto-list"
            aria-activedescendant={items[shown] ? `play-goto-${shown}` : undefined}
            onChange={(e) => {
              setTyped(e.target.value);
              setAt(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                if (items.length) setAt((shown + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length);
              } else if (e.key === "Enter" && items[shown]) {
                e.preventDefault();
                onGo(items[shown], e.ctrlKey || e.metaKey ? "tab" : e.shiftKey ? "pane" : "here");
              }
            }}
          />
        </div>
        <div className={sb.goList} role="listbox" id="play-goto-list">
          {items.length === 0 ? <p className={sb.goNone}>Nothing by that name. A player’s name is 12 letters or fewer.</p> : null}
          {items.map((item, i) => (
            <div
              key={item.key}
              id={`play-goto-${i}`}
              role="option"
              aria-selected={i === shown}
              className={sb.goItem}
              onMouseMove={() => setAt(i)}
              onClick={(e) => onGo(item, e.ctrlKey || e.metaKey ? "tab" : e.shiftKey ? "pane" : "here")}
            >
              <img src={item.icon === "game" ? "/play/img/appicon.png" : iconFor(item.icon)} alt="" />
              <span className={sb.goLabel}>{item.label}</span>
              <span className={sb.goHint}>{item.hint}</span>
            </div>
          ))}
        </div>
        <p className={sb.goFoot}>
          <kbd>Enter</kbd> the pane you were reading · <kbd>Shift</kbd>+<kbd>Enter</kbd> a new pane · <kbd>{mod}</kbd>+<kbd>Enter</kbd> a new tab
        </p>
      </div>
    </div>
  );
}
