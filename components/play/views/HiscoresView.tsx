"use client";

import { logHref } from "@/lib/adventurer-log/href";
import { INVALID_NAME, toSafeName } from "@/lib/base37";
import { parseHiscoresResponse } from "@/lib/hiscores/api";
import { categoryName } from "@/lib/hiscores/categories";
import { formatNumber, WINDOW_ROWS } from "@/lib/hiscores/format";
import { apiQuery, DEFAULT_PROFILE, hiscoreRowHref, parseTableParams, tableHref } from "@/lib/hiscores/params";

import s from "../Play.module.css";
import { BoardStatus, CategoryList, useJson } from "./boards";
import type { ViewCtx } from "./NativeView";
import { ViewLinks } from "./NativeView";
import v from "./Views.module.css";

const MESSAGES: Record<string, string> = {
  bad_category: "No such hiscore table.",
  bad_rank: "Enter a rank between 1 and 2,000,000.",
  bad_name: "That is not a name a player can have.",
  bad_profile: "No such hiscore profile.",
};

/**
 * The hiscores in the app's look: one 21-row window of one category, as the
 * site's table shows it, from the same API. The address is the whole state.
 * Finding a player by name opens their log, where the table sends it; a
 * name with no log says so in the log's pane.
 */
export default function HiscoresView({ ctx }: { ctx: ViewCtx }) {
  const parsed = parseTableParams(new URL(ctx.address, "http://x").searchParams);
  const state = useJson(parsed.ok ? `/api/hiscores?${apiQuery(parsed.value)}` : null, parseHiscoresResponse);

  const category = parsed.ok ? parsed.value.category : 0;
  const profile = parsed.ok ? parsed.value.profile : DEFAULT_PROFILE;
  const selection = parsed.ok ? parsed.value.selection : { kind: "top" as const };
  const you = ctx.account?.username ?? null;

  return (
    <ViewLinks key={ctx.address} ctx={ctx}>
      <div className={`${v.boardTop} ${v.sticky}`}>
        {/* One box: digits go to that rank on this table, anything else to that player's log. */}
        <form
          className={v.boardSearch}
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            const typed = String(new FormData(e.currentTarget).get("find") ?? "").trim();
            if (typed === "") return;
            if (/^\d+$/.test(typed)) {
              ctx.open(`${tableHref({ profile, category })}&rank=${Number(typed)}`);
              return;
            }
            // Straight to the log: the site goes by way of the directory's name
            // box, which here would leave a directory pane open beside it.
            const username = toSafeName(typed);
            if (username === INVALID_NAME) ctx.say(MESSAGES.bad_name);
            else ctx.open(logHref(username));
          }}
        >
          <input
            className={s.input}
            type="search"
            name="find"
            maxLength={12}
            aria-label="Rank or player name"
            placeholder="Rank or player name"
            defaultValue={selection.kind === "rank" ? String(selection.rank) : ""}
          />
          <button type="submit" className={s.btn}>
            Open
          </button>
        </form>
        {you ? (
          <a className={v.a} href={hiscoreRowHref(you, category)}>
            Find me
          </a>
        ) : null}
      </div>
      <div className={v.board}>
        <CategoryList current={category} href={(id) => tableHref({ profile, category: id })} onPick={(address) => ctx.open(address)} />
        <div className={v.boardMain}>
          <h3 className={s.h3}>{categoryName(category) ?? "Unknown"} Hiscores</h3>
          <div className={`${s.well} ${v.boardWell}`}>
            {!parsed.ok ? (
              <BoardStatus>{MESSAGES[parsed.error] ?? "That request makes no sense."}</BoardStatus>
            ) : state.kind === "loading" ? (
              <BoardStatus>Loading…</BoardStatus>
            ) : state.kind === "failed" ? (
              <BoardStatus>Hiscores unavailable right now. Try again shortly.</BoardStatus>
            ) : state.data.rows.length === 0 ? (
              selection.kind === "rank" ? (
                // Past the last player: say so, rather than an empty table.
                <BoardStatus>
                  Nobody is ranked {formatNumber(selection.rank)} on this table yet.{" "}
                  <a className={v.a} href={tableHref({ profile, category })}>
                    Back to the top
                  </a>
                </BoardStatus>
              ) : (
                <BoardStatus>No hiscores to show.</BoardStatus>
              )
            ) : (
              <table className={s.table}>
                <thead>
                  <tr>
                    <th className={s.r}>Rank</th>
                    <th>Name</th>
                    <th className={s.r}>Level</th>
                    <th className={s.r}>XP</th>
                  </tr>
                </thead>
                <tbody>
                  {state.data.rows.map((row) => (
                    <tr key={row.username} className={row.username === state.data.highlight ? v.lit : undefined}>
                      <td className={s.r}>{formatNumber(row.rank)}</td>
                      <td>
                        <a className={`${v.a} ${v.name}`} href={logHref(row.username)}>
                          {row.name}
                        </a>
                      </td>
                      <td className={s.r}>{formatNumber(row.level)}</td>
                      <td className={s.r}>{formatNumber(row.xp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {parsed.ok && state.kind === "ok" && state.data.rows.length > 0 ? (
            <Paging profile={profile} category={category} first={state.data.rows[0].rank} last={state.data.rows[state.data.rows.length - 1].rank} full={state.data.rows.length >= WINDOW_ROWS} />
          ) : null}
        </div>
      </div>
    </ViewLinks>
  );
}

/**
 * Up and Down: the window of ranks above this one and below it, as the 2004
 * hiscores' arrows moved. A rank on the address shows the window ending at
 * it (`tableQuery`), so Up asks for the rank just above the first row and
 * Down for a full window past the last. Down shows only under a full window:
 * a short one is the bottom of the table.
 */
function Paging({ profile, category, first, last, full }: { profile: string; category: number; first: number; last: number; full: boolean }) {
  if (first <= 1 && !full) return null;
  const at = (rank: number) => `${tableHref({ profile, category })}&rank=${rank}`;
  return (
    <nav className={v.boardPages} aria-label="Ranks">
      {first > 1 ? (
        <a className={v.a} href={at(Math.max(first - 1, WINDOW_ROWS))}>
          &laquo; Up
        </a>
      ) : (
        <span />
      )}
      {full ? (
        <a className={v.a} href={at(last + WINDOW_ROWS)}>
          Down &raquo;
        </a>
      ) : null}
    </nav>
  );
}
