import { describe, expect, it } from "vitest";

import {
  BAR_TOOLS,
  LAYOUTS,
  STACK_MAX,
  type State,
  activeTab,
  allIds,
  canDrop,
  closeGame,
  closeLeaf,
  closeTab,
  closingTabStopsGame,
  describeLayout,
  dropOn,
  fillPane,
  gameLeaf,
  gameTab,
  initialState,
  moveGameHere,
  newTab,
  openAddress,
  phonePanes,
  withTitles,
  phoneShown,
  replaceContent,
  openTool,
  paneToNewTab,
  renameTab,
  resize,
  restore,
  saveLayout,
  splitPane,
  startGame,
  store,
  swapLeaves,
  closedFrom,
  reopen,
  fitGame,
  switchTab,
  toolInNewTab,
  whereOpens,
  whereWouldOpen,
} from "./layout";
import { pageTool, toolName, type ToolId } from "./tools";
import { COLUMN_KEEP, GAME_FIT, GAME_MIN, leafHolding, leaves, rectsOf, zoneAt } from "./tree";
import { toolForAddress } from "./views";

const SIZE = { width: 1440, height: 820 };
const layout = (id: string) => LAYOUTS.find((l) => l.id === id)!;
const leafOf = (state: State, content: string) => leafHolding(activeTab(state).root, content as ToolId)!;

describe("opening a tool", () => {
  it("goes under the last pane of the right-hand column", () => {
    const state = initialState();
    const you = leafOf(state, "you");
    expect(whereWouldOpen(state, "hiscores", SIZE)).toEqual({ kind: "below", leafId: you.id });
    const { state: after, leafId } = openTool(state, "hiscores", SIZE);
    expect(leafOf(after, "hiscores").id).toBe(leafId);
    const root = activeTab(after).root;
    expect(root.kind === "split" && root.children[1].kind === "split" && root.children[1].axis).toBe("y");
  });

  it("starts a new column once the right-hand column holds STACK_MAX", () => {
    let state = initialState();
    for (const tool of ["hiscores", "worlds", "timers"] as const) state = openTool(state, tool, SIZE).state;
    expect(whereWouldOpen(state, "map", SIZE)).toEqual({ kind: "column" });
    const root = openTool(state, "map", SIZE).state.tabs[0].root;
    expect(root.kind === "split" && root.children.length).toBe(3);
    expect(STACK_MAX).toBe(4);
  });

  it("keeps a column filled from the bar even, and spares the game what it can", () => {
    let state = initialState();
    const before = activeTab(state).root;
    const gameShare = before.kind === "split" ? before.fractions[0] : 0;
    for (const tool of ["hiscores", "worlds", "timers", "map"] as const) state = openTool(state, tool, SIZE).state;
    const root = activeTab(state).root;
    if (root.kind !== "split") throw new Error("expected a row");
    const column = root.children[1];
    if (column.kind !== "split") throw new Error("expected a column");
    for (const f of column.fractions) expect(f).toBeCloseTo(1 / column.children.length, 5);
    // The columns beside the game stay readable; the game stays big enough to play.
    const rects = rectsOf(root, { x: 0, y: 0, ...SIZE });
    for (const leaf of leaves(root)) {
      const r = rects.get(leaf.id)!;
      expect(r.width).toBeGreaterThanOrEqual(leaf.content === "game" ? GAME_MIN.x : COLUMN_KEEP - 1);
    }
    expect(gameShare).toBeGreaterThan(0);
  });

  it("opens every bar tool somewhere at 1440x820", () => {
    expect(BAR_TOOLS).toEqual(["community", "hiscores", "records", "logs", "clans", "chat", "news", "worlds", "timers", "map"]);
    let state = initialState();
    for (const tool of BAR_TOOLS) state = openTool(state, tool, { width: 1440, height: 820 }).state;
    expect(BAR_TOOLS.every((t) => leafOf(state, t))).toBe(true);
  });

  it("never says no room while a pane can still be halved", () => {
    let state = initialState();
    for (const tool of BAR_TOOLS) state = openTool(state, tool, SIZE).state;
    expect(BAR_TOOLS.every((t) => leafOf(state, t))).toBe(true);
  });

  it("says full only when nothing fits", () => {
    const tiny = { width: 400, height: 150 };
    const state = initialState();
    expect(whereWouldOpen(state, "hiscores", tiny).kind).toBe("full");
    expect(openTool(state, "hiscores", tiny).state).toBe(state);
  });

  it("shows an open tool instead of opening it twice", () => {
    const state = initialState();
    expect(whereWouldOpen(state, "chat", SIZE).kind).toBe("already");
    expect(openTool(state, "chat", SIZE).state).toBe(state);
  });

  it("fills an empty pane first", () => {
    const state = newTab(initialState(), layout("empty"));
    expect(whereWouldOpen(state, "news", SIZE).kind).toBe("fill");
    const after = openTool(state, "news", SIZE).state;
    expect(activeTab(after).root).toMatchObject({ kind: "leaf", content: "news" });
  });

  it("puts a tool in an empty pane, moving it there if it was open elsewhere", () => {
    let state = newTab(initialState(), layout("empty"));
    state = openTool(state, "news", SIZE).state;
    state = openTool(state, "map", SIZE).state;
    const empty = dropOn(state, { tool: "chat" }, leafOf(state, "map").id, "bottom").state;
    const chatId = leafOf(empty, "chat").id;
    const withEmpty = closeLeaf(empty, chatId);
    expect(leafHolding(activeTab(withEmpty).root, "empty")).toBeNull();
    const t = newTab(initialState(), layout("community"));
    const holed = fillPane(t, leafOf(t, "community").id, "map");
    expect(holed).toBe(t);
  });
});

describe("dragging", () => {
  it("drops a pane on an edge, keeping its id", () => {
    const state = initialState();
    const you = leafOf(state, "you");
    const chat = leafOf(state, "chat");
    const { state: after } = dropOn(state, { leafId: you.id }, chat.id, "right");
    expect(leafOf(after, "you").id).toBe(you.id);
    expect(leaves(activeTab(after).root)).toHaveLength(3);
  });

  it("swaps two panes on a drop in the middle", () => {
    const state = initialState();
    const you = leafOf(state, "you");
    const chat = leafOf(state, "chat");
    const after = dropOn(state, { leafId: you.id }, chat.id, "centre").state;
    const order = leaves(activeTab(after).root).map((l) => l.content);
    expect(order).toEqual(["game", "you", "chat"]);
  });

  it("swaps two panes from the menu too", () => {
    const state = initialState();
    const after = swapLeaves(state, leafOf(state, "you").id, leafOf(state, "game").id);
    expect(leaves(activeTab(after).root).map((l) => l.content)).toEqual(["you", "chat", "game"]);
  });

  it("undoes a close beside its old neighbour, keeping later changes", () => {
    let state = initialState();
    const chat = leafOf(state, "chat").id;
    const closed = closedFrom(state, chat)!;
    state = closeLeaf(state, chat);
    state = openTool(state, "map", SIZE).state;
    const back = reopen(state, closed, SIZE);
    expect(leafOf(back.state, "map")).toBeTruthy();
    const contents = leaves(activeTab(back.state).root).map((l) => l.content);
    expect(contents.indexOf("chat")).toBe(contents.indexOf("game") + 1);
    const row = activeTab(back.state).root;
    const column = row.kind === "split" ? row.children[0] : row;
    expect(column.kind === "split" ? column.fractions[1] : 0).toBeCloseTo(0.25, 5);
  });

  it("gives a fresh layout's game the client's height in a small window", () => {
    const small = { width: 1280, height: 678 }; // a 1280x720 window, less the bar
    const state = fitGame(initialState(), small);
    const root = activeTab(state).root;
    const r = rectsOf(root, { x: 0, y: 0, ...small }).get(leafOf(state, "game").id)!;
    expect(r.height).toBeGreaterThanOrEqual(GAME_FIT.y + 34 - 0.5);
  });

  it("refuses a drop that leaves the game too small", () => {
    const state = initialState();
    const game = leafOf(state, "game").id;
    const you = leafOf(state, "you").id;
    expect(canDrop(state, { leafId: game }, you, "bottom", { width: 1000, height: 560 })).toBe(false);
    expect(canDrop(state, { leafId: game }, you, "bottom")).toBe(true);
  });

  it("never puts a new tool over a pane", () => {
    const state = initialState();
    expect(canDrop(state, { tool: "news" }, leafOf(state, "chat").id, "centre")).toBe(false);
    expect(canDrop(state, { tool: "news" }, leafOf(state, "game").id, "left")).toBe(true);
  });

  it("refuses a pane dropped on itself", () => {
    const state = initialState();
    const you = leafOf(state, "you").id;
    expect(canDrop(state, { leafId: you }, you, "left")).toBe(false);
  });

  it("resizes within each pane's minimum", () => {
    const state = initialState();
    const root = activeTab(state).root;
    if (root.kind !== "split") throw new Error("expected a split");
    const after = resize(state, root.id, 0, 0.99, 1400);
    const r = activeTab(after).root;
    expect(r.kind === "split" && r.fractions[1] * 1400).toBeGreaterThanOrEqual(159.9);
  });
});

describe("the game", () => {
  it("only its own actions remove it, and a random walk never makes a second", () => {
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      // The high bits: this generator's low bits repeat in short cycles, so
      // `seed % n` tied one choice to the next and some pairings never came up.
      return Math.floor((seed / 2 ** 31) * n);
    };
    // Places the app draws itself, opened and moved on as links in panes do.
    const ADDRESSES = ["/adventurer/a", "/adventurer/b", "/adventurers?at=2", "/clan/x", "/clans", "/hiscores?category=3", "/hiscores/records", "/community", "/messages"];
    let state: State = initialState();
    const id = gameLeaf(state)!.id;
    for (let i = 0; i < 3000; i++) {
      const tab = activeTab(state);
      const all = leaves(tab.root);
      const pick = all[rand(all.length)];
      const other = all[rand(all.length)];
      const zone = (["left", "right", "top", "bottom", "centre"] as const)[rand(5)];
      switch (rand(12)) {
        case 0:
          state = openTool(state, BAR_TOOLS[rand(BAR_TOOLS.length)], SIZE).state;
          break;
        case 1:
          state = closeLeaf(state, pick.id);
          break;
        case 2:
          state = dropOn(state, { leafId: pick.id }, other.id, zone).state;
          break;
        case 3:
          state = dropOn(state, { tool: BAR_TOOLS[rand(BAR_TOOLS.length)] }, other.id, zone).state;
          break;
        case 4:
          state = newTab(state, LAYOUTS[rand(LAYOUTS.length)]);
          break;
        case 5:
          state = switchTab(state, state.tabs[rand(state.tabs.length)].id);
          break;
        case 6: {
          const t = state.tabs[rand(state.tabs.length)];
          if (!closingTabStopsGame(state, t.id)) state = closeTab(state, t.id);
          break;
        }
        case 7:
          state = moveGameHere(state);
          break;
        case 8:
          state = paneToNewTab(state, pick.id);
          break;
        case 10:
          state = openAddress(state, ADDRESSES[rand(ADDRESSES.length)], SIZE, { another: rand(3) === 0, into: rand(2) === 0 ? pick.id : undefined }).state;
          break;
        case 11:
          state = replaceContent(state, pick.id, toolForAddress(ADDRESSES[rand(ADDRESSES.length)]));
          break;
        default:
          state = renameTab(state, tab.id, "x");
      }
      const games = state.tabs.flatMap((t) => leaves(t.root)).filter((l) => l.content === "game");
      expect(games).toHaveLength(1);
      expect(games[0].id).toBe(id);
      const ids = allIds(state);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("moves between tabs as the same pane", () => {
    let state = newTab(initialState(), layout("skilling"));
    const id = gameLeaf(state)!.id;
    expect(gameTab(state)!.id).toBe("t1");
    state = moveGameHere(state);
    expect(gameTab(state)!.id).toBe(state.active);
    expect(gameLeaf(state)!.id).toBe(id);
  });

  it("starts in a new layout only when it isn't running", () => {
    const state = closeGame(initialState());
    expect(gameLeaf(state)).toBeNull();
    expect(gameLeaf(newTab(state, layout("skilling")))).not.toBeNull();
  });

  it("starts in the active tab, beside what is there", () => {
    const state = startGame(closeGame(initialState()));
    expect(gameTab(state)!.id).toBe(state.active);
    expect(startGame(state)).toBe(state);
  });

  it("moves into the empty pane it is asked into", () => {
    let state = newTab(initialState(), { name: "Two", spec: { axis: "x", children: [["empty", 0.5], ["empty", 0.5]] } });
    const second = leaves(activeTab(state).root)[1].id;
    state = moveGameHere(state, second);
    expect(leaves(activeTab(state).root).map((l) => l.content)).toEqual(["empty", "game"]);
  });

  it("is not closed by closing its pane", () => {
    const state = initialState();
    expect(closeLeaf(state, gameLeaf(state)!.id)).toBe(state);
  });
});

describe("tabs and layouts", () => {
  it("saves a tab as a layout and opens it again", () => {
    const state = initialState();
    const saved = saveLayout(activeTab(state), "Mine");
    expect(saved.name).toBe("Mine");
    expect(describeLayout(saved)).toBe("game, chat, you");
    const after = newTab(state, saved);
    expect(leafHolding(activeTab(after).root, "game")).toBeNull();
    expect(leafHolding(activeTab(after).root, "empty")).not.toBeNull();
  });

  it("splits a pane, leaving an empty one beside it", () => {
    const state = initialState();
    const { state: after, leafId } = splitPane(state, leafOf(state, "you").id, "bottom");
    expect(leafHolding(activeTab(after).root, "empty")?.id).toBe(leafId);
    expect(toolInNewTab(after, "map").tabs).toHaveLength(2);
  });

  it("moves a pane to a new tab of its own", () => {
    const state = initialState();
    const after = paneToNewTab(state, leafOf(state, "you").id);
    expect(after.tabs).toHaveLength(2);
    expect(activeTab(after).root).toMatchObject({ kind: "leaf", content: "you" });
  });
});

describe("restore", () => {
  it("round-trips", () => {
    let state = openTool(initialState(), "hiscores", SIZE).state;
    state = newTab(state, layout("community"));
    const back = restore(store({ state, saved: [saveLayout(activeTab(state))] }));
    expect(back.state).toEqual(state);
    expect(back.saved).toHaveLength(1);
  });

  it("falls back on anything malformed", () => {
    expect(restore("nope").state).toEqual(initialState());
    expect(restore(JSON.stringify({ state: { tabs: [{ id: "t1", name: "x", root: { kind: "leaf", id: "x1", content: "chat" } }] } })).state).toEqual(initialState());
  });

  it("keeps one game and each tool once per tab", () => {
    const state: State = {
      tabs: [
        { id: "t1", name: "A", root: { kind: "split", id: "s2", axis: "x", children: [{ kind: "leaf", id: "p3", content: "game" }, { kind: "leaf", id: "p4", content: "game" }], fractions: [0.5, 0.5] } },
      ],
      active: "t1",
      nextId: 5,
    };
    const back = restore(store({ state, saved: [] }));
    expect(leaves(back.state.tabs[0].root).map((l) => l.content)).toEqual(["game", "empty"]);
  });

  it("restores a v2 layout holding the old ids", () => {
    const old = ["hiscores", "clans", "map", "page:/adventurers", "page:/adventurer/zezima"];
    const raw = JSON.stringify({
      state: {
        tabs: [{ id: "t1", name: "A", root: { kind: "split", id: "s1", axis: "x", children: old.map((content, i) => ({ kind: "leaf", id: `p${i + 2}`, content })), fractions: old.map(() => 1 / old.length) } }],
        active: "t1",
        nextId: 9,
      },
    });
    expect(leaves(restore(raw).state.tabs[0].root).map((l) => l.content)).toEqual(old);
  });

  it("keeps one of each tool when a page id and its bar alias are both stored", () => {
    const raw = JSON.stringify({
      state: {
        tabs: [{ id: "t1", name: "A", root: { kind: "split", id: "s1", axis: "x", children: [{ kind: "leaf", id: "p2", content: "logs" }, { kind: "leaf", id: "p3", content: "page:/adventurers" }], fractions: [0.5, 0.5] } }],
        active: "t1",
        nextId: 4,
      },
    });
    expect(leaves(restore(raw).state.tabs[0].root).map((l) => l.content)).toEqual(["logs", "empty"]);
  });

  it("turns an unknown or unsafe tool into an empty pane", () => {
    const raw = JSON.stringify({ state: { tabs: [{ id: "t1", name: "A", root: { kind: "leaf", id: "p2", content: "page://evil.example" } }], active: "t1", nextId: 3 } });
    expect(restore(raw).state.tabs[0].root).toMatchObject({ content: "empty" });
  });
});

describe("tools and zones", () => {
  it("names pages and refuses other sites", () => {
    expect(toolName("page:/messages")).toBe("Messages");
    expect(toolName("page:/adventurer/zezima")).toBe("Adventurer Log");
    expect(pageTool("//evil.example")).toBeNull();
    expect(pageTool("/rules")).toBe("page:/rules");
  });

  it("finds the edge or the middle of a pane", () => {
    const r = { x: 0, y: 0, width: 400, height: 200 };
    expect(zoneAt(r, 10, 100)).toBe("left");
    expect(zoneAt(r, 390, 100)).toBe("right");
    expect(zoneAt(r, 200, 10)).toBe("top");
    expect(zoneAt(r, 200, 195)).toBe("bottom");
    expect(zoneAt(r, 200, 100)).toBe("centre");
  });
});

describe("opening an address", () => {
  const WIDE = { width: 1440, height: 820 };
  const holding = (state: State, prefix: string) => leaves(activeTab(state).root).filter((l) => typeof l.content === "string" && l.content.startsWith(prefix));

  it("replaces the open log with a second one, in the same pane", () => {
    const first = openAddress(initialState(), "/adventurer/a", WIDE);
    const second = openAddress(first.state, "/adventurer/b", WIDE);
    const logs = holding(second.state, "page:/adventurer/");
    expect(logs.map((l) => l.content)).toEqual(["page:/adventurer/b"]);
    expect(logs[0].id).toBe(first.leafId);
    expect(second.placement).toEqual({ kind: "fill", leafId: first.leafId });
  });

  it("opens a second log beside the first when asked", () => {
    const first = openAddress(initialState(), "/adventurer/a", WIDE);
    const second = openAddress(first.state, "/adventurer/b", WIDE, { another: true });
    expect(holding(second.state, "page:/adventurer/").map((l) => l.content).sort()).toEqual(["page:/adventurer/a", "page:/adventurer/b"]);
  });

  it("says already for an address that is open", () => {
    const first = openAddress(initialState(), "/adventurer/a", WIDE);
    expect(openAddress(first.state, "/adventurer/A", WIDE).placement.kind).toBe("already");
  });

  it("opens a bar tool's own address as that tool", () => {
    const r = openAddress(initialState(), "/hiscores/records", WIDE);
    expect(leafOf(r.state, "records")).toBeTruthy();
  });

  it("will not show in a pane what another pane of the tab shows", () => {
    let r = openAddress(initialState(), "/adventurer/a", WIDE);
    r = openAddress(r.state, "/adventurer/b", WIDE, { another: true });
    const a = leafOf(r.state, "page:/adventurer/a");
    expect(replaceContent(r.state, a.id, "page:/adventurer/b")).toBe(r.state);
    expect(leafOf(replaceContent(r.state, a.id, "page:/adventurer/c"), "page:/adventurer/c").id).toBe(a.id);
  });

  it("moves on the pane a link was clicked in, when it shows the same place", () => {
    let r = openAddress(initialState(), "/adventurer/a", WIDE);
    r = openAddress(r.state, "/adventurer/b", WIDE, { another: true });
    const a = leafOf(r.state, "page:/adventurer/a");
    const b = leafOf(r.state, "page:/adventurer/b");
    const next = openAddress(r.state, "/adventurer/b?show=updates", WIDE, { into: b.id });
    expect(next.leafId).toBe(b.id);
    expect(leafOf(next.state, "page:/adventurer/a").id).toBe(a.id);
    expect(leafOf(next.state, "page:/adventurer/b?show=updates").id).toBe(b.id);
  });

  it("sends a link to another place, clicked in a side-by-side pane, to the reading pane", () => {
    let r = openAddress(initialState(), "/adventurer/a", WIDE);
    r = openAddress(r.state, "/adventurer/b", WIDE, { another: true });
    const a = leafOf(r.state, "page:/adventurer/a");
    const b = leafOf(r.state, "page:/adventurer/b");
    const next = openAddress(r.state, "/adventurer/c", WIDE, { into: b.id });
    expect(next.leafId).toBe(a.id);
    expect(leafOf(next.state, "page:/adventurer/b").id).toBe(b.id);
  });

  it("says where a bar tool opens as clicking it does, when its pane has moved on", () => {
    // The Records pane on another length: clicking Records brings it back there,
    // so the dashed box must say so too, not "below".
    const moved = openAddress(initialState(), "/hiscores/records?duration=300", WIDE);
    const clicked = openAddress(moved.state, "/hiscores/records", WIDE);
    expect(whereOpens(moved.state, "records", WIDE)).toEqual(clicked.placement);
    expect(clicked.placement).toEqual({ kind: "fill", leafId: moved.leafId });
  });

  it("says where a tool with no view opens as before", () => {
    expect(whereOpens(initialState(), "chat", WIDE)).toEqual(whereWouldOpen(initialState(), "chat", WIDE));
  });

  it("names your records page apart from the Records board", () => {
    expect(toolName(pageTool("/account/records")!)).toBe("Your records");
    expect(toolName("records")).toBe("Records");
  });
});


describe("the reading pane", () => {
  const WIDE = { width: 1440, height: 820 };
  const readers = (state: State) => leaves(activeTab(state).root).filter((l) => l.reader);
  const share = (state: State, id: string, axis: "width" | "height") => rectsOf(activeTab(state).root, { x: 0, y: 0, ...WIDE }).get(id)![axis];
  const community = () => newTab(initialState(), layout("community"));
  const empty = () => newTab(initialState(), { name: "Empty", spec: "empty" });

  it("is made by the first place opened, and marked", () => {
    const r = openAddress(initialState(), "/adventurer/a", WIDE);
    expect(readers(r.state).map((l) => l.id)).toEqual([r.leafId]);
  });

  it("takes two thirds of the side column it joins", () => {
    const r = openAddress(initialState(), "/adventurer/a", WIDE);
    const you = leafOf(r.state, "you");
    expect(share(r.state, r.leafId!, "height")).toBeGreaterThan(share(r.state, you.id, "height") * 1.8);
  });

  it("takes half the tab as a new column", () => {
    const start = newTab(initialState(), { name: "Chat", spec: "chat" });
    const r = openAddress(start, "/clan/1", WIDE);
    expect(share(r.state, r.leafId!, "width")).toBeGreaterThan(WIDE.width * 0.45);
  });

  it("moves on to every place after that, whatever its kind", () => {
    let r = openAddress(initialState(), "/adventurer/a", WIDE);
    const reader = r.leafId;
    for (const at of ["/clan/1", "/account/adventurer-log/character", "/account/records", "/hiscores", "/economy"]) {
      r = openAddress(r.state, at, WIDE);
      expect(r.leafId).toBe(reader);
      expect(r.placement).toEqual({ kind: "fill", leafId: reader });
    }
    expect(readers(r.state)).toHaveLength(1);
  });

  it("never takes a tool", () => {
    const r = openAddress(initialState(), "/adventurer/a", WIDE);
    const chat = openTool(r.state, "timers", WIDE);
    expect(chat.leafId).not.toBe(r.leafId);
    expect(leafOf(chat.state, "page:/adventurer/a").id).toBe(r.leafId);
    expect(openAddress(r.state, "/worldmap", WIDE).leafId).not.toBe(r.leafId);
  });

  it("leaves a place open in another pane where it is", () => {
    const state = community();
    const hub = leafOf(state, "community");
    expect(openAddress(state, "/community", WIDE)).toMatchObject({ placement: { kind: "already", leafId: hub.id } });
  });

  it("is not what Open in another pane makes, and keeps its place after one", () => {
    let r = openAddress(initialState(), "/adventurer/a", WIDE);
    const reader = r.leafId;
    r = openAddress(r.state, "/adventurer/b", WIDE, { another: true });
    expect(r.leafId).not.toBe(reader);
    expect(readers(r.state).map((l) => l.id)).toEqual([reader]);
    expect(openAddress(r.state, "/clan/1", WIDE).leafId).toBe(reader);
  });

  it("is made anew after it closes", () => {
    let r = openAddress(initialState(), "/adventurer/a", WIDE);
    const state = closeLeaf(r.state, r.leafId!);
    expect(readers(state)).toHaveLength(0);
    r = openAddress(state, "/clan/1", WIDE);
    expect(readers(r.state).map((l) => l.id)).toEqual([r.leafId]);
  });

  it("is an empty pane, when the tab has one", () => {
    const state = empty();
    const blank = leafOf(state, "empty");
    const r = openAddress(state, "/adventurer/a", WIDE);
    expect(r.leafId).toBe(blank.id);
    expect(readers(r.state).map((l) => l.id)).toEqual([blank.id]);
  });

  it("starts the Community layout on Adventurer Logs beside the hub", () => {
    const state = community();
    expect(leaves(activeTab(state).root).map((l) => l.content).sort()).toEqual(["community", "logs"]);
    expect(readers(state).map((l) => l.content)).toEqual(["logs"]);
    const r = openAddress(state, "/clans", WIDE);
    expect(r.leafId).toBe(leafOf(state, "logs").id);
  });

  it("keeps its mark through a drag and a reload", () => {
    const r = openAddress(initialState(), "/adventurer/a", WIDE);
    const you = leafOf(r.state, "you");
    const swapped = swapLeaves(r.state, r.leafId!, you.id);
    expect(readers(swapped).map((l) => l.id)).toEqual([r.leafId]);
    const back = restore(store({ state: swapped, saved: [] }));
    expect(readers(back.state).map((l) => l.id)).toEqual([r.leafId]);
  });

  it("is one per tab when a saved layout has two", () => {
    const r = openAddress(initialState(), "/adventurer/a", WIDE);
    const raw = JSON.parse(store({ state: r.state, saved: [] }));
    const mark = (n: { kind: string; reader?: boolean; children?: unknown[] }) => {
      if (n.kind === "leaf") n.reader = true;
      else (n.children as (typeof n)[]).forEach(mark);
    };
    mark(raw.state.tabs[0].root);
    expect(readers(restore(JSON.stringify(raw)).state)).toHaveLength(1);
  });

  it("never squeezes the game below its least", () => {
    const narrow = { width: 900, height: 700 };
    const state = newTab(closeGame(initialState()), { name: "Game", spec: "game" });
    const r = openAddress(state, "/adventurer/a", narrow);
    const game = gameLeaf(r.state)!;
    const box = rectsOf(activeTab(r.state).root, { x: 0, y: 0, ...narrow }).get(game.id)!;
    expect(box.width).toBeGreaterThanOrEqual(GAME_MIN.x);
  });

  it("says where a place in the bar opens as clicking it does", () => {
    const r = openAddress(initialState(), "/adventurer/a", WIDE);
    expect(whereOpens(r.state, "clans", WIDE)).toEqual({ kind: "fill", leafId: r.leafId });
    expect(whereOpens(r.state, "page:/economy" as ToolId, WIDE)).toEqual({ kind: "fill", leafId: r.leafId });
  });
});

describe("a phone: one pane at a time", () => {
  const SIZE_WIDE = { width: 1200, height: 700 };

  it("lists the tab's panes in reading order", () => {
    // Play: game over chat on the left, you on the right.
    const state = initialState();
    expect(phonePanes(activeTab(state)).map((l) => l.content)).toEqual(["game", "chat", "you"]);
  });

  it("shows the game first, then the pane last asked for that is still in the tab", () => {
    let state = initialState();
    const tab = () => activeTab(state);
    expect(phoneShown(tab(), [])?.content).toBe("game");
    const chat = leafOf(state, "chat").id;
    expect(phoneShown(tab(), [chat])?.content).toBe("chat");
    // A pane asked for, then closed: the next one asked for before it.
    const you = leafOf(state, "you").id;
    state = closeLeaf(state, chat);
    expect(phoneShown(tab(), [chat, you])?.content).toBe("you");
    // A pane of another tab is passed over.
    expect(phoneShown(tab(), ["nope"])?.content).toBe("game");
  });

  it("shows the first pane of a tab without the game", () => {
    const state = openTool(newTab(initialState(), { name: "Community", spec: LAYOUTS[3].spec }), "news", SIZE_WIDE).state;
    expect(phoneShown(activeTab(state), [])?.content).toBe("community");
  });

  it("never changes the tree", () => {
    const state = initialState();
    const before = JSON.stringify(state);
    phonePanes(activeTab(state));
    phoneShown(activeTab(state), [leafOf(state, "you").id]);
    expect(JSON.stringify(state)).toBe(before);
  });
});

describe("a tab's name", () => {
  const WIDE = { width: 1200, height: 700 };
  const names = (state: State) => withTitles(state).tabs.map((t) => t.name);

  it("is Game wherever the game is", () => {
    expect(names(initialState())).toEqual(["Game"]);
  });

  it("is the first pane's name, and follows what the tab holds", () => {
    let state = newTab(initialState(), { name: "Empty", spec: "empty" });
    expect(names(state)[1]).toBe("Empty");
    state = withTitles(openTool(state, "logs", WIDE).state);
    expect(activeTab(state).name).toBe("Adventurer Logs");
    state = withTitles(openAddress(state, "/adventurer/zezima", WIDE).state);
    expect(activeTab(state).name).toBe("Adventurer Logs");
  });

  it("names a pane of your own by its group", () => {
    const state = openAddress(newTab(initialState(), { name: "Empty", spec: "empty" }), "/account/records", WIDE).state;
    expect(names(state)[1]).toBe("Edit your log");
  });

  it("keeps a name somebody gave it, through a reload", () => {
    let state = renameTab(newTab(initialState(), { name: "Empty", spec: "empty" }), "t" + "x", "nope");
    const id = activeTab(state).id;
    state = renameTab(state, id, "Mine");
    state = withTitles(openTool(state, "logs", WIDE).state);
    expect(activeTab(state).name).toBe("Mine");
    const back = restore(store({ state, saved: [] })).state;
    expect(names(back)[1]).toBe("Mine");
  });
});
