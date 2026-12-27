import type { Metadata } from "next";
import { redirect } from "next/navigation";

import OwnerNav from "@/components/adventurer-log/OwnerNav";
import RecordsPanel from "@/components/records/RecordsPanel";
import Frame from "@/components/site/Frame";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { requireSession } from "@/lib/account/session-server";
import { loadMyRecords } from "@/lib/play/personal-data";

export const metadata: Metadata = {
  title: "Records",
  description: "Start and stop a timed XP record.",
};

export const dynamic = "force-dynamic";

/**
 * `/account/records`: start a record, watch the timer, stop it, and see why
 * it did or did not count. One of the owner's pages (`OwnerNav`). The reads
 * are `loadMyRecords`, shared with the app's Your log pane.
 */
export default async function AccountRecords() {
  const session = await requireSession();
  const loaded = await loadMyRecords(session);
  if (loaded.status === "signed_out") redirect("/account/login");
  if (loaded.status !== "ok" || loaded.view.page !== "records") {
    return <Unavailable title="Records" text={loaded.status === "ok" ? "" : loaded.text} links={[{ href: "/account", text: "Account Centre" }]} />;
  }
  const { username, current, skills, history, blocked } = loaded.view;
  return (
    <Frame>
      <OwnerNav title="Your records" username={username} current="records" />
      <RecordsPanel current={current} skills={skills} history={history} blocked={blocked} />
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
