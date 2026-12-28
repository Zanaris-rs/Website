"use client";

import { useId, useState } from "react";

import type { PlayAccount } from "@/lib/play/account";
import type { PlayerResponse } from "@/lib/hiscores/api";

import s from "../Play.module.css";
import v from "../views/Views.module.css";
import c from "./Calc.module.css";

/** Whole numbers in the app's grouping, from XP held in tenths. */
export const fromTenths = (tenths: number) => (Math.round(tenths) / 10).toLocaleString("en-GB", { maximumFractionDigits: 1 });
export const count = (n: number) => Math.round(n).toLocaleString("en-GB");

export function duration(seconds: number): string {
  if (!Number.isFinite(seconds)) return "never";
  if (seconds < 59.95) return `${seconds.toFixed(1)} s`;
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  return minutes < 60 ? `${minutes} min ${whole % 60} s` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

type Skills = PlayerResponse["skills"];

/**
 * Fills a calculator from a player's hiscores. It starts with your own name,
 * and asks only when told to: the numbers in the boxes may be ones you typed.
 */
export function LevelsFrom({ account, onSkills }: { account: PlayAccount | null; onSkills: (skills: Skills) => void }) {
  const [name, setName] = useState(account?.username.replaceAll("_", " ") ?? "");
  const [state, setState] = useState<{ busy: boolean; text: string }>({ busy: false, text: "" });

  async function look(event: React.FormEvent) {
    event.preventDefault();
    const wanted = name.trim();
    if (!wanted || state.busy) return;
    setState({ busy: true, text: "" });
    try {
      const response = await fetch(`/api/hiscores/player/${encodeURIComponent(wanted.toLowerCase().replaceAll(" ", "_"))}?profile=main`);
      if (response.status === 404 || response.status === 400) {
        setState({ busy: false, text: `${wanted} isn’t on the hiscores.` });
        return;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const player = (await response.json()) as PlayerResponse;
      onSkills(player.skills);
      setState({ busy: false, text: `Using ${player.name}’s levels. Skills too low for the hiscores are left as they were.` });
    } catch {
      setState({ busy: false, text: "The hiscores aren’t answering. Try again shortly." });
    }
  }

  return (
    <div>
      <form className={v.boardSearch} onSubmit={look}>
        <input className={s.input} type="search" value={name} maxLength={12} onChange={(e) => setName(e.target.value)} placeholder="Player name" aria-label="Player name" autoComplete="off" />
        <button type="submit" className={s.btn} disabled={state.busy}>
          Use their levels
        </button>
      </form>
      <p className={c.note} role="status">
        {state.text}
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
export function Picker<T>({ label, placeholder, items, text, detail, id, onPick, icon, inline = false, onClose }: { icon?: (item: T) => React.ReactNode; inline?: boolean; onClose?: () => void; label: string; placeholder: string; items: readonly T[]; text: (item: T) => string; detail: (item: T) => React.ReactNode; id: (item: T) => string; onPick: (item: T) => void }) {
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const list = useId();
  const q = typed.trim().toLowerCase();
  const found = q ? items.filter((i) => text(i).toLowerCase().includes(q)).sort((a, b) => Number(!text(a).toLowerCase().startsWith(q)) - Number(!text(b).toLowerCase().startsWith(q))) : inline ? items : [];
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
            if (typed) setTyped("");
            else onClose?.();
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
