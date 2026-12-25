import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import MessageView from "@/components/messages/MessageView";
import Frame from "@/components/site/Frame";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { requireSession } from "@/lib/account/session-server";
import { loadMessage } from "@/lib/play/personal-data";

export const metadata: Metadata = {
  title: "Message",
  description: "A message in your Zanaris Message Centre.",
};

export const dynamic = "force-dynamic";

/**
 * One message. **Reading it marks it read**: `accounts.message` returns the
 * row and stamps it in one call, so the read is never cached. The read is
 * `loadMessage`, shared with the app's Messages pane.
 */
export default async function Message({ params }: PageProps<"/messages/[id]">) {
  const session = await requireSession();
  const loaded = await loadMessage(session, (await params).id);
  if (loaded.status === "signed_out") redirect("/account/login");
  if (loaded.status === "missing") notFound();
  if (loaded.status !== "ok" || loaded.view.page !== "message") {
    return <Unavailable title="Message" text={loaded.status === "ok" ? "" : loaded.text} />;
  }
  return (
    <Frame>
      <MessageView message={loaded.view.message} />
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
