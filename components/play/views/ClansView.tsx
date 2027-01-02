"use client";

import { formatMonth } from "@/lib/adventurer-log/format";
import { CLAN_TAB_HREF } from "@/lib/adventurer-log/href";
import type { ViewData } from "@/lib/play/views";

import { ClanRow, Quiet, Section } from "./parts";
import v from "./Views.module.css";

/** Every clan, largest first, as the clans page lists them. */
export default function ClansView({ data }: { data: Extract<ViewData, { kind: "clans" }> }) {
  return (
    <div className={v.stack}>
      <Section title="Clans" id="clans-all">
        {data.clans.length === 0 ? (
          <Quiet>No clans yet.</Quiet>
        ) : (
          <ul className={v.list}>
            {data.clans.map((clan) => (
              <ClanRow key={clan.slug} clan={clan} founded={formatMonth(clan.createdAt)} />
            ))}
          </ul>
        )}
      </Section>
      <p className={v.quiet}>
        Clans are invite-only: a member asks you in, or you start your own from{" "}
        <a className={v.a} href={CLAN_TAB_HREF}>
          your clan tab
        </a>
        .
      </p>
    </div>
  );
}
