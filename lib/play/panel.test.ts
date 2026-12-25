import { describe, expect, it } from "vitest";

import {
  BOTTOM_TABS,
  GAME_H,
  GAME_W,
  PANEL_MIN,
  TOP_TABS,
  TRAIL_MAX,
  canStep,
  current,
  currentEntry,
  fit,
  initialPanel,
  phoneFit,
  replace,
  restorePanel,
  roomOf,
  seek,
  setWidth,
  step,
  storePanel,
  tabHome,
  tabOf,
  tabTarget,
  visit,
  widthOf,
} from "./panel";
import type { ToolId } from "./tools";

const log = (name: string) => `page:/adventurer/${name}` as ToolId;
const clan = (slug: string) => `page:/clan/${slug}` as ToolId;
const EDIT = "page:/account/adventurer-log/character" as ToolId;

describe("the panel's tabs", () => {
  it("has the client's fourteen: seven over the panel, seven under it", () => {
    expect(TOP_TABS).toHaveLength(7);
    expect(BOTTOM_TABS).toHaveLength(7);
    expect(new Set([...TOP_TABS, ...BOTTOM_TABS]).size).toBe(14);
  });

  it("lights the tab a place belongs to", () => {
    expect(tabOf("community", null)).toBe("community");
    expect(tabOf(log("zezima"), null)).toBe("logs");
    expect(tabOf("page:/adventurers?name=bob" as ToolId, null)).toBe("logs");
    expect(tabOf(clan("the-moon"), null)).toBe("clans");
    expect(tabOf("page:/hiscores?category=3" as ToolId, null)).toBe("hiscores");
    expect(tabOf("page:/messages/12" as ToolId, null)).toBe("messages");
    expect(tabOf("page:/account/email" as ToolId, null)).toBe("you");
    expect(tabOf("page:/news/some-post" as ToolId, null)).toBe("news");
    expect(tabOf("page:/economy" as ToolId, null)).toBeNull();
  });

  it("lights Your log for your own log and Edit your log, Records for your records", () => {
    expect(tabOf(log("zezima"), "zezima")).toBe("mylog");
    expect(tabOf(log("bob"), "zezima")).toBe("logs");
    expect(tabOf(EDIT, "zezima")).toBe("mylog");
    expect(tabOf("page:/account/records" as ToolId, "zezima")).toBe("records");
  });

  it("sends Your log to your log, or to its sign-in when signed out", () => {
    expect(tabHome("mylog", "zezima")).toBe(log("zezima"));
    expect(tabHome("mylog", null)).toBe("page:/account/adventurer-log");
    expect(tabHome("messages", null)).toBe("page:/messages");
    expect(tabHome("clans", null)).toBe("clans");
  });
});

describe("the panel's trail", () => {
  it("starts on Community", () => {
    expect(current(initialPanel())).toBe("community");
  });

  it("moves on, and steps back and forward through everything it showed, of every kind", () => {
    let p = initialPanel();
    p = visit(p, log("zezima"), null);
    p = visit(p, clan("the-moon"), null);
    p = visit(p, EDIT, null);
    expect(current(p)).toBe(EDIT);
    p = step(p, -1, null);
    expect(current(p)).toBe(clan("the-moon"));
    p = step(p, -1, null);
    p = step(p, -1, null);
    expect(current(p)).toBe("community");
    expect(canStep(p, -1)).toBe(false);
    p = step(p, 1, null);
    expect(current(p)).toBe(log("zezima"));
  });

  it("drops what was ahead when it moves on from a step back", () => {
    let p = visit(visit(initialPanel(), log("a"), null), log("b"), null);
    p = step(p, -1, null);
    p = visit(p, clan("c"), null);
    expect(p.stack.map((e) => e.tool)).toEqual(["community", log("a"), clan("c")]);
    expect(canStep(p, 1)).toBe(false);
  });

  it("does not add a step for the place it already shows", () => {
    const p = visit(initialPanel(), log("a"), null);
    expect(visit(p, log("a"), null)).toBe(p);
  });

  it("keeps a visit's id when the step is replaced, so a framed page keeps its frame", () => {
    const p = visit(initialPanel(), "page:/economy" as ToolId, null);
    const id = currentEntry(p).id;
    const q = replace(p, "page:/economy/coins" as ToolId, null);
    expect(currentEntry(q)).toEqual({ tool: "page:/economy/coins", id });
    expect(q.stack).toHaveLength(2);
  });

  it("gives every visit its own id", () => {
    let p = initialPanel();
    p = visit(p, log("a"), null);
    p = visit(p, log("b"), null);
    p = step(p, -1, null);
    p = visit(p, log("b"), null);
    expect(new Set(p.stack.map((e) => e.id)).size).toBe(p.stack.length);
  });

  it("keeps a bounded trail", () => {
    let p = initialPanel();
    for (let i = 0; i < TRAIL_MAX + 20; i++) p = visit(p, log(`p${i}`), null);
    expect(p.stack).toHaveLength(TRAIL_MAX);
    expect(current(p)).toBe(log(`p${TRAIL_MAX + 19}`));
  });

  it("follows the browser's Back to the nearest step showing that place", () => {
    let p = initialPanel();
    p = visit(p, log("a"), null);
    p = visit(p, "chat", null); // no address: the window's history skips it
    p = visit(p, clan("c"), null);
    p = seek(p, log("a"), null);
    expect(current(p)).toBe(log("a"));
    expect(p.stack).toHaveLength(4);
    p = seek(p, clan("c"), null);
    expect(p.at).toBe(3);
  });

  it("adds a step when the browser names a place it never showed", () => {
    const p = seek(initialPanel(), log("z"), null);
    expect(p.stack.map((e) => e.tool)).toEqual(["community", log("z")]);
  });
});

describe("going back to a tab", () => {
  it("finds the tab where it was left", () => {
    let p = initialPanel();
    p = visit(p, "clans", null);
    p = visit(p, clan("the-moon"), null);
    p = visit(p, "community", null);
    expect(tabTarget(p, "clans", null)).toBe(clan("the-moon"));
  });

  it("goes home when the tab is already lit", () => {
    const p = visit(visit(initialPanel(), "clans", null), clan("the-moon"), null);
    expect(tabTarget(p, "clans", null)).toBe("clans");
  });

  it("goes home when where it was left is now another tab's", () => {
    let p = visit(initialPanel(), log("zezima"), "zezima"); // Your log
    p = visit(p, "community", "zezima");
    expect(tabTarget(p, "mylog", "bob")).toBe(log("bob"));
  });
});

describe("the panel's width", () => {
  it("keeps one width for browsing and one for reading", () => {
    expect(roomOf("community")).toBe("browse");
    expect(roomOf("chat")).toBe("browse");
    expect(roomOf("news")).toBe("browse");
    expect(roomOf(log("a"))).toBe("read");
    expect(roomOf(clan("c"))).toBe("read");
    expect(roomOf(EDIT)).toBe("read");
    expect(roomOf("page:/economy" as ToolId)).toBe("read");
    expect(roomOf("map")).toBe("read");

    let p = visit(initialPanel(), log("a"), null);
    p = setWidth(p, "read");
    expect(widthOf(p)).toBe("read");
    p = visit(p, "community", null);
    expect(widthOf(p)).toBe("side");
    p = visit(p, clan("c"), null);
    expect(widthOf(p)).toBe("read");
  });
});

describe("keeping the panel across a reload", () => {
  it("keeps the place, the widths and where each tab was", () => {
    let p = visit(initialPanel(), clan("c"), null);
    p = setWidth(p, "wide");
    const back = restorePanel(storePanel(p));
    expect(current(back)).toBe(clan("c"));
    expect(back.widths.read).toBe("wide");
    expect(back.last.clans).toBe(clan("c"));
    expect(back.stack).toHaveLength(1);
  });

  it("refuses what it can't trust", () => {
    expect(current(restorePanel("nonsense"))).toBe("community");
    expect(current(restorePanel(JSON.stringify({ v: 1, tool: "page://evil.example" })))).toBe("community");
    expect(restorePanel(JSON.stringify({ v: 1, widths: { read: "huge" } })).widths.read).toBe("side");
    expect(restorePanel(null).stack).toHaveLength(1);
  });
});

describe("fitting the game beside the panel", () => {
  it("draws the game at its own size where the window allows, the panel taking the rest", () => {
    const f = fit({ width: 1440, height: 860 }, "side");
    expect(f.scale).toBe(1);
    expect(f.game).toEqual({ width: GAME_W, height: GAME_H });
    expect(f.panel + f.column).toBe(1440);
    expect(f.chat).toBe(true);
  });

  it("gives the panel more room at each width, and never crops the game", () => {
    const area = { width: 1280, height: 700 };
    const side = fit(area, "side");
    const wide = fit(area, "wide");
    const read = fit(area, "read");
    expect(side.panel).toBeLessThan(wide.panel);
    expect(wide.panel).toBeLessThan(read.panel);
    expect(wide.scale).toBe(0.75);
    expect(read.scale).toBe(0.5);
    for (const f of [side, wide, read]) expect(f.game.height).toBeLessThanOrEqual(area.height);
  });

  it("shrinks the game rather than the panel below its narrowest", () => {
    const f = fit({ width: 1000, height: 800 }, "side");
    expect(f.panel).toBeGreaterThanOrEqual(PANEL_MIN);
    expect(f.scale).toBeLessThan(1);
  });

  it("shrinks the game to the window's height, and moves the chat into the panel when there is no room under it", () => {
    const f = fit({ width: 1600, height: 520 }, "side");
    expect(f.game.height).toBeLessThanOrEqual(520);
    expect(f.chat).toBe(false);
  });

  it("fits a phone's width", () => {
    const f = phoneFit({ width: 375, height: 700 });
    expect(f.game.width).toBeLessThanOrEqual(375);
    expect(f.game.height / f.game.width).toBeCloseTo(GAME_H / GAME_W, 1);
    expect(f.chat).toBe(true);
  });
});
