"use client";

import { useState } from "react";

import Square from "@/components/community/Square";
import ChatheadFace from "@/components/game/ChatheadFace";
import { DIRECTORY_HREF, logHref } from "@/lib/adventurer-log/href";
import { INVALID_NAME, toSafeName } from "@/lib/base37";
import { CLANS_HREF } from "@/lib/clans/href";
import { HISCORES_HREF } from "@/lib/community/href";
import { displayName, formatNumber } from "@/lib/hiscores/format";
import type { ViewData } from "@/lib/play/views";
import { BOARD_PATH } from "@/lib/records/api";

import s from "../Play.module.css";
import type { ViewCtx } from "./NativeView";
import { ClanRow, EntryRow, Quiet, Section, Unavailable } from "./parts";
import v from "./Views.module.css";

/**
 * The Community hub in the app: the square, your log, finding a player, the
 * top of the hiscores, the record holders, recent activity and the largest
 * clans. Each box stands on its own: one the hub could not read says so.
 */
export default function CommunityView({ data, ctx }: { data: Extract<ViewData, { kind: "community" }>; ctx: ViewCtx }) {
  const { hub, you } = data;
  const [name, setName] = useState("");

  return (
    <div className={v.hub}>
      <div className={v.hubSquare}>
        {hub.square.ok ? <Square sitters={hub.square.value} /> : <Square sitters={[]} unavailable />}
      </div>

      <div className={v.hubSide}>
        <Section title="Your log" id="hub-yours">
          {you ? (
            <div className={v.you}>
              <ChatheadFace look={you.look} size={36} label={`${displayName(you.username)}'s chathead`} />
              <div>
                <b className={v.youName}>{displayName(you.username)}</b>
                <p className={v.youLinks}>
                  <a className={v.a} href={logHref(you.username)}>View your log</a>
                  {" · "}
                  <a className={v.a} href="/account/adventurer-log">Edit it</a>
                  {" · "}
                  <a className={v.a} href="/account/records">Your records</a>
                </p>
              </div>
            </div>
          ) : (
            <p className={v.quiet}>
              <button type="button" className={s.linkBtn} onClick={() => ctx.openLogin()}>
                Log in
              </button>{" "}
              to write your own Adventurer Log.
            </p>
          )}
        </Section>

        <Section title="Find a player" id="hub-find">
          <form
            className={v.find}
            onSubmit={(e) => {
              e.preventDefault();
              // Straight to the log, as the Hiscores pane does: by way of the
              // directory it would leave a directory pane open beside it.
              const wanted = name.trim();
              if (!wanted) return;
              const username = toSafeName(wanted);
              if (username === INVALID_NAME) ctx.say("That is not a name a player can have.");
              else ctx.open(logHref(username));
            }}
          >
            <label className={s.srOnly} htmlFor="hub-find-name">
              Player name
            </label>
            <input id="hub-find-name" className={s.input} placeholder="Player name" maxLength={12} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
            <button type="submit" className={s.btn}>
              Go
            </button>
          </form>
        </Section>

        <Section title="Top of the hiscores" id="hub-top" more={{ href: HISCORES_HREF, text: "Full hiscores" }}>
          {!hub.top.ok ? (
            <Unavailable what="The hiscores are" />
          ) : hub.top.value.length === 0 ? (
            <Quiet>Nobody is on the hiscores yet.</Quiet>
          ) : (
            <table className={s.table}>
              <thead>
                <tr>
                  <th scope="col" className={s.r}>Rank</th>
                  <th scope="col">Name</th>
                  <th scope="col" className={s.r}>Total level</th>
                </tr>
              </thead>
              <tbody>
                {hub.top.value.map((row) => (
                  <tr key={row.username}>
                    <td className={s.r}>{formatNumber(row.rank)}</td>
                    <td>
                      <span className={v.who}>
                        <ChatheadFace look={row.look} size={22} label={`${row.name}'s chathead`} />
                        <a className={v.a} href={logHref(row.username)}>{row.name}</a>
                      </span>
                    </td>
                    <td className={s.r}>{formatNumber(row.totalLevel)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>

        <Section title="Records" id="hub-records" more={{ href: BOARD_PATH, text: "Record board" }}>
          {!hub.records.ok ? (
            <Unavailable what="Records are" />
          ) : (
            <table className={s.table}>
              <tbody>
                {hub.records.value.map((record) => (
                  <tr key={record.seconds}>
                    <th scope="row">{record.label}</th>
                    {record.holder ? (
                      <>
                        <td className={s.r}>{formatNumber(record.holder.xp)} xp</td>
                        <td>
                          <a className={v.a} href={logHref(record.holder.username)}>{record.holder.name}</a>
                        </td>
                      </>
                    ) : (
                      <td colSpan={2} className={v.dim}>No record yet</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      </div>

      <div className={v.hubWide}>
        <Section title="Recent activity" id="hub-recent" more={{ href: DIRECTORY_HREF, text: "All Adventurer Logs" }}>
          {!hub.recent.ok ? (
            <Unavailable what="Adventurer Logs are" />
          ) : hub.recent.value.length === 0 ? (
            <Quiet>Nobody has anything to show yet.</Quiet>
          ) : (
            <ul className={v.list}>
              {hub.recent.value.map((entry) => (
                <EntryRow key={entry.username} entry={entry} />
              ))}
            </ul>
          )}
        </Section>

        <Section title="Clans" id="hub-clans" more={{ href: CLANS_HREF, text: "All clans" }}>
          {!hub.clans.ok ? (
            <Unavailable what="Clans are" />
          ) : hub.clans.value.length === 0 ? (
            <Quiet>No clans yet.</Quiet>
          ) : (
            <ul className={v.list}>
              {hub.clans.value.map((clan) => (
                <ClanRow key={clan.slug} clan={clan} />
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
