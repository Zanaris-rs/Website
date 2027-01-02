"use client";

import dynamic from "next/dynamic";

import type { ViewKind } from "@/lib/play/views";

import ClansView from "./ClansView";
import ClanView from "./ClanView";
import CommunityView from "./CommunityView";
import HiscoresView from "./HiscoresView";
import LogPaneView from "./LogPaneView";
import LogsView from "./LogsView";
import NativeView, { type ViewCtx } from "./NativeView";
import NewsView from "./NewsView";
import { AccountPane, MessagesPane, OwnerPane, SignInView } from "./PersonalView";
import RecordsView from "./RecordsView";
import v from "./Views.module.css";

// The reference tools carry their own data (a few hundred KB of JSON) or a
// map: each is its own chunk, loaded when a pane first shows it, so
// the window that holds the game doesn't wait for any of them.
const loading = () => <div className={v.state}>Loading…</div>;
const MapView = dynamic(() => import("../map/MapView"), { ssr: false, loading });
const XpCalcView = dynamic(() => import("../calc/XpCalcView"), { ssr: false, loading });
const CombatCalcView = dynamic(() => import("../calc/CombatCalcView"), { ssr: false, loading });
const GroundItemsView = dynamic(() => import("./GroundItemsView"), { ssr: false, loading });
const ShopsView = dynamic(() => import("./ShopsView"), { ssr: false, loading });
const DropsView = dynamic(() => import("./DropsView"), { ssr: false, loading });
const QuestsView = dynamic(() => import("./QuestsView"), { ssr: false, loading });
const MarketView = dynamic(() => import("./MarketView"), { ssr: false, loading });
const ItemView = dynamic(() => import("./ItemView"), { ssr: false, loading });
const CluesView = dynamic(() => import("./CluesView"), { ssr: false, loading });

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
  "map",
  "grounditems",
  "shops",
  "market",
  "drops",
  "quests",
  "xpcalc",
  "combatcalc",
  "news",
  "item",
  "clues",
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
    case "news":
      return <NativeView ctx={ctx} render={({ view }) => (view.kind === "news" ? <NewsView data={view} /> : null)} />;
    // The boards ask the APIs the site's own tables ask.
    case "records":
      return <RecordsView ctx={ctx} />;
    case "hiscores":
      return <HiscoresView ctx={ctx} />;
    case "market":
      return <MarketView ctx={ctx} />;
    // The reference tools: their data ships with the app, nothing is fetched.
    case "map":
      return <MapView ctx={ctx} />;
    case "grounditems":
      return <GroundItemsView ctx={ctx} />;
    case "shops":
      return <ShopsView ctx={ctx} />;
    case "drops":
      return <DropsView ctx={ctx} />;
    case "quests":
      return <QuestsView ctx={ctx} />;
    case "item":
      return <ItemView ctx={ctx} />;
    case "clues":
      return <CluesView ctx={ctx} />;
    case "xpcalc":
      return <XpCalcView ctx={ctx} />;
    case "combatcalc":
      return <CombatCalcView ctx={ctx} />;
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
