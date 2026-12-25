import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import TicketThread from "@/components/messages/TicketThread";
import Frame from "@/components/site/Frame";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { requireSession } from "@/lib/account/session-server";
import { loadTicket } from "@/lib/play/personal-data";

export const metadata: Metadata = {
  title: "Ticket",
  description: "A ticket you opened with the Zanaris staff.",
};

export const dynamic = "force-dynamic";

/**
 * One of the player's own tickets: the thread, and a reply box while it is
 * open. The read is `loadTicket`, shared with the app's Messages pane.
 */
export default async function Ticket({ params }: PageProps<"/messages/tickets/[id]">) {
  const session = await requireSession();
  const loaded = await loadTicket(session, (await params).id);
  if (loaded.status === "signed_out") redirect("/account/login");
  if (loaded.status === "missing") notFound();
  if (loaded.status !== "ok" || loaded.view.page !== "ticket") {
    return <Unavailable title="Ticket" text={loaded.status === "ok" ? "" : loaded.text} />;
  }
  return (
    <Frame>
      <TicketThread ticket={loaded.view.ticket} />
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
