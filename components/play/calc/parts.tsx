"use client";

import { useId, useState } from "react";

import s from "../Play.module.css";
import c from "./Calc.module.css";
import type { Levels } from "./useLevels";

/** Whole numbers in the app's grouping, from XP held in tenths. */
export const fromTenths = (tenths: number) => (Math.round(tenths) / 10).toLocaleString("en-GB", { maximumFractionDigits: 1 });
export const count = (n: number) => Math.round(n).toLocaleString("en-GB");

/** Its spaces don't break, so a narrow column keeps a time on one line. */
export function duration(seconds: number): string {
  if (!Number.isFinite(seconds)) return "never";
  const text = (() => {
    if (seconds < 59.95) return `${seconds.toFixed(1)} s`;
    const whole = Math.round(seconds);
    const minutes = Math.floor(whole / 60);
    return minutes < 60 ? `${minutes} min ${whole % 60} s` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  })();
  return text.replaceAll(" ", "\u00a0");
}

/**
 * Whose levels a tool is using, and the way to use somebody else's. Yours are
 * there from the start when you are signed in. `changed`: some were typed
 * over, so going back to them is worth a button.
 */
export function LevelsFrom({ levels, changed = false, onWho }: { levels: Levels; changed?: boolean; onWho: (name: string) => void }) {
  const shown = levels.who?.replaceAll("_", " ") ?? "";
  const [typed, setTyped] = useState<string | null>(null);
  const text = {
    nobody: "Log in or name a player to fill these in.",
    looking: "Reading the hiscores…",
    failed: "The hiscores aren’t answering. Try again shortly.",
    none: levels.own ? "You aren’t on the hiscores yet." : `${shown} isn’t on the hiscores.`,
    found: "",
  }[levels.state];
  return (
    <div className={c.who}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const name = (typed ?? shown).trim();
          setTyped(null);
          onWho(name);
          levels.again();
        }}
      >
        <input className={s.input} type="search" value={typed ?? shown} maxLength={12} onChange={(e) => setTyped(e.target.value)} placeholder="Player name" aria-label="Whose levels" autoComplete="off" />
        <button type="submit" className={s.btn}>
          {changed && levels.who !== null ? "Use these levels" : "Look up"}
        </button>
      </form>
      <p className={c.note} role="status">
        {text}
      </p>
    </div>
  );
}

/**
 * A number box that is typed into freely and taken when it is left or Enter
 * is pressed, so an address never follows half a number.
 */
export function NumberBox({ value, low, high, label, onValue }: { value: number; low: number; high: number; label: string; onValue: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const take = () => {
    if (text === null) return;
    const n = Number(text.replaceAll(",", ""));
    setText(null);
    if (text.trim() !== "" && Number.isFinite(n)) onValue(Math.min(high, Math.max(low, Math.floor(n))));
  };
  return (
    <input
      className={`${s.input} ${c.number}`}
      inputMode="numeric"
      aria-label={label}
      value={text ?? value.toLocaleString("en-GB")}
      onFocus={(e) => {
        setText(String(value));
        const box = e.currentTarget;
        requestAnimationFrame(() => box.select());
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={take}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}

/**
 * A search box over a long list: type, then pick. `inline` lays the list out
 * under the box and shows it before anything is typed.
 */
export function Picker<T>({ label, placeholder, items, text, detail, id, onPick, icon, inline = false, onClose, all = items }: { /** What typing searches, when that is more than the list shows. */ all?: readonly T[]; icon?: (item: T) => React.ReactNode; inline?: boolean; onClose?: () => void; label: string; placeholder: string; items: readonly T[]; text: (item: T) => string; detail: (item: T) => React.ReactNode; id: (item: T) => string; onPick: (item: T) => void }) {
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const list = useId();
  const q = typed.trim().toLowerCase();
  const found = q ? all.filter((i) => text(i).toLowerCase().includes(q)).sort((a, b) => Number(!text(a).toLowerCase().startsWith(q)) - Number(!text(b).toLowerCase().startsWith(q))) : inline ? items : [];
  const shown = found.slice(0, inline ? 60 : 12);
  const pick = (item: T) => {
    onPick(item);
    setTyped("");
    setAt(0);
  };
  return (
    <div className={inline ? c.pickerInline : c.picker}>
      <input
        className={s.input}
        type="search"
        role="combobox"
        autoFocus={inline}
        aria-expanded={shown.length > 0}
        aria-controls={list}
        aria-activedescendant={shown[at] ? `${list}-${at}` : undefined}
        aria-label={label}
        placeholder={placeholder}
        value={typed}
        autoComplete="off"
        onChange={(e) => {
          setTyped(e.target.value);
          setAt(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const next = Math.min(shown.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)));
            setAt(next);
            document.getElementById(`${list}-${next}`)?.scrollIntoView({ block: "nearest" });
          } else if (e.key === "Enter" && shown[at]) {
            e.preventDefault();
            pick(shown[at]);
          } else if (e.key === "Escape") {
            // Clearing the field uses the key; so does closing a picker. Otherwise it is the window's.
            if (typed) {
              e.preventDefault();
              setTyped("");
            } else if (onClose) {
              e.preventDefault();
              onClose();
            }
          }
        }}
      />
      {q || inline ? (
        <ul id={list} role="listbox" aria-label={label} className={c.found}>
          {shown.map((item, i) => (
            <li key={id(item)} id={`${list}-${i}`} role="option" aria-selected={i === at} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setAt(i)} onClick={() => pick(item)}>
              {icon ? <span className={c.foundIcon}>{icon(item)}</span> : null}
              <span>{text(item)}</span>
              <span className={s.dim}>{detail(item)}</span>
            </li>
          ))}
          {found.length > shown.length ? <li className={c.more}>{found.length - shown.length} more: keep typing</li> : null}
          {found.length === 0 ? <li className={c.more}>Nothing by that name</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
