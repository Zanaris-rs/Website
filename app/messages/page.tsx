import type { Metadata } from "next";
import { redirect } from "next/navigation";

import MessageCentre from "@/components/messages/MessageCentre";
import Frame from "@/components/site/Frame";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { requireSession } from "@/lib/account/session-server";
import { loadMessageCentre } from "@/lib/play/personal-data";

export const metadata: Metadata = {
  title: "Message Centre",
  description:
    "Notices from the Zanaris staff, ban and mute notices, and your own tickets.",
};

/** Reads a cookie and a live inbox: never prerendered, never cached. */
export const dynamic = "force-dynamic";

/**
 * The Message Centre: staff notices, ban and mute notices, and your tickets.
 * The reads are `loadMessageCentre`, shared with the app's Messages pane.
 */
export default async function Messages() {
  const session = await requireSession();
  const loaded = await loadMessageCentre(session);
  if (loaded.status === "signed_out") redirect("/account/login");
  if (loaded.status !== "ok" || loaded.view.page !== "centre") {
    return <Unavailable title="Message Centre" text={loaded.status === "ok" ? "" : loaded.text} />;
  }
  return (
    <Frame>
      <MessageCentre messages={loaded.view.messages} tickets={loaded.view.tickets} />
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
