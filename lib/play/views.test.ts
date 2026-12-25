import { describe, expect, it } from "vitest";

import { slugFrom } from "@/lib/clans/names";

import { addressOfTool, historyUrl, isDetailKind, linkTarget, normaliseAddress, pushTrail, scopedCss, toolForAddress, trailAt, viewOf } from "./views";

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
    expect(viewOf("/messages")).toBeNull();
    expect(viewOf("/adventurer/")).toBeNull();
    expect(viewOf("https://evil.example/x")).toBeNull();
  });

  it("drops a trailing slash", () => {
    expect(viewOf("/clans/")?.address).toBe("/clans");
  });
});

describe("normaliseAddress", () => {
  it("refuses what pageTool refuses", () => {
    expect(normaliseAddress("//evil.example/x")).toBeNull();
    expect(normaliseAddress("/a/../b")).toBeNull();
  });

  it("leaves a page without a view as it is, less its hash", () => {
    expect(normaliseAddress("/messages?to=bob#x")).toBe("/messages?to=bob");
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
    expect(normaliseAddress("/messages?to=a+b")).toBe("/messages?to=a%20b");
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
    expect(linkTarget("/messages", "/community", o)).toEqual({ kind: "page", address: "/messages" });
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
