"use client";

import { useEffect, useState } from "react";

import Square from "@/components/community/Square";
import Crest from "@/components/clans/Crest";
import ChatheadFace from "@/components/game/ChatheadFace";
import ChatText from "@/components/game/ChatText";
import GameIcon from "@/components/game/GameIcon";
import ItemIcon from "@/components/game/ItemIcon";
import SkillIcon from "@/components/game/SkillIcon";
import { CHARACTER_HREF, CLAN_TAB_HREF, logHref } from "@/lib/adventurer-log/href";
import { INVALID_NAME, toSafeName } from "@/lib/base37";
import { crestName } from "@/lib/clans/crests";
import { clanHref, CLANS_HREF } from "@/lib/clans/href";
import { daySince, type Happening, happenings, sinceText } from "@/lib/community/happenings";
import { HISCORES_HREF } from "@/lib/community/href";
import type { WorldCount } from "@/lib/community/now";
import { displayName, formatNumber } from "@/lib/hiscores/format";
import { ITEM_ICON_SIZE } from "@/lib/items/icons";
import { itemName } from "@/lib/items/names";
import { formatGp } from "@/lib/market/rules";
import { listHref, postHref } from "@/lib/news/parse";
import type { ViewData, ViewResponse } from "@/lib/play/views";
import { BOARD_PATH, boardHref, SET_RECORD_HREF } from "@/lib/records/api";

import { iconFor } from "../icons";
import s from "../Play.module.css";
import ItemName from "./ItemName";
import type { ViewCtx } from "./NativeView";
import { Quiet, Section, Unavailable } from "./parts";
import v from "./Views.module.css";

type Data = Extract<ViewData, { kind: "community" }>;

/** How often the Square reads itself again while it is on screen: it sits beside the game for hours. */
const REFRESH_MS = 2 * 60_000;

/**
 * The Square: the place to sit beside the game while you fish. The square
 * itself, with whoever was last about standing in it; how many are on each
 * world; what is going on (the logs, the record boards, the market, new
 * clans) in one list; a few ways to get involved; then your log, finding a
 * player, the top of the hiscores, the record holders and the largest clans.
 *
 * One column in a narrow pane, the square and its column beside the rest in
 * a wide one (`Views.module.css`). It reads itself again every few minutes
 * while the window is in view, so a glance across is never stale. Each box
 * stands on its own: one the hub could not read says so.
 */
export default function CommunityView({ data: given, ctx }: { data: Data; ctx: ViewCtx }) {
  const data = useFresh(given);
  const { hub, now, you } = data;
  const clock = useClock();
  const [name, setName] = useState("");
  const going = happenings({ recent: hub.recent, runs: now.runs, market: now.market, clans: now.clans });

  return (
    <div className={v.sq}>
      <div className={v.sqCol}>
        <div className={v.hubSquare}>
          {hub.square.ok ? <Square sitters={hub.square.value} /> : <Square sitters={[]} unavailable />}
        </div>

        {now.worlds.ok && now.worlds.value.length > 0 ? <Worlds worlds={now.worlds.value} here={ctx.account?.onlineWorld ?? 0} /> : null}

        <Section title="Get involved" id="sq-involved" className={v.sqInvolved}>
          <ul className={v.prompts}>
            {you ? null : (
              <Prompt icon={iconFor("you")}>
                <button type="button" className={s.linkBtn} onClick={() => ctx.openLogin()}>
                  Log in
                </button>{" "}
                <span className={v.dim}>to keep a log and stand in the square</span>
              </Prompt>
            )}
            <Prompt icon={iconFor("chat")}>
              {ctx.openChat ? (
                <>
                  <button type="button" className={s.linkBtn} onClick={() => ctx.openChat?.()}>
                    Say hello in #Zanaris
                  </button>{" "}
                  <span className={v.dim}>while you play</span>
                </>
              ) : (
                <>
                  Say hello in <b>#Zanaris</b> <span className={v.dim}>(Chat, in the list on the left)</span>
                </>
              )}
            </Prompt>
            <Prompt icon={iconFor("page:/account/adventurer-log")}>
              <a className={v.a} href={CHARACTER_HREF}>Save an outfit</a> <span className={v.dim}>to stand in the square</span>
            </Prompt>
            <Prompt icon={iconFor("clans")}>
              {you ? <a className={v.a} href={CLAN_TAB_HREF}>Start a clan</a> : <a className={v.a} href={CLANS_HREF}>Find a clan</a>}{" "}
              <span className={v.dim}>{you ? "or join one you’re invited to" : "to join: they’re invite-only"}</span>
            </Prompt>
            <Prompt icon={iconFor("market")}>
              <a className={v.a} href="/market/post">Post an offer</a> <span className={v.dim}>on the market</span>
            </Prompt>
            <Prompt icon={iconFor("records")}>
              <a className={v.a} href={SET_RECORD_HREF}>Set a record</a> <span className={v.dim}>over 5 minutes, 6 hours or a day</span>
            </Prompt>
            {you ? (
              <Prompt icon={iconFor("page:/account/invites")}>
                <a className={v.a} href="/account/invites">Invite a friend</a> <span className={v.dim}>to Zanaris</span>
              </Prompt>
            ) : null}
          </ul>
        </Section>

        <Section title="Your log" id="sq-yours" className={v.sqYou}>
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
            <Quiet>
              <button type="button" className={s.linkBtn} onClick={() => ctx.openLogin()}>
                Log in
              </button>{" "}
              to write your own Adventurer Log.
            </Quiet>
          )}
        </Section>

        <Section title="Find a player" id="sq-find" className={v.sqFind}>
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
            <label className={s.srOnly} htmlFor="sq-find-name">
              Player name
            </label>
            <input id="sq-find-name" className={s.input} placeholder="Player name" maxLength={12} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
            <button type="submit" className={s.btn}>
              Go
            </button>
          </form>
        </Section>
      </div>

      <div className={v.sqCol}>
        {now.news.ok && now.news.value ? (
          <p className={`${s.well} ${v.sqNews}`}>
            <Sprite src={iconFor("news")} size={22} />
            <span className={v.sqNewsText}>
              <a className={v.a} href={listHref()}>News</a>
              {": "}
              <a className={`${v.a} ${v.name}`} href={postHref(now.news.value.slug)}>{now.news.value.title}</a>
            </span>
            <time className={v.when} dateTime={now.news.value.date}>
              {daySince(now.news.value.date, clock)}
            </time>
          </p>
        ) : null}

        <Section title="What’s going on" id="sq-now" className={v.sqNow}>
          {going.items.length === 0 ? (
            going.missing.length === 4 ? <Unavailable what="What’s going on is" /> : <Quiet>All quiet for now.</Quiet>
          ) : (
            <ul className={v.list}>
              {going.items.map((item) => (
                <HappeningRow key={`${item.kind}:${keyOf(item)}`} item={item} clock={clock} />
              ))}
            </ul>
          )}
          {going.missing.length > 0 && going.missing.length < 4 ? (
            <p className={`${v.quiet} ${v.sqMissing}`}>
              {going.missing.join(", ")} {going.missing.length === 1 && going.missing[0] === "The market" ? "is" : "are"} unavailable right now.
            </p>
          ) : null}
        </Section>

        <Section title="Top of the hiscores" id="sq-top" className={v.sqTop} more={{ href: HISCORES_HREF, text: "Full hiscores" }}>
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
                  <th scope="col" className={s.r}>Total</th>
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

        <Section title="Record holders" id="sq-records" className={v.sqRecords} more={{ href: BOARD_PATH, text: "Record board" }}>
          {!hub.records.ok ? (
            <Unavailable what="Records are" />
          ) : (
            <table className={s.table}>
              <tbody>
                {hub.records.value.map((record) => (
                  <tr key={record.seconds}>
                    <th scope="row">
                      <a className={v.a} href={boardHref({ durationSeconds: record.seconds, category: 0 })}>{record.label}</a>
                    </th>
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

        <Section title="Largest clans" id="sq-clans" className={v.sqClans} more={{ href: CLANS_HREF, text: "All clans" }}>
          {!hub.clans.ok ? (
            <Unavailable what="Clans are" />
          ) : hub.clans.value.length === 0 ? (
            <Quiet>No clans yet.</Quiet>
          ) : (
            <ul className={v.list}>
              {hub.clans.value.map((clan) => (
                <li key={clan.slug} className={v.line}>
                  <Crest id={clan.crest} size="s" label={`Crest: ${crestName(clan.crest)}`} />
                  <div className={v.entryMain}>
                    <div className={v.entryTop}>
                      <a className={`${v.a} ${v.name}`} href={clanHref(clan.slug)}>{clan.name}</a>
                      <span className={v.dim}>
                        {clan.members} {clan.members === 1 ? "member" : "members"}
                      </span>
                    </div>
                    {clan.motto ? (
                      <p className={v.motto}>
                        <ChatText text={clan.motto} colour={0} effect={0} />
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}

/** How many are on each world, in one line under the square: the world you are on is lit. */
function Worlds({ worlds, here }: { worlds: readonly WorldCount[]; here: number }) {
  return (
    <p className={`${s.well} ${v.sqWorlds}`}>
      <Sprite src={iconFor("worlds")} size={20} />
      {worlds.map((world) => (
        <span key={world.id} className={v.sqWorld} aria-current={world.id === here ? "true" : undefined} title={world.id === here ? `${world.region}. You’re here.` : world.region}>
          <b>{world.name}</b>{" "}
          <span className={v.dim}>{world.players === null ? "not answering" : `${formatNumber(world.players)} playing`}</span>
        </span>
      ))}
    </p>
  );
}

/** One of the sidebar's own pictures (game items), beside the words it goes with. */
function Sprite({ src, size }: { src: string; size: number }) {
  return <GameIcon src={src} size={size} natural={ITEM_ICON_SIZE} />;
}

function Prompt({ icon, children }: { icon: string; children: React.ReactNode }) {
  return (
    <li className={v.prompt}>
      <Sprite src={icon} size={22} />
      <span>{children}</span>
    </li>
  );
}

function keyOf(item: Happening): string {
  switch (item.kind) {
    case "log":
      return item.entry.username;
    case "run":
      return `${item.run.seconds}:${item.run.username}`;
    case "offer":
      return String(item.offer.id);
    case "clan":
      return item.clan.slug;
  }
}

/** One line of what is going on: who (or which clan), what, and how long ago. */
function HappeningRow({ item, clock }: { item: Happening; clock: number }) {
  const when = (
    <time className={v.when} dateTime={item.at}>
      {sinceText(item.at, clock)}
    </time>
  );
  switch (item.kind) {
    case "log": {
      const { entry } = item;
      return (
        <li className={v.line}>
          <ChatheadFace look={entry.look} size={32} label={`${entry.name}'s chathead`} className={v.face} />
          <div className={v.entryMain}>
            <div className={v.entryTop}>
              <a className={`${v.a} ${v.name}`} href={logHref(entry.username)}>{entry.name}</a>
              {entry.greeting ? <ChatText className={v.greeting} text={entry.greeting} colour={entry.greetingColour} effect={0} /> : null}
            </div>
            <div className={v.activity}>
              {entry.icon ? (
                <span className={v.icon} aria-hidden>
                  {entry.icon.type === "skill" ? <SkillIcon stat={entry.icon.stat} size={18} /> : <ItemIcon id={entry.icon.id} size={18} />}
                </span>
              ) : null}
              <span className={v.lineText}>{entry.activity}</span>
              {when}
            </div>
          </div>
        </li>
      );
    }
    case "run": {
      const { run } = item;
      return (
        <li className={v.line}>
          <ChatheadFace look={run.look} size={32} label={`${run.name}'s chathead`} className={v.face} />
          <div className={v.entryMain}>
            <div className={v.entryTop}>
              <a className={`${v.a} ${v.name}`} href={logHref(run.username)}>{run.name}</a>
            </div>
            <div className={v.activity}>
              <span className={v.icon} aria-hidden>
                <Sprite src={iconFor("records")} size={18} />
              </span>
              <span className={v.lineText}>
                Set a {run.duration} record of {formatNumber(run.xp)} xp,{" "}
                <a className={`${v.a} ${v.nowrap}`} href={boardHref({ durationSeconds: run.seconds, category: 0 })}>
                  now #{run.rank}
                </a>
              </span>
              {when}
            </div>
          </div>
        </li>
      );
    }
    case "offer": {
      const { offer } = item;
      const what = itemName(offer.item);
      return (
        <li className={v.line}>
          <ChatheadFace look={offer.look} size={32} label={`${offer.name}'s chathead`} className={v.face} />
          <div className={v.entryMain}>
            <div className={v.entryTop}>
              <a className={`${v.a} ${v.name}`} href={logHref(offer.username)}>{offer.name}</a>
              <span className={offer.world === null ? v.dim : v.online}>{offer.world === null ? "offline" : `on World ${offer.world}`}</span>
            </div>
            <div className={v.activity}>
              <span className={v.icon} aria-hidden>
                <ItemIcon id={offer.item} size={18} />
              </span>
              <span className={v.lineText}>
                {offer.side === "sell" ? "Selling" : "Buying"} {offer.quantity === 1 ? "" : `${formatNumber(offer.quantity)} × `}
                <ItemName id={offer.item}>{what}</ItemName> at {formatGp(offer.price)}
                {offer.quantity === 1 ? "" : " each"}
              </span>
              {when}
            </div>
          </div>
        </li>
      );
    }
    case "clan": {
      const { clan } = item;
      return (
        <li className={v.line}>
          <Crest id={clan.crest} size="s" label={`Crest: ${crestName(clan.crest)}`} />
          <div className={v.entryMain}>
            <div className={v.entryTop}>
              <a className={`${v.a} ${v.name}`} href={clanHref(clan.slug)}>{clan.name}</a>
            </div>
            <div className={v.activity}>
              <span className={v.lineText}>
                A new clan, {clan.members} {clan.members === 1 ? "member" : "members"} so far
              </span>
              {when}
            </div>
          </div>
        </li>
      );
    }
  }
}

/**
 * The Square's data, read again every few minutes while the window is in
 * view and once more when it comes back: the pane's own reading until then.
 * A new reading from the pane (signing in or out) starts over from it.
 */
function useFresh(given: Data): Data {
  const [fresh, setFresh] = useState<{ from: Data; data: Data } | null>(null);

  useEffect(() => {
    let active = true;
    let last = Date.now();
    async function read() {
      last = Date.now();
      try {
        const response = await fetch(`/api/play/view?at=${encodeURIComponent("/community")}`);
        if (!response.ok) return;
        const body = (await response.json()) as ViewResponse;
        if (active && body.view.kind === "community") setFresh({ from: given, data: body.view });
      } catch {
        // Keep what it shows: the next reading may land.
      }
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void read();
    }, REFRESH_MS);
    const back = () => {
      if (document.visibilityState === "visible" && Date.now() - last > REFRESH_MS) void read();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [given]);

  return fresh && fresh.from === given ? fresh.data : given;
}

/** The time, a minute at a time, for "5 min ago". */
function useClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}
