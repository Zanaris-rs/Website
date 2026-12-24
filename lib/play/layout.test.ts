import { describe, expect, it } from "vitest";

import {
  BAR_TOOLS,
  LAYOUTS,
  SIDE_MAX,
  type State,
  activeTab,
  closeGame,
  closeTab,
  closeTool,
  closingTabStopsGame,
  describeLayout,
  initialState,
  layoutById,
  moveGameHere,
  moveTool,
  newTab,
  openTool,
  pageTool,
  renameTab,
  reorderSide,
  restore,
  saveLayout,
  startGame,
  store,
  switchTab,
  toolName,
  whereWouldOpen,
} from "./layout";

const layout = (id: string) => {
  const found = layoutById(id);
  if (!found) throw new Error(id);
  return found;
};

describe("first visit", () => {
  it("is one Play tab with the game in it", () => {
    const state = initialState();
    expect(state.tabs).toHaveLength(1);
    expect(state.gameTab).toBe(state.active);
    expect(activeTab(state).name).toBe("Play");
    expect(activeTab(state).wantsGame).toBe(true);
  });
});

describe("opening a tool from the bar", () => {
  it("goes to the bottom of the side column in a game tab", () => {
    const state = initialState();
    const before = activeTab(state).side.length;
    const { state: after, placement } = openTool(state, "hiscores");
    expect(placement).toEqual({ kind: "side", index: before });
    expect(activeTab(after).side.at(-1)).toBe("hiscores");
  });

  it("goes into main in an empty tab without the game", () => {
    const state = newTab(initialState(), layout("empty"));
    const { state: after, placement } = openTool(state, "news");
    expect(placement).toEqual({ kind: "main" });
    expect(activeTab(after).main).toBe("news");
  });

  it("then fills the side column, never replacing main", () => {
    let state = newTab(initialState(), layout("empty"));
    state = openTool(state, "news").state;
    const { state: after, placement } = openTool(state, "clans");
    expect(placement.kind).toBe("side");
    expect(activeTab(after).main).toBe("news");
  });

  it("says where it already is, and changes nothing", () => {
    const state = initialState();
    const { state: after, placement } = openTool(state, "chat");
    expect(placement).toEqual({ kind: "already", region: "below" });
    expect(after).toBe(state);
  });

  it("uses the empty bottom row once the column is full", () => {
    let state = initialState();
    state = closeTool(state, "chat");
    for (const tool of ["hiscores", "worlds", "timers"] as const) state = openTool(state, tool).state;
    expect(activeTab(state).side).toHaveLength(SIDE_MAX);
    const { state: after, placement } = openTool(state, "news");
    expect(placement).toEqual({ kind: "below" });
    expect(activeTab(after).below).toBe("news");
  });

  it("refuses when the column and bottom row are full, dropping nothing", () => {
    let state = initialState();
    for (const tool of BAR_TOOLS) state = openTool(state, tool).state;
    const tab = activeTab(state);
    expect(tab.side.length).toBe(SIDE_MAX);
    const spare = BAR_TOOLS.find((t) => !tab.side.includes(t) && tab.below !== t);
    expect(spare).toBeDefined();
    const { state: after, placement } = openTool(state, spare!);
    expect(placement).toEqual({ kind: "full" });
    expect(after).toBe(state);
  });

  it("whereWouldOpen predicts openTool exactly", () => {
    let state = newTab(initialState(), layout("empty"));
    for (const tool of [...BAR_TOOLS, ...BAR_TOOLS]) {
      const predicted = whereWouldOpen(state, tool);
      const { state: next, placement } = openTool(state, tool);
      expect(placement).toEqual(predicted);
      state = next;
    }
  });
});

describe("the game is never touched by anything but its own controls", () => {
  // Every operation a click on the bar, a tab, a pane or a menu can make,
  // other than the four that exist to change the game.
  const harmless: ((s: State) => State)[] = [
    ...BAR_TOOLS.map((tool) => (s: State) => openTool(s, tool).state),
    ...BAR_TOOLS.map((tool) => (s: State) => closeTool(s, tool)),
    ...BAR_TOOLS.map((tool) => (s: State) => moveTool(s, tool, "below").state),
    ...BAR_TOOLS.map((tool) => (s: State) => moveTool(s, tool, "side").state),
    ...BAR_TOOLS.map((tool) => (s: State) => reorderSide(s, tool, -1)),
    (s) => openTool(s, "you").state,
    (s) => closeTool(s, "you"),
    ...LAYOUTS.map((l) => (s: State) => newTab(s, l)),
    (s) => switchTab(s, s.tabs[0].id),
    (s) => switchTab(s, s.tabs.at(-1)!.id),
    (s) => renameTab(s, s.active, "Renamed"),
    // closeTab only on a tab that does not hold the game; on the game's tab
    // it is a confirmed close of the game (tested below).
    (s) => {
      const other = s.tabs.find((t) => t.id !== s.gameTab);
      return other ? closeTab(s, other.id) : s;
    },
  ];

  it("leaves gameTab alone through a long random walk", () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed;
    };
    let state = initialState();
    const game = state.gameTab;
    for (let i = 0; i < 2000; i++) {
      state = harmless[next() % harmless.length](state);
      expect(state.gameTab).toBe(game);
      expect(state.tabs.some((t) => t.id === game)).toBe(true);
    }
  });

  it("a new tab that wants the game does not take it", () => {
    const state = newTab(initialState(), layout("skilling"));
    expect(state.gameTab).toBe("t1");
    expect(state.active).not.toBe("t1");
  });

  it("a new tab that wants the game starts it when it is not running", () => {
    const stopped = closeGame(initialState());
    const state = newTab(stopped, layout("skilling"));
    expect(state.gameTab).toBe(state.active);
  });

  it("closing the game's tab needs asking first", () => {
    const state = initialState();
    expect(closingTabStopsGame(state, state.gameTab!)).toBe(true);
    const two = newTab(state, layout("community"));
    expect(closingTabStopsGame(two, two.active)).toBe(false);
  });

  it("the last tab cannot be closed", () => {
    const state = initialState();
    expect(closeTab(state, state.active)).toBe(state);
  });
});

describe("moving and starting the game", () => {
  it("moves the running game into the active tab", () => {
    let state = newTab(initialState(), layout("skilling"));
    state = moveGameHere(state);
    expect(state.gameTab).toBe(state.active);
  });

  it("makes room in a tab without it, keeping its main tool", () => {
    let state = newTab(initialState(), layout("community"));
    expect(activeTab(state).main).toBe("news");
    state = moveGameHere(state);
    const tab = activeTab(state);
    expect(state.gameTab).toBe(tab.id);
    expect(tab.wantsGame).toBe(true);
    expect(tab.main).toBeNull();
    expect(tab.side[0]).toBe("news");
  });

  it("never drops a tool to make room, even with a full column", () => {
    let state = newTab(initialState(), layout("empty"));
    for (const tool of BAR_TOOLS) state = openTool(state, tool).state;
    const before = activeTab(state);
    const tools = [before.main, before.below, ...before.side].filter(Boolean).sort();
    state = moveGameHere(state);
    const after = activeTab(state);
    expect([after.main, after.below, ...after.side].filter(Boolean).sort()).toEqual(tools);
  });

  it("starts only when stopped", () => {
    const state = initialState();
    expect(startGame(state)).toBe(state);
    const stopped = closeGame(state);
    expect(stopped.gameTab).toBeNull();
    expect(startGame(stopped).gameTab).toBe(stopped.active);
  });
});

describe("moving tools", () => {
  it("swaps chat out of below into the column", () => {
    const state = initialState();
    const { state: after, moved } = moveTool(state, "chat", "side");
    expect(moved).toBe(true);
    expect(activeTab(after).below).toBeNull();
    expect(activeTab(after).side).toContain("chat");
  });

  it("moving a side tool below pushes the old one into the column", () => {
    const state = openTool(initialState(), "news").state;
    const { state: after } = moveTool(state, "news", "below");
    expect(activeTab(after).below).toBe("news");
    expect(activeTab(after).side).toContain("chat");
  });

  it("reorders within the column", () => {
    const state = openTool(initialState(), "news").state;
    const [a, b] = activeTab(state).side;
    const after = reorderSide(state, b, -1);
    expect(activeTab(after).side.slice(0, 2)).toEqual([b, a]);
  });
});

describe("tabs", () => {
  it("names a second tab of the same layout apart", () => {
    let state = newTab(initialState(), layout("play"));
    state = newTab(state, layout("play"));
    expect(state.tabs.map((t) => t.name)).toEqual(["Play", "Play 2", "Play 3"]);
  });

  it("closing the active tab activates its neighbour", () => {
    let state = newTab(initialState(), layout("community"));
    state = closeTab(state, state.active);
    expect(state.active).toBe("t1");
  });

  it("saves a tab as a layout and describes it", () => {
    const saved = saveLayout(activeTab(initialState()));
    expect(describeLayout(saved)).toBe("game, chat, you");
    const state = newTab(initialState(), saved);
    expect(activeTab(state).name).toBe("Play 2");
  });
});

describe("page tools", () => {
  it("accepts this site's paths only", () => {
    expect(pageTool("/messages")).toBe("page:/messages");
    expect(pageTool("//evil.example")).toBeNull();
    expect(pageTool("https://evil.example")).toBeNull();
    expect(pageTool("/a/../b")).toBeNull();
    expect(pageTool("javascript:alert(1)")).toBeNull();
  });

  it("names them", () => {
    expect(toolName("page:/messages")).toBe("Messages");
    expect(toolName("page:/join/abc")).toBe("Invite");
    expect(toolName("page:/adventurer/zezima")).toBe("Adventurer Log");
    expect(toolName("page:/hiscores?category=3")).toBe("Hiscores");
    expect(toolName("page:/messages/12")).toBe("Messages");
  });
});

describe("reopening", () => {
  it("puts a tool closed from the bottom row back there while the row is empty", () => {
    let state = closeTool(initialState(), "chat");
    expect(whereWouldOpen(state, "chat")).toEqual({ kind: "below" });
    expect(whereWouldOpen(state, "news")).toEqual({ kind: "side", index: 1 });
    state = openTool(state, "chat").state;
    expect(activeTab(state).below).toBe("chat");
  });
});

describe("restore", () => {
  it("round-trips", () => {
    let state = newTab(initialState(), layout("community"));
    state = openTool(state, "worlds").state;
    const raw = store({ state, saved: [saveLayout(activeTab(state))] });
    const back = restore(raw);
    expect(back.state.tabs).toEqual(state.tabs);
    expect(back.state.active).toBe(state.active);
    expect(back.saved).toHaveLength(1);
  });

  it("starts the game in the first tab that wants it when its tab is gone", () => {
    const state = newTab(initialState(), layout("skilling"));
    const back = restore(store({ state: { ...state, gameTab: "t9" }, saved: [] }));
    expect(back.state.gameTab).toBe("t1");
  });

  it("keeps the game in the tab it was moved to", () => {
    let state = newTab(initialState(), layout("skilling"));
    state = moveGameHere(state);
    const back = restore(store({ state, saved: [] }));
    expect(back.state.gameTab).toBe(state.active);
  });

  it("keeps a closed game closed", () => {
    const back = restore(store({ state: closeGame(initialState()), saved: [] }));
    expect(back.state.gameTab).toBeNull();
  });

  it("falls back on anything malformed", () => {
    for (const raw of [null, "", "{", "[]", '{"state":{"tabs":[]}}', '{"state":{"tabs":[{"id":"x"}]}}']) {
      expect(restore(raw).state).toEqual(initialState());
    }
  });

  it("drops tools it does not know, and page ids for other sites", () => {
    const raw = JSON.stringify({
      state: {
        tabs: [{ id: "t1", name: "A", wantsGame: true, main: null, below: "nope", side: ["chat", "page://evil.example"] }],
        active: "t1",
      },
    });
    expect(restore(raw).state).toEqual(initialState());
    const ok = JSON.stringify({
      state: {
        tabs: [{ id: "t1", name: "A", wantsGame: true, main: null, below: null, side: ["chat", "page://evil.example", "bogus"] }],
        active: "t1",
      },
    });
    expect(restore(ok).state.tabs[0].side).toEqual(["chat"]);
  });
});
