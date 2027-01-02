"use client";

import { logHref } from "@/lib/adventurer-log/href";
import { categoryName } from "@/lib/hiscores/categories";
import { formatNumber } from "@/lib/hiscores/format";
import { boardHref, parseBoardParams, parseBoardResponse, SET_RECORD_HREF } from "@/lib/records/api";
import { DEFAULT_DURATION, RECORD_DURATIONS, recordDuration } from "@/lib/records/durations";
import { formatElapsed } from "@/lib/records/format";

import s from "../Play.module.css";
import { BoardStatus, CategoryList, useJson } from "./boards";
import type { ViewCtx } from "./NativeView";
import { ViewLinks } from "./NativeView";
import r from "./Reference.module.css";
import v from "./Views.module.css";

const MESSAGES: Record<string, string> = {
  bad_category: "No such record board.",
  bad_duration: "That isn't a record we run.",
};

/**
 * The Records board in the app's look: each player's best attempt for one
 * length and one category, as `/hiscores/records` ranks them. The address is
 * the whole state, as it is on the site.
 */
export default function RecordsView({ ctx }: { ctx: ViewCtx }) {
  const parsed = parseBoardParams(new URL(ctx.address, "http://x").searchParams);
  const query = parsed.ok ? `duration=${parsed.value.durationSeconds}&category=${parsed.value.category}` : null;
  const state = useJson(query === null ? null : `/api/records/board?${query}`, parseBoardResponse);

  const durationSeconds = parsed.ok ? parsed.value.durationSeconds : DEFAULT_DURATION.seconds;
  const duration = recordDuration(durationSeconds) ?? DEFAULT_DURATION;
  const category = parsed.ok ? parsed.value.category : 0;

  return (
    <ViewLinks key={ctx.address} ctx={ctx}>
      <div className={`${v.boardTop} ${v.sticky}`}>
        <nav className={s.seg} aria-label="Record length">
          {RECORD_DURATIONS.map((entry) => (
            <a key={entry.seconds} href={boardHref({ durationSeconds: entry.seconds, category })} aria-current={entry.seconds === durationSeconds ? "page" : undefined}>
              {entry.label}
            </a>
          ))}
        </nav>
        <a className={v.a} href={SET_RECORD_HREF}>
          Set a record
        </a>
      </div>
      <div className={v.board}>
        <CategoryList current={category} href={(id) => boardHref({ durationSeconds, category: id })} onPick={(address) => ctx.open(address)} />
        <div className={v.boardMain}>
          <h3 className={s.h3}>
            {duration.adjective} {categoryName(category) ?? "Unknown"} records
          </h3>
          <div className={`${s.well} ${v.boardWell}`}>
            {!parsed.ok ? (
              <BoardStatus>{MESSAGES[parsed.error] ?? "That request makes no sense."}</BoardStatus>
            ) : state.kind === "loading" ? (
              <BoardStatus>Loading…</BoardStatus>
            ) : state.kind === "failed" ? (
              <BoardStatus>Records unavailable right now. Try again shortly.</BoardStatus>
            ) : state.data.rows.length === 0 ? (
              <BoardStatus>
                No records yet.{" "}
                <a className={v.a} href={SET_RECORD_HREF}>
                  Be the first
                </a>
              </BoardStatus>
            ) : (
              <table className={s.table}>
                <thead>
                  <tr>
                    <th className={s.r}>Rank</th>
                    <th>Name</th>
                    <th className={s.r}>XP</th>
                    <th className={s.r}>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {state.data.rows.map((row) => (
                    <tr key={row.username}>
                      <td className={s.r}>{row.rank}</td>
                      <td>
                        <a className={`${v.a} ${v.name}`} href={logHref(row.username)}>
                          {row.name}
                        </a>
                      </td>
                      <td className={s.r}>{formatNumber(row.xp)}</td>
                      <td className={s.r}>{formatElapsed(row.elapsedMs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <details className={r.notes}>
            <summary>How this works</summary>
            <p>
              Every record here was started and stopped on this site and measured by the server itself, from the hiscores at
              a logout before the start and the last logout inside the window.
            </p>
          </details>
        </div>
      </div>
    </ViewLinks>
  );
}
