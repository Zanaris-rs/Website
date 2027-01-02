"use client";

/* eslint-disable @next/next/no-img-element -- the kit's pixel sprites, at their exact size */

import { Fragment, useEffect, useMemo, useRef, useState } from "react";

import { type Found, type GoItem, goItems, GROUP_TITLES, stillFound } from "@/lib/play/goto";
import { normal } from "@/lib/play/match";
import { useEscape } from "@/lib/play/escape";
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
function useNames(typed: string): [Names | null, boolean] {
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
  // Still coming: the answer for this very text isn't here yet.
  return [got && got.q === wanted ? got.names : null, wanted !== null && got?.q !== wanted];
}

/**
 * The monsters, items, quests and shops that answer what was typed, from
 * `/api/play/find`. While the answer to this very text is on its way, the
 * last answer stays, less the rows that no longer answer it, so the list
 * doesn't blink at every letter and Enter never opens what the box no longer
 * says.
 */
function useFound(typed: string): [Found | null, boolean] {
  const q = normal(typed);
  const wanted = q.length >= 2 ? q : null;
  const [got, setGot] = useState<{ q: string; found: Found } | null>(null);
  useEffect(() => {
    if (wanted === null) return;
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/play/find?q=${encodeURIComponent(wanted)}`, { signal: abort.signal })
        .then((r) => (r.ok ? (r.json() as Promise<Found>) : null))
        .then((found) => found && setGot({ q: wanted, found }))
        .catch(() => {});
    }, REST_MS);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [wanted]);
  const coming = wanted !== null && got?.q !== wanted;
  if (wanted === null || got === null) return [null, coming];
  return [got.q === wanted ? got.found : stillFound(got.found, typed), coming];
}

/**
 * Where a choice opens: "here" is the plain choice (Enter, a click), which
 * the app opens as a page in the pane you are reading; a new pane (Shift) or
 * a new tab (Ctrl or ⌘).
 */
export type GoHow = "here" | "pane" | "tab";

const howOf = (e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): GoHow => (e.ctrlKey || e.metaKey ? "tab" : e.shiftKey ? "pane" : "here");

/**
 * Go to anything (Ctrl+K): type a place, a monster, an item, a quest, a shop,
 * a player or a clan. Enter looks at it, Shift+Enter keeps it as a pane,
 * Ctrl+Enter (⌘ on a Mac) opens it in a new tab. Escape closes it wherever
 * the focus is, and Tab stays inside it.
 */
export default function GoTo({ sections, onGo, onClose }: { sections: readonly SidebarSection[]; onGo(item: GoItem, how: GoHow): void; onClose(): void }) {
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const mod = useModKey();
  const [names, namesComing] = useNames(typed);
  const [found, foundComing] = useFound(typed);
  const searching = namesComing || foundComing;
  // Enter pressed before the answers came, on a guess (a search of the logs) or nothing:
  // it waits for them, then takes the first, so "lobster" then Enter is the lobster.
  const [waiting, setWaiting] = useState<GoHow | null>(null);
  const items = useMemo(() => goItems(sections, typed, names ?? undefined, found ?? undefined), [sections, typed, names, found]);
  const shown = Math.min(at, Math.max(0, items.length - 1));
  const box = useRef<HTMLDivElement>(null);
  const headed = new Set(items.map((i) => i.group)).size > 1;

  // Escape closes the box even when the focus has left the field (a click
  // on the list, a heading), and nothing under it (`lib/play/escape.ts`).
  useEscape(true, onClose);

  const went = useRef(false);
  useEffect(() => {
    if (waiting === null || searching || went.current || !items[0]) return;
    // Going closes the box; the flag keeps a second render from going twice.
    went.current = true;
    onGo(items[0], waiting);
  }, [waiting, searching, items, onGo]);

  return (
    <div className={sb.goScrim} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        className={sb.goBox}
        role="dialog"
        aria-modal="true"
        aria-label="Go to anything"
        // A click on the list keeps the typing in the field, so the arrows and Enter still work.
        onMouseDown={(e) => {
          if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
        }}
        onKeyDown={(e) => {
          if (e.key !== "Tab") return;
          // Tab goes round what the box holds and never out of it.
          const stops = [...(box.current?.querySelectorAll<HTMLElement>("input, button, a[href], [tabindex]:not([tabindex='-1'])") ?? [])];
          e.preventDefault();
          if (stops.length === 0) return;
          const from = stops.indexOf(document.activeElement as HTMLElement);
          stops[(from + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus();
        }}
      >
        <div className={sb.goField}>
          <I.Search size={16} />
          <input
            className={sb.goInput}
            autoFocus
            value={typed}
            placeholder="A place, monster, item, quest, shop or player"
            aria-label="Go to"
            aria-controls="play-goto-list"
            aria-activedescendant={items[shown] ? `play-goto-${shown}` : undefined}
            onChange={(e) => {
              setTyped(e.target.value);
              setAt(0);
              setWaiting(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                if (items.length) setAt((shown + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length);
              } else if (e.key === "Enter") {
                e.preventDefault();
                const guess = !items[shown] || items[shown].key.startsWith("find:");
                if (searching && shown === 0 && guess) setWaiting(howOf(e));
                else if (items[shown]) onGo(items[shown], howOf(e));
              }
            }}
          />
        </div>
        <div className={sb.goList} role="listbox" id="play-goto-list">
          {searching && (waiting !== null || items.length === 0) ? <p className={sb.goNone}>Looking…</p> : items.length === 0 ? <p className={sb.goNone}>Nothing by that name. A player’s name is 12 letters or fewer.</p> : null}
          {items.map((item, i) => (
            <Fragment key={item.key}>
              {headed && item.group && item.group !== items[i - 1]?.group ? (
                <div className={sb.goGroup} role="presentation">
                  {GROUP_TITLES[item.group]}
                </div>
              ) : null}
              <div
                id={`play-goto-${i}`}
                role="option"
                aria-selected={i === shown}
                className={sb.goItem}
                onMouseMove={() => setAt(i)}
                onClick={(e) => onGo(item, howOf(e))}
              >
                <img src={item.sprite ?? (item.icon === "game" ? "/play/img/appicon.png" : iconFor(item.icon))} alt="" />
                <span className={sb.goLabel}>{item.label}</span>
                <span className={sb.goHint}>{item.hint}</span>
              </div>
            </Fragment>
          ))}
        </div>
        <p className={sb.goFoot}>
          <kbd>Enter</kbd> open · <kbd>Shift</kbd>+<kbd>Enter</kbd> new pane · <kbd>{mod}</kbd>+<kbd>Enter</kbd> new tab
        </p>
      </div>
    </div>
  );
}
