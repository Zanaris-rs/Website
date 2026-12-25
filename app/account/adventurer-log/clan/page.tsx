import type { Metadata } from "next";
import { redirect } from "next/navigation";

import OwnerNav from "@/components/adventurer-log/OwnerNav";
import InClan from "@/components/clans/InClan";
import NoClan from "@/components/clans/NoClan";
import Frame from "@/components/site/Frame";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { requireSession } from "@/lib/account/session-server";
import { loadMyClan } from "@/lib/play/personal-data";

export const metadata: Metadata = {
  title: "Your clan",
  description: "Your clan on Zanaris: invitations, members and ranks, notices, and its page.",
};

export const dynamic = "force-dynamic";

/**
 * `/account/adventurer-log/clan`: the Clan home. In no clan, the invitations
 * you hold and "Start a clan"; in one, the clan's header and a box for each
 * thing your rank may do. The reads are `loadMyClan`, shared with the app's
 * Your log pane.
 */
export default async function ClanTab() {
  const session = await requireSession();
  const loaded = await loadMyClan(session);
  if (loaded.status === "signed_out") redirect("/account/login");
  if (loaded.status !== "ok" || loaded.view.page !== "clan") {
    return <Unavailable title="Your clan" text={loaded.status === "ok" ? "" : loaded.text} links={[{ href: "/account", text: "Account Centre" }]} />;
  }
  const { username, clan } = loaded.view;
  return (
    <Frame>
      <OwnerNav title="Your clan" username={username} current="clan" />
      {clan.kind === "none" ? (
        <NoClan invites={clan.invites} defaultCrest={clan.defaultCrest} defaultCrestName={clan.defaultCrestName} />
      ) : (
        <InClan
          me={username}
          myRank={clan.myRank}
          clan={clan.clan}
          crestName={clan.crestName}
          members={clan.members}
          notices={clan.notices}
          sent={clan.sent}
        />
      )}
    </Frame>
  );
}

function Unavailable({ title, text, links }: { title: string; text: string; links?: { href: string; text: string }[] }) {
  return (
    <Frame>
      <TitleBox title={title} links={links} />
      <Panel>
        <p>{text}</p>
      </Panel>
    </Frame>
  );
}
