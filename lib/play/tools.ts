/**
 * What can go in a pane, and what each is called.
 *
 * A tool is one of the bar's, the account (`you`), Settings, or one of this
 * site's own pages by path (`page:/messages`). Ids are stored in the browser,
 * so `isToolId` checks every one read back.
 */

/**
 * The tools the bar offers, in the bar's order: the community first, then
 * talk and news, then the game's helpers and its reference tools.
 */
export const BAR_TOOLS = [
  "community",
  "hiscores",
  "records",
  "logs",
  "clans",
  "chat",
  "news",
  "worlds",
  "timers",
  "map",
  "grounditems",
  "shops",
  "market",
  "drops",
  "quests",
  "items",
  "clues",
  "xpcalc",
  "combatcalc",
] as const;

export type BarTool = (typeof BAR_TOOLS)[number];

/**
 * Every tool id. `you` is the account tool (the Welcome box when signed out),
 * opened from the right end of the bar rather than from the strip. A page tool
 * is one of this site's own pages, by path: `page:/messages`.
 */
export type ToolId = BarTool | "you" | "settings" | `page:/${string}`;

const PAGE_TITLES: Record<string, string> = {
  "/messages": "Messages",
  "/account": "Account",
  "/account/invites": "Invites",
  "/account/records": "Your records",
  "/account/adventurer-log": "Your Adventurer Log",
  "/worldmap": "Map",
  "/grounditems": "Ground items",
  "/shops": "Shops",
  "/market": "Market",
  "/drops": "Drop tables",
  "/quests": "Quests",
  "/items": "Items",
  "/clues": "Clue scrolls",
  "/calculators/xp": "XP calculator",
  "/calculators/combat": "Combat calculator",
  "/clans": "Clans",
  "/rules": "Rules",
  "/register": "Register",
  "/hiscores": "Hiscores",
  "/hiscores/records": "Records",
  "/news": "News",
  "/adventurers": "Adventurer Logs",
  "/community": "Community",
  "/serverlist": "Worlds",
};

/** What a tool is called on its pane and in messages. */
export function toolName(tool: ToolId): string {
  switch (tool) {
    case "community":
      return "The Square";
    case "records":
      return "Records";
    case "logs":
      return "Adventurer Logs";
    case "chat":
      return "Chat";
    case "hiscores":
      return "Hiscores";
    case "worlds":
      return "Worlds";
    case "timers":
      return "Timers";
    case "map":
      return "Map";
    case "grounditems":
      return "Ground items";
    case "shops":
      return "Shops";
    case "market":
      return "Market";
    case "drops":
      return "Drop tables";
    case "quests":
      return "Quests";
    case "items":
      return "Items";
    case "clues":
      return "Clue scrolls";
    case "xpcalc":
      return "XP calculator";
    case "combatcalc":
      return "Combat calculator";
    case "news":
      return "News";
    case "clans":
      return "Clans";
    case "you":
      return "You";
    case "settings":
      return "Settings";
    default: {
      const full = pagePath(tool);
      if (full === null) return "Page";
      const path = full.split("?")[0].replace(/\/+$/, "") || "/";
      if (PAGE_TITLES[path]) return PAGE_TITLES[path];
      if (path.startsWith("/hiscores")) return "Hiscores";
      if (path.startsWith("/messages")) return "Messages";
      if (path.startsWith("/account")) return "Account";
      if (path.startsWith("/join/")) return "Invite";
      if (path.startsWith("/adventurer/")) return "Adventurer Log";
      if (path.startsWith("/clan/")) return "Clan";
      if (path.startsWith("/news/")) return "News";
      if (path.startsWith("/shops/")) return "Shops";
      if (path.startsWith("/market/")) return "Market";
      if (path.startsWith("/drops/")) return "Drop tables";
      if (path.startsWith("/quests/")) return "Quests";
      if (path.startsWith("/clues/")) return "Clue scrolls";
      return "Page";
    }
  }
}

/** `page:/messages` -> `/messages`; anything else -> null. */
export function pagePath(tool: ToolId): string | null {
  return typeof tool === "string" && tool.startsWith("page:/") ? tool.slice(5) : null;
}

/**
 * A page tool for one of this site's own paths, or null. Only a plain
 * same-site path is accepted: no scheme, no `//host`, no backslashes, so a
 * stored or crafted id can never frame another site.
 */
export function pageTool(path: string): ToolId | null {
  if (!/^\/[A-Za-z0-9/_\-.?=&%]*$/.test(path) || path.startsWith("//") || path.includes("..")) {
    return null;
  }
  return `page:${path}` as ToolId;
}

export function isToolId(value: unknown): value is ToolId {
  if (typeof value !== "string") return false;
  if ((BAR_TOOLS as readonly string[]).includes(value)) return true;
  if (value === "you" || value === "settings") return true;
  return value.startsWith("page:/") && pageTool(value.slice(5)) !== null;
}

