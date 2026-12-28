"use client";

import { useId, useState } from "react";

import s from "../Play.module.css";
import r from "./Reference.module.css";

/**
 * The search and the list every reference tool shares: a box that filters as
 * it is typed into, the rest of the filters behind one button, headings that
 * sort and pages of rows. The address holds what is chosen, so a view that
 * uses these must not be keyed on its address: that would empty the box.
 */

/** A box typed into freely, which also follows a change made elsewhere. */
export function LiveSearch({ value, label, max = 64, onSearch, onEnter }: { value: string; label: string; max?: number; onSearch: (text: string) => void; onEnter?: (text: string) => void }) {
  const [text, setText] = useState(value);
  const [was, setWas] = useState(value);
  if (value !== was) {
    setWas(value);
    // The address keeps no space at the end, and the next word needs it.
    if (value !== text.trim()) setText(value);
  }
  return (
    <input
      className={s.input}
      type="search"
      value={text}
      maxLength={max}
      placeholder={label}
      aria-label={label}
      autoComplete="off"
      onChange={(e) => {
        setText(e.target.value);
        if (e.target.value.trim() !== value) onSearch(e.target.value.trim());
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") onEnter?.(text.trim());
      }}
    />
  );
}

/** `on`: how many of the filters behind the button are set. */
export function Finder({ value, label, max, on, onSearch, children }: { value: string; label: string; max?: number; on: number; onSearch: (text: string) => void; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={r.finder} role="search">
      <div className={r.finderTop}>
        <LiveSearch value={value} label={label} max={max} onSearch={onSearch} />
        {children ? (
          <button type="button" className={s.btn} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            Filters{on > 0 ? ` (${on})` : ""}
          </button>
        ) : null}
      </div>
      <div id={id} className={r.choices} hidden={!open || !children}>
        {children}
      </div>
    </div>
  );
}

/** Which of a few lists, or ways of looking, a pane shows: drawn the same in every tool. */
export function Tabs<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: readonly (readonly [T, string])[]; onPick: (value: T) => void }) {
  return (
    <div className={s.seg} role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onPick(key)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: readonly (readonly [T, string])[]; onPick: (value: T) => void }) {
  return (
    <label className={r.choice}>
      <span className={s.dim}>{label}</span>
      <select className={`${s.input} ${r.select}`} value={value} onChange={(e) => onPick(e.target.value as T)}>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** What the list below holds, and the way back to all of it. */
export function Heading({ children, onClear }: { children: React.ReactNode; onClear: (() => void) | null }) {
  return (
    <p className={r.heading} role="status">
      {children}
      {onClear ? (
        <>
          {" · "}
          <button type="button" className={s.linkBtn} onClick={onClear}>
            Clear
          </button>
        </>
      ) : null}
    </p>
  );
}

export type Order = { readonly sort: string; readonly dir: 1 | -1 };

export function SortHead({ by, sort, label, right, className = "", first = 1, set }: { className?: string; by: Order; sort: string; label: string; right?: boolean; first?: 1 | -1; set: (order: Order) => void }) {
  const current = by.sort === sort;
  return (
    <th className={`${right ? s.r : ""} ${className}`} aria-sort={current ? (by.dir === 1 ? "ascending" : "descending") : undefined}>
      <button type="button" className={`${r.sort} ${current ? r.sorted : ""}`} onClick={() => set({ sort, dir: current ? (by.dir === 1 ? -1 : 1) : first })}>
        {label}
        {current ? (by.dir === 1 ? " ▲" : " ▼") : null}
      </button>
    </th>
  );
}

export const PAGE_ROWS = 100;
const pagesOf = (total: number) => Math.max(1, Math.ceil(total / PAGE_ROWS));

export function pageOf<T>(rows: readonly T[], page: number): readonly T[] {
  const at = Math.min(page, pagesOf(rows.length));
  return rows.slice((at - 1) * PAGE_ROWS, at * PAGE_ROWS);
}

export function Pager({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) {
  const pages = pagesOf(total);
  if (pages === 1) return null;
  const at = Math.min(page, pages);
  return (
    <div className={r.pager}>
      <button type="button" className={s.btn} disabled={at <= 1} onClick={() => onPage(at - 1)}>
        Previous
      </button>
      <span className={s.dim}>
        Page {at} of {pages}
      </span>
      <button type="button" className={s.btn} disabled={at >= pages} onClick={() => onPage(at + 1)}>
        Next
      </button>
    </div>
  );
}
