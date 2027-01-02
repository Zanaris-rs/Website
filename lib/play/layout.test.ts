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
  closeOthers,
  closeTab,
  closingTabStopsGame,
  duplicateTab,
  evenAll,
  describeLayout,
  fitGameExactly,
  gameIsFitted,
  dropOn,
  fillPane,
  gameLeaf,
  gameTab,
  initialState,
  keptOfKind,
  moveGameHere,
  newTab,
  openAddress,
  openOverStandIn,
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
import { COLUMN_KEEP, GAME_FIT, GAME_MIN, PANE_HEADER, leafHolding, leaves, rectsOf, zoneAt } from "./tree";
import { toolForAddress } from "./views";

const SIZE = { width: 1440, height: 820 };
const layout = (id: string) => LAYOUTS.find((l) => l.id === id)!;
const leafOf = (state: State, content: string) => leafHolding(activeTab(state).root, content as ToolId)!;

describe("opening a tool", () => {
  it("goes under the last pane of the right-hand column", () => {
    const state = initialState();
    const you = leafOf(state, "community");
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
    expect(BAR_TOOLS).toEqual(["community", "hiscores", "records", "logs", "clans", "chat", "news", "worlds", "timers", "map", "grounditems", "shops", "market", "drops", "quests", "items", "clues", "xpcalc", "combatcalc"]);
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

describe("the layouts", () => {
  it("never puts beside the Square a place it already shows a box of", () => {
    // The Square's boxes: Top of the hiscores, Records, Recent activity, Clans.
    const boxed = new Set(["hiscores", "records", "logs", "clans"]);
    for (const l of LAYOUTS) {
      const t = newTab(initialState(), l);
      const contents = leaves(activeTab(t).root).map((leaf) => leaf.content);
      if (!contents.includes("community")) continue;
      expect(contents.filter((c) => boxed.has(c)), l.id).toEqual([]);
    }
  });
});

describe("dragging", () => {
  it("drops a pane on an edge, keeping its id", () => {
    const state = initialState();
    const you = leafOf(state, "community");
    const chat = leafOf(state, "chat");
    const { state: after } = dropOn(state, { leafId: you.id }, chat.id, "right");
    expect(leafOf(after, "community").id).toBe(you.id);
    expect(leaves(activeTab(after).root)).toHaveLength(3);
  });

  it("swaps two panes on a drop in the middle", () => {
    const state = initialState();
    const you = leafOf(state, "community");
    const chat = leafOf(state, "chat");
    const after = dropOn(state, { leafId: you.id }, chat.id, "centre").state;
    const order = leaves(activeTab(after).root).map((l) => l.content);
    expect(order).toEqual(["game", "community", "chat"]);
  });

  it("swaps two panes from the menu too", () => {
    const state = initialState();
    const after = swapLeaves(state, leafOf(state, "community").id, leafOf(state, "game").id);
    expect(leaves(activeTab(after).root).map((l) => l.content)).toEqual(["community", "chat", "game"]);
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
    expect(column.kind === "split" ? column.fractions[1] : 0).toBeCloseTo(0.28, 5);
  });

  it("gives a fresh layout's game the client's height in a small window", () => {
    const small = { width: 1280, height: 678 }; // a 1280x720 window, less the bar
    const state = fitGame(initialState(), small);
    const root = activeTab(state).root;
    const r = rectsOf(root, { x: 0, y: 0, ...small }).get(leafOf(state, "game").id)!;
    expect(r.height).toBeGreaterThanOrEqual(GAME_FIT.y + PANE_HEADER - 0.5);
  });

  it("gives a fresh layout's game the client's width inside its pane's borders", () => {
    const beside = { width: 1232, height: 810 }; // a 1440 window, less the sidebar
    const state = fitGame(initialState(), beside);
    const r = rectsOf(activeTab(state).root, { x: 0, y: 0, ...beside }).get(leafOf(state, "game").id)!;
    expect(r.width).toBeGreaterThanOrEqual(GAME_FIT.x - 0.5);
  });

  it("fits the game's pane to its client exactly, shrinking it in a big window", () => {
    const big = { width: 2200, height: 1300 };
    const loose = fitGame(evenAll(initialState()), big);
    expect(gameIsFitted(loose, big)).toBe(false);
    const state = fitGameExactly(loose, big);
    const r = rectsOf(activeTab(state).root, { x: 0, y: 0, ...big }).get(leafOf(state, "game").id)!;
    expect(r.width).toBeCloseTo(GAME_FIT.x, 5);
    expect(r.height).toBeCloseTo(GAME_FIT.y + PANE_HEADER, 5);
    expect(gameIsFitted(state, big)).toBe(true);
  });

  it("fits the game's pane as far as the panes beside it allow in a small window", () => {
    const small = { width: 1000, height: 560 };
    const state = fitGameExactly(initialState(), small);
    expect(gameIsFitted(state, small)).toBe(false);
    const r = rectsOf(activeTab(state).root, { x: 0, y: 0, ...small }).get(leafOf(state, "game").id)!;
    expect(r.width).toBeLessThanOrEqual(GAME_FIT.x);
  });

  it("refuses a drop that leaves the game too small", () => {
    const state = initialState();
    const game = leafOf(state, "game").id;
    const you = leafOf(state, "community").id;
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
    const you = leafOf(state, "community").id;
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
          state = openAddress(state, ADDRESSES[rand(ADDRESSES.length)], SIZE, { side: rand(3) === 0 ? "right" : undefined, into: rand(2) === 0 ? pick.id : undefined }).state;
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
    expect(describeLayout(saved)).toBe("game, chat, the Square");
    const after = newTab(state, saved);
    expect(leafHolding(activeTab(after).root, "game")).toBeNull();
    expect(leafHolding(activeTab(after).root, "empty")).not.toBeNull();
  });

  it("splits a pane, leaving an empty one beside it", () => {
    const state = initialState();
    const { state: after, leafId } = splitPane(state, leafOf(state, "community").id, "bottom");
    expect(leafHolding(activeTab(after).root, "empty")?.id).toBe(leafId);
    expect(toolInNewTab(after, "map").tabs).toHaveLength(2);
  });

  it("moves a pane to a new tab of its own", () => {
    const state = initialState();
    const after = paneToNewTab(state, leafOf(state, "community").id);
    expect(after.tabs).toHaveLength(2);
    expect(activeTab(after).root).toMatchObject({ kind: "leaf", content: "community" });
  });
});

describe("tabs, for power users", () => {
  it("duplicates a tab beside the others, without a second game", () => {
    const state = initialState();
    const after = duplicateTab(state, "t1");
    expect(after.tabs).toHaveLength(2);
    expect(after.active).toBe(after.tabs[1].id);
    expect(leaves(activeTab(after).root).map((l) => l.content)).toEqual(["empty", "chat", "community"]);
    expect(gameLeaf(after)?.id).toBe(gameLeaf(state)?.id);
  });

  it("closes the other tabs, but keeps the game's", () => {
    let state = initialState();
    state = toolInNewTab(state, "news");
    state = toolInNewTab(state, "map");
    const map = activeTab(state).id;
    const r = closeOthers(state, map);
    expect(r.state.tabs.map((t) => t.id)).toEqual(["t1", map]);
    expect(r.keptGame).toBe(true);
    const right = closeOthers(state, "t1", true);
    expect(right.state.tabs.map((t) => t.id)).toEqual(["t1"]);
    expect(right.keptGame).toBe(false);
  });

  it("evens out every split of the tab", () => {
    const after = evenAll(initialState());
    const root = activeTab(after).root;
    if (root.kind !== "split") throw new Error("expected a row");
    expect(root.fractions).toEqual([0.5, 0.5]);
    const column = root.children[0];
    expect(column.kind === "split" && column.fractions).toEqual([0.5, 0.5]);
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

  it("opens a second log in a new pane, splitting the biggest place pane", () => {
    const first = openAddress(initialState(), "/adventurer/a", WIDE);
    const square = leafOf(initialState(), "community");
    expect(first.placement).toEqual({ kind: "split", leafId: square.id, side: "bottom" });
    const second = openAddress(first.state, "/adventurer/b", WIDE);
    expect(holding(second.state, "page:/adventurer/").map((l) => l.content).sort()).toEqual(["page:/adventurer/a", "page:/adventurer/b"]);
    expect(gameLeaf(second.state)?.id).toBe(gameLeaf(initialState())?.id);
  });

  it("never splits the game or the chat for a place", () => {
    let state = initialState();
    for (const a of ["/adventurer/a", "/adventurer/b", "/adventurer/c"]) state = openAddress(state, a, WIDE).state;
    const root = activeTab(state).root;
    const left = root.kind === "split" ? root.children[0] : root;
    expect(leaves(left).map((l) => l.content)).toEqual(["game", "chat"]);
  });

  it("opens beside the pane asked for, on the side asked for", () => {
    const state = initialState();
    const square = leafOf(state, "community");
    const r = openAddress(state, "/clans", { width: 2000, height: 820 }, { near: square.id, side: "right" });
    expect(r.placement).toEqual({ kind: "split", leafId: square.id, side: "right" });
    const contents = leaves(activeTab(r.state).root).map((l) => l.content);
    expect(contents.indexOf("clans")).toBe(contents.indexOf("community") + 1);
  });

  it("says full when the place pane is too small to halve, so the caller opens a tab", () => {
    const small = { width: 1100, height: 380 };
    const r = openAddress(initialState(), "/adventurer/a", small);
    expect(r.placement.kind).toBe("full");
    expect(leaves(activeTab(r.state).root)).toHaveLength(3);
  });

  it("moves on the pane a link was clicked in, whatever it showed", () => {
    const state = initialState();
    const square = leafOf(state, "community");
    const r = openAddress(state, "/adventurer/zezima", WIDE, { into: square.id });
    expect(r.placement).toEqual({ kind: "fill", leafId: square.id });
    expect(leafOf(r.state, "page:/adventurer/zezima").id).toBe(square.id);
    expect(leaves(activeTab(r.state).root)).toHaveLength(3);
  });

  describe("a kept pane of a link's kind (the Look's way round)", () => {
    it("is found when the tab keeps one, never the pane clicked in", () => {
      let state = openAddress(initialState(), "/adventurer/a", WIDE).state;
      state = openAddress(state, "/clan/rangers", WIDE).state;
      const log = leafOf(state, "page:/adventurer/a");
      const clan = leafOf(state, "page:/clan/rangers");
      const root = activeTab(state).root;
      expect(keptOfKind(root, "/clan/archers", { from: log.id })?.id).toBe(clan.id);
      expect(keptOfKind(root, "/clan/archers", { from: clan.id })).toBeNull();
    });

    it("picks the one used last when two keep that kind", () => {
      const BIGGER = { width: 2400, height: 1400 };
      let state = openAddress(initialState(), "/adventurer/a", BIGGER).state;
      state = openAddress(state, "/adventurer/b", BIGGER).state;
      const root = activeTab(state).root;
      const a = leafOf(state, "page:/adventurer/a");
      const b = leafOf(state, "page:/adventurer/b");
      const square = leafOf(state, "community");
      expect(keptOfKind(root, "/adventurer/c", { from: square.id, used: { [a.id]: 2, [b.id]: 1 } })?.id).toBe(a.id);
      expect(keptOfKind(root, "/adventurer/c", { from: square.id, used: { [a.id]: 1, [b.id]: 2 } })?.id).toBe(b.id);
    });

    it("is null when none is kept, so the link looks instead", () => {
      const state = initialState();
      const square = leafOf(state, "community");
      expect(keptOfKind(activeTab(state).root, "/adventurer/zezima", { from: square.id })).toBeNull();
    });

    it("keeps your own log apart from everyone else's", () => {
      const state = openAddress(initialState(), "/adventurer/zezima", WIDE).state;
      const root = activeTab(state).root;
      const square = leafOf(state, "community");
      expect(keptOfKind(root, "/adventurer/bob", { from: square.id, you: "zezima" })).toBeNull();
      expect(keptOfKind(root, "/adventurer/bob", { from: square.id })).not.toBeNull();
    });
  });

  describe("a link goes to the pane of its kind", () => {
    const BIG = { width: 2400, height: 1400 };
    // The Square, then a log and a clan each in a pane of their own.
    const withLogAndClan = () => {
      const a = openAddress(initialState(), "/adventurer/a", WIDE).state;
      return openAddress(a, "/clan/rangers", WIDE).state;
    };

    it("moves on the pane it was clicked in when no pane shows its kind", () => {
      const state = openAddress(initialState(), "/adventurer/a", WIDE).state;
      const log = leafOf(state, "page:/adventurer/a");
      const r = openAddress(state, "/clan/rangers", WIDE, { match: { from: log.id } });
      expect(r.placement).toEqual({ kind: "fill", leafId: log.id });
      expect(leafOf(r.state, "page:/clan/rangers").id).toBe(log.id);
    });

    it("changes the pane of its kind, and leaves the one it was clicked in", () => {
      const state = withLogAndClan();
      const log = leafOf(state, "page:/adventurer/a");
      const clan = leafOf(state, "page:/clan/rangers");
      const r = openAddress(state, "/clan/archers", WIDE, { match: { from: log.id } });
      expect(r.placement).toEqual({ kind: "fill", leafId: clan.id, matched: true });
      expect(leafOf(r.state, "page:/clan/archers").id).toBe(clan.id);
      expect(leafOf(r.state, "page:/adventurer/a").id).toBe(log.id);
      expect(leaves(activeTab(r.state).root)).toHaveLength(leaves(activeTab(state).root).length);
    });

    it("moves on the pane it was clicked in when that pane already shows its kind", () => {
      const state = openAddress(withLogAndClan(), "/clan/archers", BIG, { side: "bottom" }).state;
      const rangers = leafOf(state, "page:/clan/rangers");
      const archers = leafOf(state, "page:/clan/archers");
      const r = openAddress(state, "/clan/knights", WIDE, { match: { from: archers.id, used: { [rangers.id]: 99 } } });
      expect(r.placement).toEqual({ kind: "fill", leafId: archers.id });
      expect(leafOf(r.state, "page:/clan/rangers").id).toBe(rangers.id);
    });

    it("picks the pane of its kind used last when there are two", () => {
      const state = openAddress(withLogAndClan(), "/clan/archers", BIG, { side: "bottom" }).state;
      const log = leafOf(state, "page:/adventurer/a");
      const rangers = leafOf(state, "page:/clan/rangers");
      const archers = leafOf(state, "page:/clan/archers");
      const toRangers = openAddress(state, "/clan/knights", WIDE, { match: { from: log.id, used: { [rangers.id]: 5, [archers.id]: 2 } } });
      expect(toRangers.placement).toEqual({ kind: "fill", leafId: rangers.id, matched: true });
      const toArchers = openAddress(state, "/clan/knights", WIDE, { match: { from: log.id, used: { [rangers.id]: 5, [archers.id]: 9 } } });
      expect(toArchers.placement).toEqual({ kind: "fill", leafId: archers.id, matched: true });
    });

    it("keeps your own log apart: another log never replaces it", () => {
      const state = openAddress(initialState(), "/adventurer/me", WIDE).state;
      const mine = leafOf(state, "page:/adventurer/me");
      const square = leafOf(state, "community");
      const r = openAddress(state, "/adventurer/zezima", WIDE, { match: { from: square.id, you: "Me" } });
      expect(r.placement).toEqual({ kind: "fill", leafId: square.id });
      expect(leafOf(r.state, "page:/adventurer/me").id).toBe(mine.id);
      // Without knowing who you are, it is any log, and goes there.
      const anon = openAddress(state, "/adventurer/zezima", WIDE, { match: { from: square.id } });
      expect(anon.placement).toEqual({ kind: "fill", leafId: mine.id, matched: true });
    });

    it("goes to your own log's pane for your own log", () => {
      const state = openAddress(openAddress(initialState(), "/adventurer/me?show=all", WIDE).state, "/adventurer/zezima", WIDE).state;
      const mine = leafOf(state, "page:/adventurer/me?show=all");
      const square = leafOf(state, "community");
      const r = openAddress(state, "/adventurer/me", WIDE, { match: { from: square.id, you: "me" } });
      expect(r.placement).toEqual({ kind: "fill", leafId: mine.id, matched: true });
    });

    it("never moves the game on: a link from it opens beside", () => {
      const state = initialState();
      const game = gameLeaf(state)!;
      const r = openAddress(state, "/clan/rangers", WIDE, { match: { from: game.id } });
      expect(r.placement.kind).toBe("split");
      expect(gameLeaf(r.state)?.id).toBe(game.id);
    });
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
    r = openAddress(r.state, "/adventurer/b", WIDE);
    const a = leafOf(r.state, "page:/adventurer/a");
    expect(replaceContent(r.state, a.id, "page:/adventurer/b")).toBe(r.state);
    expect(leafOf(replaceContent(r.state, a.id, "page:/adventurer/c"), "page:/adventurer/c").id).toBe(a.id);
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


describe("a phone: one pane at a time", () => {
  const SIZE_WIDE = { width: 1200, height: 700 };

  it("lists the tab's panes in reading order", () => {
    // Play: game over chat on the left, the Square on the right.
    const state = initialState();
    expect(phonePanes(activeTab(state)).map((l) => l.content)).toEqual(["game", "chat", "community"]);
  });

  it("shows the game first, then the pane last asked for that is still in the tab", () => {
    let state = initialState();
    const tab = () => activeTab(state);
    expect(phoneShown(tab(), [])?.content).toBe("game");
    const chat = leafOf(state, "chat").id;
    expect(phoneShown(tab(), [chat])?.content).toBe("chat");
    // A pane asked for, then closed: the next one asked for before it.
    const you = leafOf(state, "community").id;
    state = closeLeaf(state, chat);
    expect(phoneShown(tab(), [chat, you])?.content).toBe("community");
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
    phoneShown(activeTab(state), [leafOf(state, "community").id]);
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

describe("the signed-out Welcome gives up its room", () => {
  const welcomed = () => replaceContent(initialState(), leafOf(initialState(), "community").id, "you");
  const logs = toolForAddress("/adventurers");

  it("lets the first place you open take the Welcome's pane, at its full size", () => {
    const state = welcomed();
    const was = leafOf(state, "you").id;
    const r = openOverStandIn(state, "you", logs, (s) => openAddress(s, "/adventurers", SIZE));
    expect(r.placement).toEqual({ kind: "fill", leafId: was });
    expect(leafHolding(activeTab(r.state).root, "you")).toBeNull();
    expect(leafOf(r.state, logs).id).toBe(was);
    expect(leaves(activeTab(r.state).root)).toHaveLength(3);
  });

  it("halves it as before when signed in, since then it is your own pane", () => {
    const r = openOverStandIn(welcomed(), null, logs, (s) => openAddress(s, "/adventurers", SIZE));
    expect(r.placement.kind).toBe("split");
    expect(leafHolding(activeTab(r.state).root, "you")).not.toBeNull();
  });

  it("is never taken by the game's helpers, nor by itself", () => {
    const state = welcomed();
    const timers = openOverStandIn(state, "you", "timers", (s) => openTool(s, "timers", SIZE));
    expect(leafHolding(activeTab(timers.state).root, "you")).not.toBeNull();
    const again = openOverStandIn(state, "you", "you", (s) => openTool(s, "you", SIZE));
    expect(again.placement.kind).toBe("already");
  });

  it("stays when the place is already open elsewhere in the tab", () => {
    const state = openAddress(welcomed(), "/adventurers", SIZE).state;
    const r = openOverStandIn(state, "you", logs, (s) => openAddress(s, "/adventurers", SIZE));
    expect(r.placement.kind).toBe("already");
    expect(leafHolding(activeTab(r.state).root, "you")).not.toBeNull();
  });
});
