"use client";

import LogView from "@/components/adventurer-log/LogView";
import ReportButton from "@/components/adventurer-log/ReportButton";
import { scopedCss, type ViewData } from "@/lib/play/views";

import v from "./Views.module.css";

/**
 * A player's Adventurer Log in a pane, in its own look: the one view that
 * does not take the app's, because a log is its owner's to dress. Their
 * stylesheet is kept to this pane (`scopedCss`), so two logs open side by side
 * never style each other, and nothing of it reaches the app around it.
 */
export default function LogPaneView({ data }: { data: Extract<ViewData, { kind: "log" }> }) {
  const log = data.data;
  const username = log.header.username;
  // As the log's page: the strip is only ever the report button, for a signed-in reader.
  const bar = data.viewer && !log.header.isOwner ? <ReportButton target={{ kind: "log", name: username }} label="Report this log" /> : null;
  return (
    <div className={v.log} data-log={username}>
      <LogView
        header={log.header}
        name={log.name}
        skills={log.skills}
        first={log.first}
        show={log.show}
        pinned={log.pinned}
        bar={bar}
        viewer={data.viewer}
        css={scopedCss(data.css, username)}
        persona={log.persona}
        outfitLook={log.outfitLook}
        outfits={log.outfits}
        records={log.records}
        clan={log.clan}
      />
    </div>
  );
}
