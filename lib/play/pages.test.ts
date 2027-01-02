import { describe, expect, it } from "vitest";

import { activeTab, closedFrom, closeLeaf, duplicateTab, initialState, openBeside, openTool, reopen, restore, specOf, store, type State } from "./layout";
import { PAGES_MAX, closeOtherPages, closePage, movePage, nudgePage, openPage, pageKey, pageKind, pageToPane, readingPane, showPage } from "./pages";
import type { ToolId } from "./tools";
import { findLeaf, leafHolding, leaves, type Leaf } from "./tree";

const SIZE = { width: 1440, height: 820 };
const page = (address: string) => `page:${address}` as ToolId;
const DRAGON = page("/quests/dragon");
const BOMB = page("/items/wizards-mind-bomb-1907");
const SILK = page("/items/silk-950");

/** The pane showing the Square in a first visit's Play tab. */
const square = (state: State): Leaf => leafHolding(activeTab(state).root, "community")!;
const paneOf = (state: State, tool: ToolId) => leafHolding(activeTab(state).root, tool)!;
const panes = (state: State) => leaves(activeTab(state).root).length;

describe("opening a place as a page", () => {
  it("adds a new kind as a page beside the one shown, in the reading pane, and shows it", () => {
    const start = initialState();
    const r = openPage(start, "quests", SIZE);
    expect(r.how).toBe("added");
    expect(panes(r.state)).toBe(panes(start));
    const l = paneOf(r.state, "quests");
    expect(l.id).toBe(square(start).id);
    expect(l.pages).toEqual(["community", "quests"]);
    expect(l.content).toBe("quests");
  });

  it("moves a page of the same kind on rather than opening a second", () => {
    const a = openPage(initialState(), "quests", SIZE).state;
    const r = openPage(a, DRAGON, SIZE);
    expect(r.how).toBe("moved");
    expect(paneOf(r.state, DRAGON).pages).toEqual(["community", DRAGON]);
  });

  it("shows a page that is already open, wherever it is, without moving anything", () => {
    const a = openPage(openPage(initialState(), "quests", SIZE).state, "community", SIZE);
    expect(a.how).toBe("shown");
    expect(paneOf(a.state, "community").content).toBe("community");
    expect(paneOf(a.state, "community").pages).toEqual(["community", "quests"]);
  });

  it("opens a link's page beside the page it was clicked in", () => {
    const a = openPage(initialState(), DRAGON, SIZE).state;
    const from = paneOf(a, DRAGON).id;
    const b = openPage(a, BOMB, SIZE, { from }).state;
    expect(paneOf(b, BOMB).pages).toEqual(["community", DRAGON, BOMB]);
    // Another item moves the item page on: the quest stays put.
    const c = openPage(b, SILK, SIZE, { from }).state;
    expect(paneOf(c, SILK).pages).toEqual(["community", DRAGON, SILK]);
    expect(paneOf(c, SILK).content).toBe(SILK);
  });

  it("can open a page behind, leaving the page shown in front", () => {
    const a = openPage(initialState(), DRAGON, SIZE).state;
    const b = openPage(a, BOMB, SIZE, { from: paneOf(a, DRAGON).id, behind: true }).state;
    expect(paneOf(b, BOMB).content).toBe(DRAGON);
    expect(paneOf(b, BOMB).pages).toEqual(["community", DRAGON, BOMB]);
  });

  it("never opens a page in the game or chat, and opens a pane beside them when there is no place pane", () => {
    const start = initialState();
    const alone = closePage(start, square(start).id, "community") ?? start;
    expect(alone).toBe(start); // one page: closing it is closing the pane
    const gameAndChat: State = { ...start, tabs: [{ ...activeTab(start), root: (activeTab(start).root as { children: readonly Leaf[] }).children[0] as never }] };
    const r = openPage(gameAndChat, "quests", SIZE);
    expect(r.how).toBe("pane");
    expect(panes(r.state)).toBe(panes(gameAndChat) + 1);
    expect(paneOf(r.state, "quests").pages).toBeUndefined();
  });

  it("reads in the place pane used last", () => {
    const a = openPage(initialState(), "map", SIZE, {}).state;
    const two = pageToPane(a, paneOf(a, "map").id, "map", SIZE)!.state;
    const mapPane = paneOf(two, "map").id;
    const used = { [mapPane]: 9, [square(two).id]: 1 };
    expect(readingPane(activeTab(two).root, used)?.id).toBe(mapPane);
    const r = openPage(two, "drops", SIZE, { used });
    expect(paneOf(r.state, "drops").id).toBe(mapPane);
  });

  it("lets go of the oldest hidden page past the most a pane holds, but never one it must keep", () => {
    let state = initialState();
    const tools = ["quests", "drops", "shops", "market", "map", "grounditems", "hiscores", "news", "records", "logs"] as ToolId[];
    for (const t of tools) state = openPage(state, t, SIZE, { keep: (_, p) => p === "community" }).state;
    const l = paneOf(state, "logs");
    expect(l.pages!.length).toBe(PAGES_MAX);
    expect(l.pages).toContain("community");
    expect(l.pages).not.toContain("quests");
    expect(l.content).toBe("logs");
  });
});

describe("a pane's pages", () => {
  const three = () => {
    const a = openPage(initialState(), DRAGON, SIZE).state;
    return openPage(a, BOMB, SIZE, { from: paneOf(a, DRAGON).id }).state;
  };

  it("shows another page", () => {
    const s = three();
    const l = paneOf(s, BOMB);
    expect(paneOf(showPage(s, l.id, "community"), BOMB).content).toBe("community");
  });

  it("closes a page and shows the one after it, else the one before", () => {
    const s = three();
    const id = paneOf(s, BOMB).id;
    const shown = showPage(s, id, DRAGON);
    expect(findLeaf(activeTab(closePage(shown, id, DRAGON)!).root, id)?.content).toBe(BOMB);
    expect(findLeaf(activeTab(closePage(s, id, BOMB)!).root, id)?.content).toBe(DRAGON);
  });

  it("closing down to one page leaves a plain pane", () => {
    const s = three();
    const id = paneOf(s, BOMB).id;
    const one = closeOtherPages(s, id, BOMB);
    expect(findLeaf(activeTab(one).root, id)).toMatchObject({ content: BOMB });
    expect(findLeaf(activeTab(one).root, id)?.pages).toBeUndefined();
  });

  it("moves a page along its tabs", () => {
    const s = three();
    const id = paneOf(s, BOMB).id;
    expect(findLeaf(activeTab(nudgePage(s, id, BOMB, -1)).root, id)?.pages).toEqual(["community", BOMB, DRAGON]);
    expect(nudgePage(s, id, "community", -1)).toBe(s);
  });

  it("drags a page out onto a pane's edge as a pane of its own, or onto a pane's middle as one of its pages", () => {
    const s = three();
    const id = paneOf(s, BOMB).id;
    const out = movePage(s, id, BOMB, id, "bottom", { leafId: "p90", splitId: "s91" })!;
    expect(findLeaf(activeTab(out.state).root, "p90")?.content).toBe(BOMB);
    expect(findLeaf(activeTab(out.state).root, id)?.pages).toEqual(["community", DRAGON]);
    const chat = leafHolding(activeTab(s).root, "chat")!;
    expect(movePage(s, id, BOMB, chat.id, "centre", { leafId: "p90", splitId: "s91" })).toBeNull();
    expect(movePage(s, id, BOMB, id, "centre", { leafId: "p90", splitId: "s91" })).toBeNull();
  });

  it("takes a page out into a pane beside", () => {
    const s = three();
    const r = pageToPane(s, paneOf(s, BOMB).id, BOMB, SIZE)!;
    expect(paneOf(r.state, BOMB).pages).toBeUndefined();
    expect(paneOf(r.state, DRAGON).pages).toEqual(["community", DRAGON]);
  });
});

describe("keeping pages", () => {
  it("stores a pane's pages and reads them back", () => {
    const a = openPage(initialState(), DRAGON, SIZE).state;
    const back = restore(store({ state: a, saved: [] })).state;
    expect(paneOf(back, DRAGON).pages).toEqual(["community", DRAGON]);
    expect(specOf(activeTab(a).root)).toMatchObject({ axis: "x" });
  });

  it("drops a page open twice in a tab when reading it back", () => {
    const a = openPage(initialState(), DRAGON, SIZE).state;
    const raw = JSON.parse(store({ state: a, saved: [] }));
    // The chat pane claims the quest too: the quest stays where it was first.
    const chatPane = raw.state.tabs[0].root.children[0].children[1];
    chatPane.content = DRAGON;
    const back = restore(JSON.stringify(raw)).state;
    expect(leaves(activeTab(back).root).filter((l) => l.content === DRAGON || l.pages?.includes(DRAGON))).toHaveLength(1);
  });
});

describe("a page's kind and key", () => {
  it("is the view's kind, the path for a framed page, or the tool", () => {
    expect(pageKind(DRAGON)).toBe("quests");
    expect(pageKind("quests")).toBe("quests");
    expect(pageKind(page("/atlas"))).toBe("page:/atlas");
    expect(pageKind("chat")).toBe("chat");
    expect(pageKind(page("/adventurer/zezima"), "zezima")).toBe("your-log");
    expect(pageKey("p3", DRAGON)).toBe(pageKey("p3", "quests"));
  });
});

describe("pages and the rest of the layout", () => {
  const two = () => openPage(initialState(), "quests", SIZE).state;

  it("keeps a pane's pages when its tab is duplicated", () => {
    const a = two();
    const b = duplicateTab(a, activeTab(a).id);
    expect(activeTab(b).id).not.toBe(activeTab(a).id);
    const l = leaves(activeTab(b).root).find((x) => x.pages);
    expect(l?.pages).toEqual(["community", "quests"]);
    expect(l?.content).toBe("quests");
  });

  it("shows a page held behind another when it is opened again any other way", () => {
    const a = two();
    expect(openTool(a, "community", SIZE).placement.kind).toBe("already");
    expect(paneOf(openTool(a, "community", SIZE).state, "community").content).toBe("community");
    expect(paneOf(openBeside(a, "community", SIZE).state, "community").content).toBe("community");
  });

  it("brings every page back when a closed pane is undone", () => {
    const a = two();
    const id = paneOf(a, "quests").id;
    const closed = closedFrom(a, id)!;
    const gone = closeLeaf(a, id);
    expect(leafHolding(activeTab(gone).root, "quests")).toBeNull();
    const back = reopen(gone, closed, SIZE);
    expect(findLeaf(activeTab(back.state).root, back.leafId!)?.pages).toEqual(["community", "quests"]);
  });
});
