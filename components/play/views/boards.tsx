"use client";

import { useEffect, useState } from "react";

import SkillIcon from "@/components/game/SkillIcon";
import { CATEGORIES } from "@/lib/hiscores/categories";
import { statOfCategory } from "@/lib/skills/icons";

import s from "../Play.module.css";
import v from "./Views.module.css";

/*
 * What the Hiscores and Records panes share: one fetch keyed by the URL it
 * asks, and the list of hiscore categories down the side. Both read their
 * whole state from the pane's address; every choice is a plain link to a new
 * address, which `ViewLinks` opens in the same pane, onto its trail.
 */

export type Fetched<T> = { kind: "loading" } | { kind: "ok"; data: T } | { kind: "failed" };

/**
 * The JSON at `url`, parsed. Stored with the URL it answers, so a new address
 * shows "Loading…" at once rather than the last one's rows. `null` asks nothing.
 */
export function useJson<T>(url: string | null, parse: (body: unknown) => T): Fetched<T> {
  const [loaded, setLoaded] = useState<{ url: string; state: Fetched<T> } | null>(null);

  useEffect(() => {
    if (url === null) return;
    let active = true;
    void (async () => {
      let next: Fetched<T>;
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        next = { kind: "ok", data: parse(await response.json()) };
      } catch {
        next = { kind: "failed" };
      }
      if (active) setLoaded({ url, state: next });
    })();
    return () => {
      active = false;
    };
    // `parse` is a module function at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  return loaded && loaded.url === url ? loaded.state : { kind: "loading" };
}

/**
 * The hiscore categories, each a link: a list beside the board in a wide
 * pane, a box of choices above it in a narrow one.
 */
export function CategoryList({ current, href, onPick }: { current: number; href: (category: number) => string; onPick: (address: string) => void }) {
  return (
    <>
      <nav className={`${s.well} ${v.categories}`} aria-label="Categories">
        <ul>
          {CATEGORIES.map((entry) => (
            <li key={entry.id}>
              <a className={v.category} href={href(entry.id)} aria-current={entry.id === current ? "page" : undefined}>
                <SkillIcon stat={statOfCategory(entry.id)} size={16} />
                {entry.name}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <select className={`${s.input} ${v.categoryPick}`} aria-label="Category" value={current} onChange={(e) => onPick(href(Number(e.target.value)))}>
        {CATEGORIES.map((entry) => (
          <option key={entry.id} value={entry.id}>
            {entry.name}
          </option>
        ))}
      </select>
    </>
  );
}

/** A board's message in place of its rows. */
export function BoardStatus({ children }: { children: React.ReactNode }) {
  return (
    <p className={v.boardStatus} role="status">
      {children}
    </p>
  );
}
