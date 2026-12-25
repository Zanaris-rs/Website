import type { Metadata } from "next";
import { redirect } from "next/navigation";

import AccountCentre from "@/components/account/AccountCentre";
import Frame from "@/components/site/Frame";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { requireSession } from "@/lib/account/session-server";
import { loadAccountCentre } from "@/lib/play/personal-data";

export const metadata: Metadata = {
  title: "Account Centre",
  description: "Your Zanaris account: status, recent logins and settings.",
};

/**
 * Reads a cookie and a live account row, so it can never be prerendered and
 * must never be cached — a cached copy is one reader's account served to the
 * next.
 */
export const dynamic = "force-dynamic";

/**
 * The account centre. Its reads are `loadAccountCentre`, shared with the
 * app's Account pane; every one keys on the signed cookie's name, through
 * functions the `website` role can only `EXECUTE`.
 *
 * Every `redirect()` here sits outside a `try`: it works by throwing.
 */
export default async function Account() {
  const session = await requireSession();
  const loaded = await loadAccountCentre(session);
  if (loaded.status === "signed_out") redirect("/account/login");
  if (loaded.status !== "ok" || loaded.view.page !== "centre") {
    return <Unavailable title="Account Centre" text={loaded.status === "ok" ? "" : loaded.text} />;
  }
  const { profile, logins, unread, citizen, look } = loaded.view;
  return (
    <Frame>
      <AccountCentre profile={profile} logins={logins} unread={unread} citizen={citizen} look={look} />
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
