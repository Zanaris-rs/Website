/**
 * The sidebar: every kind of pane in one list, your own things first, and
 * which entry a pane's place lights. Also the switch that makes your log
 * (and your clan) one place with two modes. Pure rules; `StageSidebar` and
 * `PlayApp` draw them.
 */

import type { PlayAccount } from "./account";
import type { ToolId } from "./tools";

/** The game and the panes that help it, opened beside it rather than as places. */
export type Helper = "game" | "chat" | "worlds" | "timers";

export type SidebarEntry = {
  readonly id: string;
  readonly label: string;
  /** The sprite, by the tool it is. */
  readonly tool: ToolId;
  /** A place it opens; none for the game and its helpers. */
  readonly address?: string;
  readonly helper?: Helper;
};

export type SidebarSection = { readonly title: string; readonly entries: readonly SidebarEntry[] };

/** Clan ranks that can manage the clan (its ranks and page) by default. */
const MANAGERS = new Set(["leader", "general", "captain"]);

export function sidebarSections(account: PlayAccount | null): SidebarSection[] {
  const you: SidebarEntry[] = account
    ? [
        { id: "your-log", label: "Your log", tool: "you", address: `/adventurer/${account.username}` },
        account.clan
          ? { id: "your-clan", label: "Your clan", tool: "clans", address: `/clan/${account.clan.slug}` }
          : { id: "your-clan", label: "Find a clan", tool: "clans", address: "/clans" },
        { id: "your-records", label: "Your records", tool: "page:/account/records", address: "/account/records" },
        { id: "messages", label: "Messages", tool: "page:/messages", address: "/messages" },
        { id: "account", label: "Account", tool: "page:/account", address: "/account" },
      ]
    : [];
  return [
    // Signed out, logging in is the bar's own button: one place for it.
    ...(you.length ? [{ title: "You", entries: you }] : []),
    {
      title: "Community",
      entries: [
        { id: "square", label: "The Square", tool: "community", address: "/community" },
        { id: "logs", label: "Logs", tool: "logs", address: "/adventurers" },
        { id: "clans", label: "Clans", tool: "clans", address: "/clans" },
        { id: "hiscores", label: "Hiscores", tool: "hiscores", address: "/hiscores" },
        { id: "records", label: "Records", tool: "records", address: "/hiscores/records" },
        { id: "news", label: "News", tool: "news", address: "/news" },
      ],
    },
    // What you use while playing, opened beside the game...
    {
      title: "Play",
      entries: [
        { id: "game", label: "The game", tool: "worlds", helper: "game" },
        { id: "chat", label: "Chat", tool: "chat", helper: "chat" },
        { id: "worlds", label: "Worlds", tool: "worlds", helper: "worlds" },
        { id: "timers", label: "Timers", tool: "timers", helper: "timers" },
      ],
    },
    // ...what you follow while you play, step by step...
    {
      title: "Guides",
      entries: [
        { id: "quests", label: "Quests", tool: "quests", address: "/quests" },
        { id: "clues", label: "Clue scrolls", tool: "clues", address: "/clues" },
        { id: "xpcalc", label: "XP calculator", tool: "xpcalc", address: "/calculators/xp" },
        { id: "combatcalc", label: "Combat calculator", tool: "combatcalc", address: "/calculators/combat" },
      ],
    },
    // ...and what you look things up in: an item first, since most lookups
    // are "where do I get this?", then the places and tables behind it.
    {
      title: "Look up",
      entries: [
        { id: "items", label: "Items", tool: "items", address: "/items" },
        { id: "map", label: "Map", tool: "map", address: "/worldmap" },
        { id: "atlas", label: "Atlas", tool: "page:/atlas", address: "/atlas" },
        { id: "market", label: "Market", tool: "market", address: "/market" },
        { id: "shops", label: "Shops", tool: "shops", address: "/shops/items" },
        { id: "drops", label: "Drop tables", tool: "drops", address: "/drops" },
        { id: "grounditems", label: "Ground items", tool: "grounditems", address: "/grounditems" },
      ],
    },
  ];
}

const pathOf = (address: string) => address.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

function ownLog(path: string, account: PlayAccount): boolean {
  return path.toLowerCase() === `/adventurer/${account.username.toLowerCase()}`;
}

function ownClan(path: string, account: PlayAccount): boolean {
  return account.clan !== null && path === `/clan/${account.clan.slug}`;
}

/** The sidebar entry the place at `address` lights. Your own things win over the community's lists. */
export function litEntry(address: string, account: PlayAccount | null): string | null {
  const path = pathOf(address);
  if (account) {
    if (ownLog(path, account)) return "your-log";
    if (under(path, "/account/adventurer-log/clan") || ownClan(path, account)) return "your-clan";
    if (under(path, "/account/adventurer-log")) return "your-log";
    if (path === "/account/records") return "your-records";
    if (under(path, "/messages")) return "messages";
    if (under(path, "/account")) return "account";
  }
  if (path === "/community") return "square";
  if (path === "/adventurers" || path.startsWith("/adventurer/")) return "logs";
  if (path === "/clans" || path.startsWith("/clan/")) return "clans";
  if (under(path, "/hiscores/records")) return "records";
  if (under(path, "/hiscores")) return "hiscores";
  if (under(path, "/news")) return "news";
  if (under(path, "/worldmap")) return "map";
  if (path === "/atlas") return "atlas";
  if (path === "/grounditems") return "grounditems";
  if (under(path, "/shops")) return "shops";
  if (under(path, "/market")) return "market";
  if (under(path, "/drops")) return "drops";
  if (under(path, "/quests")) return "quests";
  if (under(path, "/clues")) return "clues";
  if (under(path, "/items")) return "items";
  if (path === "/calculators/xp") return "xpcalc";
  if (path === "/calculators/combat") return "combatcalc";
  return null;
}

export type ModeSwitch = {
  readonly a: { readonly label: string; readonly address: string };
  readonly b: { readonly label: string; readonly address: string };
  readonly on: "a" | "b";
};

/**
 * Your log, and your clan, are each one place with two modes: what visitors
 * see, and changing it. The switch for the place at `address`, with the mode
 * it is in; null anywhere else.
 */
export function modeSwitch(address: string, account: PlayAccount | null): ModeSwitch | null {
  if (!account) return null;
  const path = pathOf(address);
  if (account.clan && (ownClan(path, account) || under(path, "/account/adventurer-log/clan"))) {
    return {
      a: { label: "Clan page", address: `/clan/${account.clan.slug}` },
      b: { label: MANAGERS.has(account.clan.rank.toLowerCase()) ? "Manage" : "Membership", address: "/account/adventurer-log/clan" },
      on: ownClan(path, account) ? "a" : "b",
    };
  }
  if (under(path, "/account/adventurer-log/clan")) return null;
  if (ownLog(path, account) || under(path, "/account/adventurer-log")) {
    return {
      a: { label: "Visitor view", address: `/adventurer/${account.username}` },
      b: { label: "Edit", address: "/account/adventurer-log/character" },
      on: ownLog(path, account) ? "a" : "b",
    };
  }
  return null;
}
