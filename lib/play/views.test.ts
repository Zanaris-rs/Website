import { describe, expect, it } from "vitest";

import { slugFrom } from "@/lib/clans/names";

import { addressOfTool, historyUrl, isDetailKind, linkTarget, nameOfView, normaliseAddress, pushTrail, scopedCss, toolForAddress, trailAt, viewOf } from "./views";

describe("viewOf", () => {
  it("knows a log by its stored name, whatever case the link used", () => {
    expect(viewOf("/adventurer/Zezima")).toEqual({ kind: "log", address: "/adventurer/zezima", key: "zezima" });
  });

  it("keeps a log's filter and drops other keys and the hash", () => {
    expect(viewOf("/adventurer/zezima?show=updates&x=1#skills")?.address).toBe("/adventurer/zezima?show=updates");
  });

  it("sends an old hiscores player link to the log", () => {
    expect(viewOf("/hiscores/player/zezima")?.address).toBe("/adventurer/zezima");
  });

  it("knows a clan by its slug", () => {
    expect(viewOf("/clan/Wise-Old-Men")?.key).toBe(slugFrom("Wise-Old-Men"));
  });

  it("sorts the query so equal views compare equal", () => {
    expect(viewOf("/adventurers?name=bob&at=x")?.address).toBe("/adventurers?at=x&name=bob");
  });

  it("has no view for other pages, an empty name, or another site", () => {
    expect(viewOf("/economy")).toBeNull();
    expect(viewOf("/adventurer/")).toBeNull();
    expect(viewOf("https://evil.example/x")).toBeNull();
  });

  it("drops a trailing slash", () => {
    expect(viewOf("/clans/")?.address).toBe("/clans");
  });
});

describe("the reference tools", () => {
  it("has one map, whichever of its addresses a link used", () => {
    expect(viewOf("/worldmap")).toEqual({ kind: "map", address: "/worldmap", key: null });
    expect(viewOf("/worldmap/full")).toEqual({ kind: "map", address: "/worldmap", key: null });
    expect(toolForAddress("/worldmap/full")).toBe("map");
  });

  it("keeps a ground item search and drops anything else", () => {
    expect(viewOf("/grounditems?view=items&q=bones&x=1")).toEqual({ kind: "grounditems", address: "/grounditems?q=bones", key: null });
    expect(toolForAddress("/grounditems")).toBe("grounditems");
  });

  it("reads a search written by the page's own helper", () => {
    // `queryHref` writes with URLSearchParams, a space as "+".
    expect(normaliseAddress("/grounditems?q=raw+chicken")).toBe("/grounditems?q=raw%20chicken");
  });

  it("puts every market place in one market pane, named Market", () => {
    expect(viewOf("/market?side=sell&q=lob&x=1")).toEqual({ kind: "market", address: "/market?q=lob&side=sell", key: null });
    expect(viewOf("/market/mine")).toEqual({ kind: "market", address: "/market/mine", key: "mine" });
    expect(viewOf("/market/about")).toEqual({ kind: "market", address: "/market/about", key: "about" });
    expect(viewOf("/market/post?item=379&side=buy&q=x")).toEqual({ kind: "market", address: "/market/post?item=379&side=buy", key: "post" });
    expect(viewOf("/market/lobster-379?q=x")).toEqual({ kind: "market", address: "/market/lobster-379", key: "lobster-379" });
    expect(viewOf("/market/Lobster")).toBeNull();
    expect(nameOfView("/market/lobster-379")).toBe("Market");
    expect(toolForAddress("/market")).toBe("market");
  });

  it("puts every shop place in one shops pane, named Shops", () => {
    expect(viewOf("/shops?type=general")).toEqual({ kind: "shops", address: "/shops?type=general", key: null });
    expect(viewOf("/shops/items?q=rune")).toEqual({ kind: "shops", address: "/shops/items?q=rune", key: "items" });
    expect(viewOf("/shops/about")).toEqual({ kind: "shops", address: "/shops/about", key: "about" });
    expect(viewOf("/shops/bakery?item=cake&z=2")).toEqual({ kind: "shops", address: "/shops/bakery?item=cake", key: "bakery" });
    expect(nameOfView("/shops/bakery")).toBe("Shops");
    expect(toolForAddress("/shops/items")).toBe("shops");
    expect(viewOf("/shops/items?q=rune&area=Varrock&sort=price&x=1")?.address).toBe("/shops/items?area=Varrock&q=rune&sort=price");
  });

  it("puts every drop table place in one pane, named Drop tables", () => {
    expect(viewOf("/drops?q=goblin&x=1")).toEqual({ kind: "drops", address: "/drops?q=goblin", key: null });
    expect(viewOf("/drops/items?q=rune&sort=monster")).toEqual({ kind: "drops", address: "/drops/items?q=rune&sort=monster", key: "items" });
    expect(viewOf("/drops/goblin-5?q=x")).toEqual({ kind: "drops", address: "/drops/goblin-5", key: "goblin-5" });
    expect(viewOf("/drops/dagannoth-mother-100.2")?.key).toBe("dagannoth-mother-100.2");
    expect(viewOf("/drops/a..b")).toBeNull();
    expect(nameOfView("/drops/goblin-5")).toBe("Drop tables");
    expect(toolForAddress("/drops")).toBe("drops");
  });

  it("puts the quest list and every guide in one pane, named Quests", () => {
    expect(viewOf("/quests?q=troll&show=members&x=1")).toEqual({ kind: "quests", address: "/quests?q=troll&show=members", key: null });
    expect(viewOf("/quests/troll_love?q=x")).toEqual({ kind: "quests", address: "/quests/troll_love", key: "troll_love" });
    expect(viewOf("/quests/troll_love/story")).toEqual({ kind: "quests", address: "/quests/troll_love/story", key: "troll_love/story" });
    expect(viewOf("/quests/cook/story/x")).toBeNull();
    expect(viewOf("/quests/Cook")).toBeNull();
    expect(nameOfView("/quests/cook")).toBe("Quests");
    expect(toolForAddress("/quests")).toBe("quests");
  });

  it("puts the tiers, each tier and every clue in one pane, named Clue scrolls", () => {
    expect(viewOf("/clues?q=fountain&x=1")).toEqual({ kind: "clues", address: "/clues?q=fountain", key: null });
    expect(viewOf("/clues/hard?kind=map&q=x")).toEqual({ kind: "clues", address: "/clues/hard?kind=map", key: "hard" });
    expect(viewOf("/clues/medium/medium-riddle001")).toEqual({ kind: "clues", address: "/clues/medium/medium-riddle001", key: "medium/medium-riddle001" });
    expect(viewOf("/clues/elite")).toBeNull();
    expect(nameOfView("/clues/easy")).toBe("Clue scrolls");
    expect(toolForAddress("/clues")).toBe("clues");
  });

  it("opens their links in a pane, never framed", () => {
    const origin = "https://zanaris.rs";
    expect(linkTarget("/worldmap", "/grounditems", origin)).toEqual({ kind: "pane", address: "/worldmap" });
    expect(linkTarget("bakery?item=cake#curve", "/shops/items", origin)).toEqual({ kind: "pane", address: "/shops/bakery?item=cake" });
  });
});

describe("the news", () => {
  it("is one pane for the list, a category and a post", () => {
    expect(viewOf("/news")).toEqual({ kind: "news", address: "/news", key: null });
    expect(viewOf("/news/page/1")).toEqual({ kind: "news", address: "/news", key: null });
    expect(viewOf("/news/page/2?x=1")).toEqual({ kind: "news", address: "/news/page/2", key: null });
    expect(viewOf("/news/category/website")).toEqual({ kind: "news", address: "/news/category/website", key: null });
    expect(viewOf("/news/category/website/page/3")?.address).toBe("/news/category/website/page/3");
    expect(viewOf("/news/hello-world")).toEqual({ kind: "news", address: "/news/hello-world", key: "hello-world" });
  });

  it("leaves what no post can be called to the website", () => {
    expect(viewOf("/news/page")).toBeNull();
    expect(viewOf("/news/category")).toBeNull();
    expect(viewOf("/news/Hello")).toBeNull();
    expect(viewOf("/news/page/0")).toBeNull();
  });

  it("is the bar's News, and its links stay in panes", () => {
    expect(toolForAddress("/news/page/1")).toBe("news");
    expect(nameOfView("/news/hello-world")).toBe("News");
    expect(linkTarget("/news/hello-world", "/news", "https://zanaris.rs")).toEqual({ kind: "pane", address: "/news/hello-world" });
  });
});

describe("normaliseAddress", () => {
  it("refuses what pageTool refuses", () => {
    expect(normaliseAddress("//evil.example/x")).toBeNull();
    expect(normaliseAddress("/a/../b")).toBeNull();
  });

  it("leaves a page without a view as it is, less its hash", () => {
    expect(normaliseAddress("/economy/items?q=bob#x")).toBe("/economy/items?q=bob");
  });
});

describe("tools and addresses", () => {
  it("gives a bar tool for its own address", () => {
    expect(toolForAddress("/adventurers")).toBe("logs");
    expect(toolForAddress("/hiscores/records")).toBe("records");
  });

  it("gives a page id for any other address", () => {
    expect(toolForAddress("/adventurer/zezima")).toBe("page:/adventurer/zezima");
  });

  it("gives a bar tool's address, and none for a tool without one", () => {
    expect(addressOfTool("records")).toBe("/hiscores/records");
    expect(addressOfTool("chat")).toBeNull();
    expect(addressOfTool("page:/adventurer/zezima")).toBe("/adventurer/zezima");
  });

  it("calls a log and a clan detail kinds", () => {
    expect(isDetailKind("log")).toBe(true);
    expect(isDetailKind("clan")).toBe(true);
    expect(isDetailKind("logs")).toBe(false);
  });
});

describe("a GET form's address", () => {
  // A form writes a space as "+": the name box in the Hiscores pane sent
  // "/adventurers?name=Sparc+Mac", which was refused and opened outside.
  it("reads a space written as + as a space", () => {
    expect(normaliseAddress("/adventurers?name=Sparc+Mac")).toBe("/adventurers?name=Sparc%20Mac");
    expect(normaliseAddress("/economy/items?q=a+b")).toBe("/economy/items?q=a%20b");
    expect(linkTarget("/adventurers?name=Sparc+Mac", "/hiscores?category=3", "https://zanaris.rs")).toEqual({
      kind: "pane",
      address: "/adventurers?name=Sparc%20Mac",
    });
  });
});

describe("linkTarget", () => {
  const o = "https://zanaris.rs";

  it("resolves a relative link against the pane's address, not the window's", () => {
    expect(linkTarget("?show=updates", "/adventurer/zezima", o)).toEqual({ kind: "pane", address: "/adventurer/zezima?show=updates" });
    expect(linkTarget("../clans", "/clan/skill-hall", o)).toEqual({ kind: "pane", address: "/clans" });
  });

  it("keeps a link to a spot on the same page in the pane", () => {
    expect(linkTarget("#skills", "/adventurer/zezima", o)).toEqual({ kind: "here", hash: "skills" });
  });

  it("frames a page on this site with no view of its own", () => {
    expect(linkTarget("/economy", "/community", o)).toEqual({ kind: "page", address: "/economy" });
  });

  it("sends another site, or a protocol-relative link, outside", () => {
    expect(linkTarget("https://discord.gg/x", "/community", o)).toEqual({ kind: "outside", url: "https://discord.gg/x" });
    expect(linkTarget("//evil.example/x", "/community", o)).toEqual({ kind: "outside", url: "https://evil.example/x" });
  });

  it("normalises the address it opens", () => {
    expect(linkTarget("/adventurer/Zezima", "/community", o)).toEqual({ kind: "pane", address: "/adventurer/zezima" });
  });

  it("never sends an address on this site it cannot read to a new tab, which would start a second app", () => {
    expect(linkTarget("/news/hello!", "/community", o)).toEqual({ kind: "bad" });
    expect(linkTarget("/news/(draft)", "/community", o)).toEqual({ kind: "bad" });
  });

  it("opens only web and mail links outside", () => {
    expect(linkTarget("mailto:staff@example.com", "/community", o)).toEqual({ kind: "outside", url: "mailto:staff@example.com" });
    expect(linkTarget("javascript:alert(1)", "/community", o)).toEqual({ kind: "bad" });
    expect(linkTarget("data:text/html,hi", "/community", o)).toEqual({ kind: "bad" });
  });
});

describe("historyUrl", () => {
  it("shows the place's own address", () => {
    expect(historyUrl("/adventurer/zezima?show=posts")).toBe("/adventurer/zezima?show=posts");
    expect(historyUrl("/news/hello-world")).toBe("/news/hello-world");
  });

  it("shows the front door when no place is named", () => {
    expect(historyUrl(null)).toBe("/");
    expect(historyUrl("/")).toBe("/");
  });

  it("never shows something that is not a path on this site", () => {
    expect(historyUrl("//evil.example/x")).toBe("/");
    expect(historyUrl("https://evil.example/")).toBe("/");
  });
});

describe("a pane's trail", () => {
  it("starts from where the pane was and steps to where it went", () => {
    expect(pushTrail(undefined, "/adventurer/a", "/adventurer/b")).toEqual({ stack: ["/adventurer/a", "/adventurer/b"], at: 1 });
  });

  it("drops what was ahead when it goes somewhere new from part way back", () => {
    const back = { stack: ["/a", "/b", "/c"], at: 1 };
    expect(pushTrail(back, "/b", "/d")).toEqual({ stack: ["/a", "/b", "/d"], at: 2 });
  });

  it("starts again when the pane was moved on outside its trail", () => {
    expect(pushTrail({ stack: ["/a", "/b"], at: 1 }, "/x", "/y")).toEqual({ stack: ["/x", "/y"], at: 1 });
  });
});

describe("scopedCss", () => {
  it("keeps a log's stylesheet to its own pane", () => {
    expect(scopedCss(".al-root h1{color:red}", "zezima")).toBe('@scope ([data-log="zezima"]) {\n.al-root h1{color:red}\n}');
  });

  it("leaves no stylesheet as none", () => {
    expect(scopedCss("", "zezima")).toBe("");
  });

  it("refuses a name that is not safe in a selector", () => {
    expect(scopedCss(".al-root{}", 'Bad"] *, [x')).toBe("");
    expect(scopedCss(".al-root{}", "Bad Name")).toBe("");
  });
});

describe("trailAt", () => {
  const trail = { stack: ["/hiscores", "/hiscores?category=3"], at: 1 };

  it("is the pane's trail while the pane shows where it stands", () => {
    expect(trailAt(trail, "/hiscores?category=3")).toBe(trail);
  });

  it("is nothing once the pane shows something else", () => {
    // A closed pane's id lives on in the empty launcher; Chat opened there
    // must not get Hiscores' back arrow.
    expect(trailAt(trail, null)).toBeNull();
    expect(trailAt(trail, "/news")).toBeNull();
  });

  it("is nothing with a single step", () => {
    expect(trailAt({ stack: ["/hiscores"], at: 0 }, "/hiscores")).toBeNull();
    expect(trailAt(undefined, "/hiscores")).toBeNull();
  });
});

describe("your own places", () => {
  it("draws the account pages in one Account pane", () => {
    expect(viewOf("/account")).toEqual({ kind: "account", address: "/account", key: "centre" });
    expect(viewOf("/account/email")).toEqual({ kind: "account", address: "/account/email", key: "email" });
    expect(viewOf("/account/password")).toEqual({ kind: "account", address: "/account/password", key: "password" });
    expect(viewOf("/account/invites")).toEqual({ kind: "account", address: "/account/invites", key: "invites" });
  });

  it("draws your log's settings, clan, character, outfits and records in one pane", () => {
    expect(viewOf("/account/records")).toEqual({ kind: "owner", address: "/account/records", key: "records" });
    expect(viewOf("/account/adventurer-log")).toEqual({ kind: "owner", address: "/account/adventurer-log", key: "settings" });
    expect(viewOf("/account/adventurer-log/clan")).toEqual({ kind: "owner", address: "/account/adventurer-log/clan", key: "clan" });
    expect(viewOf("/account/adventurer-log/character")?.key).toBe("look");
    expect(viewOf("/account/adventurer-log/character/words")?.key).toBe("words");
    expect(viewOf("/account/adventurer-log/character/sheet")?.key).toBe("sheet");
    expect(viewOf("/account/adventurer-log/character/outfit/3?import=1&x=y")).toEqual({
      kind: "owner",
      address: "/account/adventurer-log/character/outfit/3?import=1",
      key: "outfit",
    });
  });

  it("draws Messages, a message, a new ticket and a ticket in one Messages pane", () => {
    expect(viewOf("/messages")).toEqual({ kind: "messages", address: "/messages", key: "centre" });
    expect(viewOf("/messages/42")).toEqual({ kind: "messages", address: "/messages/42", key: "message" });
    expect(viewOf("/messages/new")).toEqual({ kind: "messages", address: "/messages/new", key: "new" });
    expect(viewOf("/messages/tickets/7")).toEqual({ kind: "messages", address: "/messages/tickets/7", key: "ticket" });
  });

  it("frames what it cannot draw: a bad id, the login page, an unknown account page", () => {
    expect(viewOf("/messages/abc")).toBeNull();
    expect(viewOf("/account/adventurer-log/character/outfit/x")).toBeNull();
    expect(viewOf("/account/login")).toBeNull();
    expect(viewOf("/account/elsewhere")).toBeNull();
  });

  it("names each pane for what it is", () => {
    expect(nameOfView("/account")).toBe("Account");
    expect(nameOfView("/account/adventurer-log/clan")).toBe("Edit your log");
    expect(nameOfView("/messages/tickets/7")).toBe("Messages");
  });
});
