import { describe, expect, it } from "vitest";

import { entryFor } from "./entry";

const doc = (path: string, extra: Partial<Parameters<typeof entryFor>[0]> = {}) =>
  entryFor({
    method: "GET",
    path,
    search: "",
    dest: "document",
    userAgent: "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Safari/605.1.15",
    ...extra,
  });

describe("entryFor", () => {
  it("opens the app for a browser opening a page of the site", () => {
    expect(doc("/adventurer/zezima")).toEqual({ kind: "app", at: "/adventurer/zezima" });
    expect(doc("/account")).toEqual({ kind: "app", at: "/account" });
    expect(doc("/news/hello-world")).toEqual({ kind: "app", at: "/news/hello-world" });
    expect(doc("/clan/wise-old-men")).toEqual({ kind: "app", at: "/clan/wise-old-men" });
  });

  it("keeps the query of the address it opens", () => {
    expect(doc("/adventurer/zezima", { search: "?show=posts" })).toEqual({
      kind: "app",
      at: "/adventurer/zezima?show=posts",
    });
  });

  it("opens the app as it was left for the front door and the title screen", () => {
    expect(doc("/")).toEqual({ kind: "app", at: "/" });
    expect(doc("/title")).toEqual({ kind: "app", at: "/" });
  });

  it("gives a pane's frame, a fetch and anything not a document the real page", () => {
    for (const dest of ["iframe", "frame", "empty", "embed", "object", "image", "script"]) {
      expect(doc("/adventurer/zezima", { dest })).toEqual({ kind: "page" });
    }
  });

  it("gives a request that names no destination the real page", () => {
    expect(doc("/adventurer/zezima", { dest: null })).toEqual({ kind: "page" });
  });

  it("gives link previews and crawlers the real page", () => {
    for (const userAgent of [
      "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "facebookexternalhit/1.1",
      "Twitterbot/1.0",
      "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
      "Mozilla/5.0 (compatible; bingbot/2.0)",
      "WhatsApp/2.23",
      "TelegramBot (like TwitterBot)",
    ]) {
      expect(doc("/adventurer/zezima", { userAgent })).toEqual({ kind: "page" });
    }
  });

  it("never answers a form post with the app", () => {
    expect(doc("/account/login", { method: "POST" })).toEqual({ kind: "page" });
    expect(doc("/account", { method: "HEAD" })).toEqual({ kind: "page" });
  });

  it("leaves the app itself, the API and Next's own files alone", () => {
    for (const path of ["/play", "/play/stub-game.html", "/api/play/view", "/_next/static/x.js", "/_vercel/insights"]) {
      expect(doc(path)).toEqual({ kind: "page" });
    }
  });

  it("leaves files alone", () => {
    for (const path of ["/favicon.ico", "/img/background.jpg", "/worldmap.jag", "/worlds.json", "/robots.txt"]) {
      expect(doc(path)).toEqual({ kind: "page" });
    }
  });

  it("keeps staff tools, the dev pages, invites and password recovery as their own pages", () => {
    for (const path of ["/staff", "/staff/reports/12", "/dev/sign-in", "/join/abc123", "/account/recover"]) {
      expect(doc(path)).toEqual({ kind: "page" });
    }
  });

  it("does not mistake a page whose name starts like a kept one", () => {
    expect(doc("/staffing")).toEqual({ kind: "app", at: "/staffing" });
    expect(doc("/players")).toEqual({ kind: "app", at: "/players" });
    expect(doc("/join")).toEqual({ kind: "app", at: "/join" });
    expect(doc("/account/recovery")).toEqual({ kind: "app", at: "/account/recovery" });
    expect(doc("/account/forgot")).toEqual({ kind: "app", at: "/account/forgot" });
  });
});
