import type { Metadata } from "next";
import { redirect } from "next/navigation";

import ChangeEmailForm from "@/components/account/ChangeEmailForm";
import Frame from "@/components/site/Frame";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { requireSession } from "@/lib/account/session-server";
import { loadChangeEmail } from "@/lib/play/personal-data";

export const metadata: Metadata = {
  title: "Change email",
  description: "Change the contact email on your Zanaris account.",
};

export const dynamic = "force-dynamic";

/**
 * Unlike the password form, this one reads the account row: the page shows
 * the address on file, so that "change it" is a decision rather than a blank
 * box. The read is `loadChangeEmail`, shared with the app's Account pane.
 */
export default async function ChangeEmail() {
  const session = await requireSession();
  const loaded = await loadChangeEmail(session);
  if (loaded.status === "signed_out") redirect("/account/login");
  if (loaded.status !== "ok" || loaded.view.page !== "email") {
    return <Unavailable title="Change email" text={loaded.status === "ok" ? "" : loaded.text} />;
  }
  return (
    <Frame>
      <ChangeEmailForm current={loaded.view.current} />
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
