import "server-only";

import type { Session } from "@/lib/account/session";
import { readSession } from "@/lib/account/session-server";
import { sanitizeCss } from "@/lib/adventurer-log/css";
import { type DirectoryPage, loadDirectory } from "@/lib/adventurer-log/directory";
import { loadLogPage } from "@/lib/adventurer-log/page-data";
import { logStatement, parseDirectoryCursor, parseLog } from "@/lib/adventurer-log/queries";
import { INVALID_NAME, toDisplayName, toSafeName } from "@/lib/base37";
import type { Look } from "@/lib/chathead/look";
import { loadClan, loadClanDirectory, loadPhotoSitters, type PhotoSitter } from "@/lib/clans/page-data";
import { loadHub, loadYourLook } from "@/lib/community/hub";
import { loadNow } from "@/lib/community/now";
import { loadItem, searchItems } from "@/lib/items/sources";
import { query } from "@/lib/db";
import { readAllPosts } from "@/lib/news";
import { chatheadLooks } from "@/lib/outfits/looks";

import {
  loadAccountCentre,
  loadChangeEmail,
  loadChangePassword,
  loadCharacter,
  loadInvites,
  loadLogSettings,
  loadMessage,
  loadMessageCentre,
  loadMyClan,
  loadMyRecords,
  loadNewTicket,
  loadOutfit,
  loadTicket,
  type Personal,
} from "./personal-data";
import { newsView } from "./news";
import { type PlaceLink, viewOf, type ViewData, type ViewResponse } from "./views";

const missing = (title: string, text: string, next?: readonly PlaceLink[]): ViewResponse => ({
  title,
  view: next ? { kind: "missing", text, next } : { kind: "missing", text },
});

/** Where to look for a player whose log isn't there, or a clan that isn't. */
const LOOK_FOR_PLAYER: readonly PlaceLink[] = [
  { href: "/adventurers", label: "Find a player's log" },
  { href: "/hiscores", label: "Hiscores" },
];
const LOOK_FOR_CLAN: readonly PlaceLink[] = [{ href: "/clans", label: "All clans" }];

/**
 * The data behind the native view at `address`, read for `viewer` (the signed
 * session's name, or null). Each kind reads what the website's page for that
 * address reads, and words a failure the way that page does. Null when the
 * address has no native view, or its view fetches its own data (Records,
 * Hiscores).
 */
export async function loadView(address: string, session: Session | null): Promise<ViewResponse | null> {
  const view = viewOf(address);
  if (view === null) return null;
  const viewer = session?.u ?? null;
  const params = new URLSearchParams(view.address.split("?")[1] ?? "");

  switch (view.kind) {
    case "community": {
      const [hub, now, look] = await Promise.all([loadHub(), loadNow(), viewer ? loadYourLook(viewer).catch(() => null) : null]);
      return { title: "Community", view: { kind: "community", hub, now, you: viewer ? { username: viewer, look } : null } };
    }

    case "logs":
      return { title: "Adventurer Logs", view: await loadLogs(params) };

    case "log": {
      const username = view.key!;
      let data;
      try {
        data = await loadLogPage(username, viewer, params.get("show"));
      } catch (error) {
        console.error("[play] log read failed", error);
        return missing("Adventurer Log", "Adventurer Logs are unavailable right now. Try again shortly.");
      }
      if (data.result === "banned") return missing("Adventurer Log", "This Adventurer Log is not available.");
      if (data.result !== "ok") return missing("Adventurer Log", `There is no Adventurer Log for ${toDisplayName(username)}.`, LOOK_FOR_PLAYER);
      // As the log's page: the owner's stylesheet unless staff turned it off,
      // sanitised on every read.
      const styled = data.header.customCss.trim() !== "" && !data.header.cssDisabled;
      const css = styled ? sanitizeCss(data.header.customCss, data.header.username).css : "";
      const reader = viewer
        ? { username: viewer, isOwner: data.header.isOwner, blocked: data.header.viewerBlocked, canPost: data.header.viewerCanPost }
        : null;
      // The page keeps the header on the server; what leaves here is only the
      // sanitised CSS above, never the owner's text or that staff turned it off.
      const sent = { ...data, header: { ...data.header, customCss: "", cssDisabled: false } };
      return { title: `${toDisplayName(username)}'s log`, view: { kind: "log", data: sent, css, viewer: reader } };
    }

    case "clans":
      try {
        return { title: "Clans", view: { kind: "clans", clans: await loadClanDirectory() } };
      } catch (error) {
        console.error("[play] clan directory read failed", error);
        return missing("Clans", "Clans are unavailable right now. Try again shortly.");
      }

    case "clan": {
      let loaded;
      try {
        loaded = await loadClan(view.key!);
      } catch (error) {
        console.error("[play] clan read failed", error);
        return missing("Clan", "Clans are unavailable right now. Try again shortly.");
      }
      if (!loaded) return missing("Clan", "There is no such clan.", LOOK_FOR_CLAN);
      // The chatheads and the photo are niceties, as on the clan's page.
      let looks: Record<string, Look> = {};
      try {
        looks = Object.fromEntries(await chatheadLooks(loaded.members.map((m) => m.username)));
      } catch (error) {
        console.error("[play] roster chatheads failed", error);
      }
      let sitters: PhotoSitter[] = [];
      let leaderScene: string | null = null;
      try {
        ({ sitters, leaderScene } = await loadPhotoSitters(loaded.clan.leader, loaded.members));
      } catch (error) {
        console.error("[play] clan photo read failed", error);
      }
      return { title: loaded.clan.name, view: { kind: "clan", loaded, looks, sitters, leaderScene, viewer } };
    }

    case "news":
      try {
        return newsView(readAllPosts(), view.address);
      } catch (error) {
        console.error("[play] news read failed", error);
        return missing("News", "The news is unavailable right now. Try again shortly.");
      }

    case "item": {
      if (view.key === null) {
        const q = params.get("q")?.trim() ?? "";
        return { title: "Items", view: { kind: "item", page: "search", q, hits: searchItems(q) } };
      }
      const item = await loadItem(view.key);
      if (item === null) return missing("Items", "There is no such item.", [{ href: "/items", label: "Find an item" }]);
      return { title: item.name, view: { kind: "item", page: "item", item } };
    }

    case "account":
    case "owner":
    case "messages":
      return answer(view.kind, view.key!, await loadPersonal(view.key!, view.address, session));

    default:
      return null;
  }
}

/** The page a personal pane is on, read through the website page's own loader. */
function loadPersonal(page: string, address: string, session: Session | null): Promise<Personal<ViewData>> {
  const [path, query] = address.split("?");
  const id = path.split("/").pop() ?? "";
  switch (page) {
    case "centre":
      return path === "/messages" ? loadMessageCentre(session) : loadAccountCentre(session);
    case "email":
      return loadChangeEmail(session);
    case "password":
      return loadChangePassword(session);
    case "invites":
      return loadInvites(session);
    case "records":
      return loadMyRecords(session);
    case "settings":
      return loadLogSettings(session);
    case "clan":
      return loadMyClan(session);
    case "look":
    case "words":
    case "sheet":
      return loadCharacter(session, page);
    case "outfit":
      return loadOutfit(session, id, new URLSearchParams(query ?? "").get("import") === "1");
    case "message":
      return loadMessage(session, id);
    case "new":
      return loadNewTicket(session);
    case "ticket":
      return loadTicket(session, id);
    default:
      return Promise.resolve({ status: "missing", text: "There is nothing here." });
  }
}

const PERSONAL_TITLES: Record<string, string> = { account: "Account", owner: "Edit your log", messages: "Messages" };
const SIGN_IN_FOR: Record<string, string> = {
  account: "your account",
  owner: "your Adventurer Log's settings",
  messages: "your messages",
};

function answer(kind: string, page: string, result: Personal<ViewData>): ViewResponse {
  const title = PERSONAL_TITLES[kind] ?? "Zanaris";
  switch (result.status) {
    case "signed_out":
      return { title, view: { kind: "signin", what: SIGN_IN_FOR[kind] ?? "this" } };
    case "unavailable":
    case "missing":
      return missing(title, result.text);
    case "ok":
      return { title, view: result.view };
  }
}

/** The directory, and its name box: a name with a log is `found`, for the pane to open. */
async function loadLogs(params: URLSearchParams): Promise<ViewData> {
  const wanted = params.get("name")?.trim() ?? "";
  let notice: string | null = null;
  let found: string | null = null;
  if (wanted !== "") {
    const username = toSafeName(wanted);
    if (username === INVALID_NAME) {
      notice = "That is not a player's name.";
    } else {
      try {
        const statement = logStatement(username, null);
        if (parseLog(await query<Record<string, unknown>>(statement.text, statement.values)).result === "ok") found = username;
      } catch (error) {
        console.error("[play] directory search failed", error);
        notice = "Adventurer Logs are unavailable right now. Try again shortly.";
      }
      if (found === null) notice ??= `There is no Adventurer Log for ${toDisplayName(username)}.`;
    }
  }

  const before = parseDirectoryCursor(new URLSearchParams({ at: params.get("at") ?? "", after: params.get("after") ?? "" }));
  let page: DirectoryPage;
  try {
    page = await loadDirectory(before);
  } catch (error) {
    console.error("[play] directory read failed", error);
    return { kind: "missing", text: "Adventurer Logs are unavailable right now. Try again shortly." };
  }
  return { kind: "logs", page, wanted, notice, found };
}

/** The reader's signed session, or null. */
export async function viewerSession(): Promise<Session | null> {
  return readSession();
}
