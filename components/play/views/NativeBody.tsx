"use client";

import type { ViewKind } from "@/lib/play/views";

import ClansView from "./ClansView";
import ClanView from "./ClanView";
import CommunityView from "./CommunityView";
import HiscoresView from "./HiscoresView";
import LogPaneView from "./LogPaneView";
import LogsView from "./LogsView";
import NativeView, { type ViewCtx } from "./NativeView";
import { AccountPane, MessagesPane, OwnerPane, SignInView } from "./PersonalView";
import RecordsView from "./RecordsView";

/** The kinds of view the app draws itself; every other address frames its page. */
export const NATIVE_KINDS: ReadonlySet<ViewKind> = new Set<ViewKind>([
  "community",
  "logs",
  "clans",
  "clan",
  "log",
  "records",
  "hiscores",
  "account",
  "owner",
  "messages",
]);

/** A native view, by kind. */
export default function NativeBody({ kind, ctx }: { kind: ViewKind; ctx: ViewCtx }) {
  switch (kind) {
    case "community":
      return <NativeView ctx={ctx} render={({ view }) => (view.kind === "community" ? <CommunityView data={view} ctx={ctx} /> : null)} />;
    case "logs":
      return <NativeView ctx={ctx} render={({ view }) => (view.kind === "logs" ? <LogsView data={view} ctx={ctx} /> : null)} />;
    case "clans":
      return <NativeView ctx={ctx} render={({ view }) => (view.kind === "clans" ? <ClansView data={view} /> : null)} />;
    case "log":
      return <NativeView ctx={ctx} render={({ view }) => (view.kind === "log" ? <LogPaneView data={view} /> : null)} />;
    case "clan":
      return <NativeView ctx={ctx} render={({ view }) => (view.kind === "clan" ? <ClanView data={view} /> : null)} />;
    // The boards ask the APIs the site's own tables ask.
    case "records":
      return <RecordsView ctx={ctx} />;
    case "hiscores":
      return <HiscoresView ctx={ctx} />;
    // Your own places: signed out, each says what it is and offers Log in.
    case "account":
    case "owner":
    case "messages":
      return (
        <NativeView
          ctx={ctx}
          render={({ view }) =>
            view.kind === "signin" ? (
              <SignInView what={view.what} ctx={ctx} />
            ) : view.kind === "account" ? (
              <AccountPane data={view} />
            ) : view.kind === "owner" ? (
              <OwnerPane data={view} />
            ) : view.kind === "messages" ? (
              <MessagesPane data={view} />
            ) : null
          }
        />
      );
    default:
      return null;
  }
}
