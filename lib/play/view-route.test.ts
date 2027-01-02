import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/play/view/route";

/**
 * The one route behind the app's native panes. It reads through the same
 * loaders the website's pages use, so these mock the loaders and test what
 * the route itself decides: which view, who is reading, what a missing or
 * banned log says, and that the owner's stylesheet is sanitised here.
 * (The route lives in `app/`; its test sits here, where vitest looks.)
 */

vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({
  viewer: null as string | null,
  log: null as unknown,
  header: {} as Record<string, unknown>,
  hub: null as unknown,
  now: null as unknown,
  accountDown: false,
}));

vi.mock("@/lib/db", () => ({
  isConfigured: () => true,
  query: vi.fn(async (text: string) => (text === "select * from accounts.adventure_log($1, $2)" ? [state.header] : [])),
}));
vi.mock("@/lib/account/session-server", () => ({
  readSession: vi.fn(async () => (state.viewer ? { u: state.viewer } : null)),
}));
vi.mock("@/lib/adventurer-log/page-data", () => ({ loadLogPage: vi.fn(async () => state.log) }));
vi.mock("@/lib/community/hub", () => ({
  loadHub: vi.fn(async () => state.hub),
  loadYourLook: vi.fn(async () => null),
}));
vi.mock("@/lib/community/now", () => ({ loadNow: vi.fn(async () => state.now) }));
vi.mock("@/lib/adventurer-log/directory", async (real) => ({
  ...(await real<typeof import("@/lib/adventurer-log/directory")>()),
  loadDirectory: vi.fn(async () => ({ entries: [], next: null })),
}));
vi.mock("@/lib/clans/page-data", () => ({
  loadClanDirectory: vi.fn(async () => []),
  loadClan: vi.fn(async () => null),
  loadPhotoSitters: vi.fn(async () => ({ sitters: [], leaderScene: null })),
}));
vi.mock("@/lib/outfits/looks", () => ({ chatheadLooks: vi.fn(async () => new Map()) }));
vi.mock("@/lib/account/profile-server", () => ({
  loadAccount: vi.fn(async (session: { u: string }) =>
    state.accountDown ? { status: "unavailable" } : { status: "ok", profile: { username: session.u, email: "a@example.com", salt: "$2a$10$abcdefghijklmnopqrstuv" } },
  ),
}));

const okLog = (customCss: string) => ({
  result: "ok",
  header: { result: "ok", username: "zezima", customCss, cssDisabled: false, isOwner: false, viewerBlocked: false, viewerCanPost: false },
  name: "Zezima",
  show: "all",
  pinned: null,
  first: null,
  skills: [],
  outfits: [],
  records: [],
  persona: {},
  outfitLook: null,
  clan: null,
});

const headerRow = {
  result: "ok", username: "zezima", joined_at: "2026-09-01T00:00:00Z", about: "", custom_css: "",
  css_disabled: false, hidden_categories: 0, is_owner: false, viewer_blocked: false, viewer_can_post: false,
  greeting: "", greeting_colour: 0, greeting_effect: 0, hidden_parts: 0,
};

async function view(at: string) {
  const response = await GET(new NextRequest(`http://localhost/api/play/view?at=${encodeURIComponent(at)}`));
  return { status: response.status, body: response.status === 200 ? await response.json() : null };
}

beforeEach(() => {
  state.viewer = null;
  state.log = okLog("");
  state.header = headerRow;
  state.hub = null;
  state.accountDown = false;
});

describe("GET /api/play/view", () => {
  it("answers a log for a signed-out reader", async () => {
    const { status, body } = await view("/adventurer/Zezima");
    expect(status).toBe(200);
    expect(body.view.kind).toBe("log");
    expect(body.view.viewer).toBeNull();
    expect(body.title).toBe("Zezima's log");
  });

  it("gives a signed-in reader the page's reader shape", async () => {
    state.viewer = "bob";
    const { body } = await view("/adventurer/zezima");
    expect(body.view.viewer).toEqual({ username: "bob", isOwner: false, blocked: false, canPost: false });
  });

  it("says a banned log is not available", async () => {
    state.log = { result: "banned" };
    const { body } = await view("/adventurer/zezima");
    expect(body.view).toEqual({ kind: "missing", text: "This Adventurer Log is not available." });
  });

  it("says when there is no such log", async () => {
    state.log = { result: "not_found" };
    const { body } = await view("/adventurer/zezima");
    expect(body.view).toEqual({
      kind: "missing",
      text: "There is no Adventurer Log for Zezima.",
      next: [
        { href: "/adventurers", label: "Find a player's log" },
        { href: "/hiscores", label: "Hiscores" },
      ],
    });
  });

  it("sanitises the owner's stylesheet", async () => {
    state.log = okLog("body{color:red}");
    const { body } = await view("/adventurer/zezima");
    expect(body.view.css).toContain(".al-root");
  });

  it("never sends the owner's raw stylesheet, or that staff turned it off", async () => {
    // The page keeps the header on the server and sends only the sanitised
    // CSS; a stylesheet staff took down must not be readable here either.
    state.log = { ...okLog("/* taken down */ body{color:red}"), header: { ...okLog("").header, customCss: "/* taken down */ body{color:red}", cssDisabled: true } };
    const { body } = await view("/adventurer/zezima");
    const text = JSON.stringify(body);
    expect(text).not.toContain("taken down");
    expect(body.view.data.header.customCss).toBe("");
    expect(body.view.data.header.cssDisabled).toBe(false);
    expect(body.view.css).toBe("");
  });

  it("returns found for a directory search that matches", async () => {
    const { body } = await view("/adventurers?name=Zezima");
    expect(body.view.kind).toBe("logs");
    expect(body.view.found).toBe("zezima");
  });

  it("says a directory search that matches nothing", async () => {
    state.header = { ...headerRow, result: "not_found" };
    const { body } = await view("/adventurers?name=Nobody");
    expect(body.view.found).toBeNull();
    expect(body.view.notice).toBe("There is no Adventurer Log for Nobody.");
  });

  it("keeps a failing hub box failing and the rest ok", async () => {
    state.hub = { square: { ok: true, value: [] }, top: { ok: false }, records: { ok: true, value: [] }, recent: { ok: true, value: [] }, clans: { ok: true, value: [] } };
    state.now = { market: { ok: false }, runs: { ok: true, value: [] }, clans: { ok: true, value: [] }, news: { ok: true, value: null }, worlds: { ok: true, value: [] } };
    const { body } = await view("/community");
    expect(body.view.hub.top).toEqual({ ok: false });
    expect(body.view.hub.recent.ok).toBe(true);
    expect(body.view.you).toBeNull();
    expect(body.view.now.market).toEqual({ ok: false });
    expect(body.view.now.runs.ok).toBe(true);
  });

  it("says when a clan does not exist", async () => {
    const { body } = await view("/clan/nobody");
    expect(body.view).toEqual({ kind: "missing", text: "There is no such clan.", next: [{ href: "/clans", label: "All clans" }] });
  });

  it("reads the news from the repository's posts", async () => {
    const { status, body } = await view("/news/welcome-to-zanaris");
    expect(status).toBe(200);
    expect(body.view).toMatchObject({ kind: "news", page: "post", post: { slug: "welcome-to-zanaris", category: { slug: "website" } } });
    expect(body.view.post.html).toContain("stone-button");
  });

  it("refuses an address with no native view", async () => {
    expect((await view("/economy")).status).toBe(400);
  });

  it("has no data for a view the client fetches itself", async () => {
    expect((await view("/hiscores/records")).status).toBe(404);
  });

  it("asks a signed-out reader to log in for every place of their own, never an error", async () => {
    for (const at of [
      "/account",
      "/account/email",
      "/account/invites",
      "/account/records",
      "/account/adventurer-log",
      "/account/adventurer-log/clan",
      "/account/adventurer-log/character/words",
      "/account/adventurer-log/character/outfit/2",
      "/messages",
      "/messages/3",
      "/messages/new",
      "/messages/tickets/9",
    ]) {
      const { status, body } = await view(at);
      expect(status, at).toBe(200);
      expect(body.view.kind, at).toBe("signin");
    }
  });

  it("draws the password form for a signed-in reader", async () => {
    state.viewer = "zezima";
    const { body } = await view("/account/password");
    expect(body.view).toEqual({ kind: "account", page: "password" });
  });

  it("draws the email form with the address on the account", async () => {
    state.viewer = "zezima";
    const { body } = await view("/account/email");
    expect(body.view).toEqual({ kind: "account", page: "email", current: "a@example.com" });
  });

  it("says the account is unavailable when it can't be read", async () => {
    state.viewer = "zezima";
    state.accountDown = true;
    const { body } = await view("/account/email");
    expect(body.view.kind).toBe("missing");
  });

  it("says a message that isn't yours or doesn't exist is not there", async () => {
    state.viewer = "zezima";
    const { body } = await view("/messages/3");
    expect(body.view).toEqual({ kind: "missing", text: "There is no such message." });
  });

  it("never sends the account's password salt to the pane", async () => {
    state.viewer = "zezima";
    const { body } = await view("/account");
    expect(body.view.page).toBe("centre");
    expect(JSON.stringify(body)).not.toContain("$2a$10$");
    expect(body.view.profile.salt ?? "").toBe("");
  });
});
