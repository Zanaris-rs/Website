import { describe, expect, it } from "vitest";

import {
  MOUNTED,
  TAB_MAX,
  type Tabs,
  activeOf,
  closeTab,
  freshTabs,
  keepTabs,
  moveOn,
  openTab,
  placeOf,
  popTo,
  readTabs,
  recentAfter,
  reorderTab,
  replaceStep,
  stepTrail,
  switchTab,
  tabShowing,
} from "./tabs";

const HOME = "/community";
const places = (t: Tabs) => t.tabs.map(placeOf);
const normalise = (a: string) => (a.startsWith("/") && !a.startsWith("//") ? a : null);

describe("tabs", () => {
  it("starts with one tab on the home place", () => {
    const t = freshTabs(HOME);
    expect(places(t)).toEqual([HOME]);
    expect(activeOf(t).id).toBe(t.active);
  });

  it("opens a new tab beside the one named, and makes it active", () => {
    let t = freshTabs(HOME);
    t = openTab(t, "/clans");
    const clans = t.active;
    t = switchTab(t, t.tabs[0].id);
    t = openTab(t, "/adventurer/zezima", t.tabs[0].id);
    expect(places(t)).toEqual([HOME, "/adventurer/zezima", "/clans"]);
    expect(placeOf(activeOf(t))).toBe("/adventurer/zezima");
    expect(t.tabs.map((x) => x.id)).toContain(clans);
  });

  it("refuses a tab past the cap", () => {
    let t = freshTabs(HOME);
    for (let i = 1; i < TAB_MAX; i++) t = openTab(t, `/clan/${i}`);
    expect(t.tabs).toHaveLength(TAB_MAX);
    expect(openTab(t, "/clans")).toBe(t);
  });

  it("moves a tab on, dropping its forward steps, and steps back and forward", () => {
    let t = freshTabs(HOME);
    const id = t.active;
    t = moveOn(t, id, "/adventurer/a");
    t = moveOn(t, id, "/clan/b");
    t = stepTrail(t, id, -1);
    expect(placeOf(activeOf(t))).toBe("/adventurer/a");
    t = stepTrail(t, id, 1);
    expect(placeOf(activeOf(t))).toBe("/clan/b");
    t = stepTrail(t, id, -2);
    t = moveOn(t, id, "/hiscores");
    expect(activeOf(t).trail).toEqual({ stack: [HOME, "/hiscores"], at: 1 });
  });

  it("does nothing for a step past either end, or a move to where it already is", () => {
    const t = freshTabs(HOME);
    expect(stepTrail(t, t.active, -1)).toBe(t);
    expect(stepTrail(t, t.active, 1)).toBe(t);
    expect(moveOn(t, t.active, HOME)).toBe(t);
  });

  it("bumps a tab's frame key when the app moves it, but not on a replace", () => {
    let t = freshTabs(HOME);
    const n = activeOf(t).n;
    t = moveOn(t, t.active, "/economy");
    expect(activeOf(t).n).toBe(n + 1);
    t = replaceStep(t, t.active, "/economy/items");
    expect(activeOf(t).n).toBe(n + 1);
    expect(activeOf(t).trail).toEqual({ stack: [HOME, "/economy/items"], at: 1 });
    expect(activeOf(replaceStep(t, t.active, "/clans", true)).n).toBe(n + 2);
  });

  it("keeps a framed page's frame when the page itself moved on", () => {
    const t = freshTabs(HOME);
    const moved = moveOn(t, t.active, "/economy/items", false);
    expect(activeOf(moved).n).toBe(activeOf(t).n);
    expect(placeOf(activeOf(moved))).toBe("/economy/items");
  });

  it("closes the active tab to its right neighbour, or its left when it was last", () => {
    let t = freshTabs(HOME);
    t = openTab(t, "/a");
    t = openTab(t, "/b");
    const [first, second, third] = t.tabs.map((x) => x.id);
    let closed = closeTab(switchTab(t, second), second, HOME);
    expect(closed.active).toBe(third);
    closed = closeTab(t, third, HOME);
    expect(closed.active).toBe(second);
    closed = closeTab(switchTab(t, second), first, HOME);
    expect(closed.active).toBe(second);
  });

  it("leaves one tab on the home place when the last closes", () => {
    const t = freshTabs(HOME);
    const after = closeTab(moveOn(t, t.active, "/clans"), t.active, HOME);
    expect(places(after)).toEqual([HOME]);
    expect(after.active).not.toBe(t.active);
  });

  it("reorders a tab to an index, clamped", () => {
    let t = freshTabs(HOME);
    t = openTab(t, "/a");
    t = openTab(t, "/b");
    const b = t.active;
    expect(places(reorderTab(t, b, 0))).toEqual(["/b", HOME, "/a"]);
    expect(places(reorderTab(t, t.tabs[0].id, 99))).toEqual(["/a", "/b", HOME]);
    expect(reorderTab(t, "nope", 0)).toBe(t);
  });

  it("finds the tab showing an address, query and all", () => {
    let t = freshTabs(HOME);
    t = openTab(t, "/hiscores?skill=attack");
    expect(tabShowing(t, "/hiscores?skill=attack")).toBe(t.active);
    expect(tabShowing(t, "/hiscores")).toBeNull();
  });

  it("prefers the tab shown when more than one shows the address", () => {
    let t = freshTabs(HOME);
    t = openTab(t, "/clans");
    t = openTab(t, HOME);
    expect(tabShowing(t, HOME)).toBe(t.active);
  });

  describe("the browser's back and forward", () => {
    it("switches to the entry's tab and step", () => {
      let t = freshTabs(HOME);
      const first = t.active;
      t = moveOn(t, first, "/clans");
      t = openTab(t, "/adventurer/a");
      const back = popTo(t, { tab: first, at: 0 }, HOME);
      expect(back.active).toBe(first);
      expect(placeOf(activeOf(back))).toBe(HOME);
    });

    it("opens the address in the active tab when the entry's tab was closed", () => {
      let t = freshTabs(HOME);
      const gone = t.active;
      t = openTab(t, "/clans");
      t = closeTab(t, gone, HOME);
      const back = popTo(t, { tab: gone, at: 3 }, "/adventurer/z");
      expect(placeOf(activeOf(back))).toBe("/adventurer/z");
      expect(back.tabs).toHaveLength(1);
    });

    it("opens the address in its tab when the step is past the trail", () => {
      const t = freshTabs(HOME);
      const back = popTo(t, { tab: t.active, at: 7 }, "/clans");
      expect(placeOf(activeOf(back))).toBe("/clans");
    });

    it("goes by the address when the entry is not ours", () => {
      const t = freshTabs(HOME);
      expect(placeOf(activeOf(popTo(t, {}, "/news")))).toBe("/news");
    });
  });

  it("keeps the tab shown and the five shown before it, most recent first", () => {
    let recent: string[] = [];
    for (const id of ["a", "b", "c", "a", "d", "e", "f", "g"]) recent = recentAfter(recent, id);
    expect(recent).toEqual(["g", "f", "e", "d", "a", "c"]);
    expect(recent).toHaveLength(MOUNTED + 1);
  });

  describe("kept between visits", () => {
    it("comes back as it was kept", () => {
      let t = freshTabs(HOME);
      t = openTab(t, "/clans");
      t = openTab(t, "/adventurer/a");
      t = switchTab(t, t.tabs[1].id);
      const back = readTabs(JSON.parse(JSON.stringify(keepTabs(t))), HOME, normalise);
      expect(places(back)).toEqual([HOME, "/clans", "/adventurer/a"]);
      expect(placeOf(activeOf(back))).toBe("/clans");
    });

    it("drops what doesn't read, caps the list, and never has none", () => {
      const raw = { places: ["//evil", 4, "/clans", ...Array.from({ length: 30 }, (_, i) => `/clan/${i}`)], active: 99 };
      const back = readTabs(raw, HOME, normalise);
      expect(back.tabs).toHaveLength(TAB_MAX);
      expect(placeOf(back.tabs[0])).toBe("/clans");
      expect(back.tabs.some((x) => x.id === back.active)).toBe(true);
      expect(places(readTabs({ places: ["//x"] }, HOME, normalise))).toEqual([HOME]);
      expect(places(readTabs(null, HOME, normalise))).toEqual([HOME]);
    });

    it("keeps the same tab shown when places before it are dropped", () => {
      const back = readTabs({ places: [42, "/hiscores", "/news", "/clans"], active: 2 }, HOME, normalise);
      expect(placeOf(activeOf(back))).toBe("/news");
    });
  });
});
