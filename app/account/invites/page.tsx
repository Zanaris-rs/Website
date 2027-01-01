import type { Metadata } from "next";
import { redirect } from "next/navigation";

import InvitesPanel from "@/components/invite/InvitesPanel";
import Frame from "@/components/site/Frame";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { requireSession } from "@/lib/account/session-server";
import { loadInvites } from "@/lib/play/personal-data";

export const metadata: Metadata = {
  title: "Invite links",
  description: "The links you have made to bring people into Zanaris.",
};

export const dynamic = "force-dynamic";

/**
 * `/account/invites`: your links, and a button to make another. The reads
 * are `loadInvites`, shared with the app's Account pane; whether you may
 * make links is the citizen row's to say, and the button asks the API.
 */
export default async function Invites() {
  const session = await requireSession();
  const loaded = await loadInvites(session);
  if (loaded.status === "signed_out") redirect("/account/login");
  if (loaded.status !== "ok" || loaded.view.page !== "invites") {
    return <Unavailable title="Invite links" text={loaded.status === "ok" ? "" : loaded.text} />;
  }
  return (
    <Frame>
      <InvitesPanel citizen={loaded.view.citizen} invites={loaded.view.invites} mail={loaded.view.mail} />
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
