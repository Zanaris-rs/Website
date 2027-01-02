"use client";

import { useState } from "react";

import { DIRECTORY_HREF } from "@/lib/adventurer-log/href";
import type { ViewData } from "@/lib/play/views";

import s from "../Play.module.css";
import type { ViewCtx } from "./NativeView";
import { EntryRow, Quiet, Section } from "./parts";
import v from "./Views.module.css";

/**
 * The Adventurer Logs directory: find a player's log by name, then every log
 * with something new, most recent first, a page at a time. A name with a log
 * opens it (`NativeView`); one without says so here.
 */
export default function LogsView({ data, ctx }: { data: Extract<ViewData, { kind: "logs" }>; ctx: ViewCtx }) {
  const [name, setName] = useState(data.wanted);
  const older = new URL(ctx.address, "http://x").searchParams.has("at");
  const { page } = data;

  return (
    <div className={v.stack}>
      {/* The find box stays in sight down a long page of logs. */}
      <div className={v.sticky}>
        <form
          className={`${s.well} ${v.find}`}
          onSubmit={(e) => {
            e.preventDefault();
            const wanted = name.trim();
            if (wanted) ctx.open(`${DIRECTORY_HREF}?name=${encodeURIComponent(wanted)}`);
          }}
        >
          <label className={s.srOnly} htmlFor="logs-find-name">
            Find a player&rsquo;s log
          </label>
          <input id="logs-find-name" className={s.input} placeholder="Find a player’s log" maxLength={12} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className={s.btn}>
            Go
          </button>
        </form>
      </div>
      {data.notice ? <p className={`${v.quiet} ${v.notice}`} role="status">{data.notice}</p> : null}

      <Section title="Recent activity" id="logs-recent">
        {page.entries.length === 0 ? (
          <Quiet>{older ? "There are no older logs." : "Nobody has anything to show yet."}</Quiet>
        ) : (
          <ul className={v.list}>
            {page.entries.map((entry) => (
              <EntryRow key={entry.username} entry={entry} />
            ))}
          </ul>
        )}
      </Section>

      <nav className={v.pages} aria-label="Pages">
        {older ? (
          <a className={v.a} href={DIRECTORY_HREF}>
            &laquo; Most recent
          </a>
        ) : (
          <span />
        )}
        {page.next ? (
          <a className={v.a} href={`${DIRECTORY_HREF}?${new URLSearchParams({ at: page.next.at, after: page.next.username })}`}>
            Older &raquo;
          </a>
        ) : null}
      </nav>
    </div>
  );
}
