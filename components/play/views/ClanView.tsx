"use client";

import ReportButton from "@/components/adventurer-log/ReportButton";
import ClanPhoto from "@/components/clans/ClanPhoto";
import Crest from "@/components/clans/Crest";
import RankIcon from "@/components/clans/RankIcon";
import ChatheadFace from "@/components/game/ChatheadFace";
import ChatText from "@/components/game/ChatText";
import { formatMonth, formatWhen } from "@/lib/adventurer-log/format";
import { CLAN_TAB_HREF, logHref } from "@/lib/adventurer-log/href";
import { CLANS_HREF } from "@/lib/clans/href";
import { toDisplayName } from "@/lib/base37";
import { crestName } from "@/lib/clans/crests";
import { byRank, RANK_NAMES } from "@/lib/clans/ranks";
import { clanWorldName } from "@/lib/clans/worlds";
import type { ViewData } from "@/lib/play/views";
import { photoSitters, photoSpot } from "@/lib/scenes/photo";

import s from "../Play.module.css";
import { Quiet, Section } from "./parts";
import v from "./Views.module.css";

/**
 * One clan, in the app's look: its card and photo, what it says about
 * itself, its notices and its members by rank, as the clan's page shows them.
 * Running the clan stays on the clan tab's own page, framed.
 */
export default function ClanView({ data }: { data: Extract<ViewData, { kind: "clan" }> }) {
  const { clan, members, notices } = data.loaded;
  const isMember = data.viewer !== null && members.some((m) => m.username === data.viewer);
  const spot = photoSpot(data.leaderScene);
  const placed = photoSitters(spot, data.sitters);
  const world = clanWorldName(clan.world);
  const crest = crestName(clan.crest);

  return (
    <div className={v.clanPage}>
      <p className={`${v.crumb} ${v.clanCrumb}`}>
        <a className={v.a} href={CLANS_HREF}>
          Clans
        </a>{" "}
        › {clan.name}
      </p>
      <aside className={v.clanSide}>
        <div className={`${s.well} ${v.clanCard}`}>
          <Crest id={clan.crest} size="l" label={`Crest: ${crest}`} />
          <h2 className={v.clanName}>{clan.name}</h2>
          {clan.motto ? (
            <p className={v.motto}>
              <ChatText text={clan.motto} colour={0} effect={0} />
            </p>
          ) : null}
          <ClanPhoto spot={spot} looks={placed.map((p) => p.look)} names={placed.map((p) => toDisplayName(p.username))} />
          <dl className={`${s.facts} ${v.clanFacts}`}>
            {clan.leader ? (
              <>
                <dt>Leader</dt>
                <dd>
                  <RankIcon rank="leader" className={v.rankIcon} />{" "}
                  <a className={v.a} href={logHref(clan.leader)}>
                    {toDisplayName(clan.leader)}
                  </a>
                </dd>
              </>
            ) : null}
            <dt>Founded</dt>
            <dd>{formatMonth(clan.createdAt)}</dd>
            <dt>Members</dt>
            <dd>{clan.members}</dd>
            {world ? (
              <>
                <dt>World</dt>
                <dd>{world}</dd>
              </>
            ) : null}
            <dt>Crest</dt>
            <dd>{crest}</dd>
          </dl>
        </div>
        {isMember ? (
          <a className={v.a} href={CLAN_TAB_HREF}>
            Your clan tab
          </a>
        ) : data.viewer ? (
          <div className={v.report}>
            <ReportButton target={{ kind: "clan", id: clan.id }} label="Report this clan" />
          </div>
        ) : null}
      </aside>

      <div className={v.clanMain}>
        {clan.about ? (
          <Section title={`About ${clan.name}`} id="clan-about">
            <p className={v.about}>{clan.about}</p>
          </Section>
        ) : null}

        <Section title="Notices" id="clan-notices">
          {notices.length === 0 ? (
            <Quiet>No notices yet.</Quiet>
          ) : (
            <ul className={v.list}>
              {notices.map((notice) => (
                <li key={notice.id} className={v.notice2}>
                  <div className={v.entryTop}>
                    <b>{notice.title}</b>
                    <span className={v.dim}>
                      {notice.authorRank ? <RankIcon rank={notice.authorRank} className={v.rankIcon} /> : null}{" "}
                      <a className={v.a} href={logHref(notice.author)}>
                        {toDisplayName(notice.author)}
                      </a>{" "}
                      · <time dateTime={notice.createdAt}>{formatWhen(notice.createdAt)}</time>
                    </span>
                  </div>
                  <p className={v.about}>{notice.body}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Members" id="clan-members">
          {members.length === 0 ? <Quiet>No members to show just now.</Quiet> : null}
          {byRank(members).map((group) => (
            <div key={group.rank} className={v.rankGroup}>
              <h4 className={v.rankHead}>
                <RankIcon rank={group.rank} className={v.rankIcon} /> {RANK_NAMES[group.rank]}
                {group.members.length > 1 ? "s" : ""}
              </h4>
              <ul className={v.members}>
                {group.members.map((member) => {
                  const name = toDisplayName(member.username);
                  return (
                    <li key={member.username} className={v.member}>
                      <ChatheadFace look={data.looks[member.username] ?? null} size={28} label={`${name}'s chathead`} />
                      <a className={`${v.a} ${v.name}`} href={logHref(member.username)}>
                        {name}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </Section>
      </div>
    </div>
  );
}
