import type { Metadata } from "next";
import { redirect } from "next/navigation";

import BlockList from "@/components/adventurer-log/BlockList";
import CssEditor from "@/components/adventurer-log/CssEditor";
import LogShows from "@/components/adventurer-log/LogShows";
import OwnerNav from "@/components/adventurer-log/OwnerNav";
import styles from "@/components/adventurer-log/Settings.module.css";
import Frame from "@/components/site/Frame";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { requireSession } from "@/lib/account/session-server";
import { logHref } from "@/lib/adventurer-log/href";
import { loadLogSettings } from "@/lib/play/personal-data";

export const metadata: Metadata = {
  title: "Log settings",
  description: "How your Adventurer Log reads: what it shows, its style, and who may reply.",
};

export const dynamic = "force-dynamic";

/**
 * `/account/adventurer-log`: Log settings, in three boxes: what the log
 * shows, its stylesheet, and who may not reply on it. The reads are
 * `loadLogSettings`, shared with the app's Your log pane.
 */
export default async function LogSettingsPage() {
  const session = await requireSession();
  const loaded = await loadLogSettings(session);
  if (loaded.status === "signed_out") redirect("/account/login");
  if (loaded.status !== "ok" || loaded.view.page !== "settings") {
    return <Unavailable title="Log settings" text={loaded.status === "ok" ? "" : loaded.text} links={[{ href: "/account", text: "Account Centre" }]} />;
  }
  const { username, hidden, css, cssDisabled, dropped, blocked, replies } = loaded.view;
  return (
    <Frame>
      <OwnerNav title="Log settings" username={username} current="settings" />
      <Panel align="left" width="100%">
        <h2 className={styles.title}>What your log shows</h2>
        <LogShows initial={hidden} />
      </Panel>
      <Panel align="left" width="100%">
        <h2 className={styles.title}>Your adventurer log&rsquo;s style</h2>
        <CssEditor initial={css} disabled={cssDisabled} dropped={dropped} logHref={logHref(username)} />
      </Panel>
      <Panel align="left" width="100%">
        <h2 className={styles.title}>Blocked players</h2>
        <BlockList owner={username} initial={blocked} replies={replies} />
      </Panel>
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
