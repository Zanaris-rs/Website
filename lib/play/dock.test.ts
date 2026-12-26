import { describe, expect, it } from "vitest";

import {
  DOCK_MAX,
  DOCK_MIN,
  DRAWER_W,
  FLOAT_MAX,
  FLOAT_MIN,
  GAME_DEFAULT,
  GAME_EDGE,
  PAGE_MIN,
  SIDEBAR_ICONS,
  SIDEBAR_W,
  SNAP,
  type GameState,
  clampBox,
  dropFloat,
  floatHeight,
  floatRect,
  gameOnAtStart,
  nearEdge,
  readGame,
  widthsFor,
} from "./dock";

const docked = (dockWidth = DOCK_MAX): GameState => ({ ...GAME_DEFAULT, on: true, floating: false, dockWidth });
const area = { width: 1200, height: 800 };

describe("the window's widths", () => {
  it("gives a docked game its width and the page the rest", () => {
    const w = widthsFor({ width: 1440, game: docked(), sidebarOpen: true, drawer: false });
    expect(w).toMatchObject({ game: DOCK_MAX, sidebar: SIDEBAR_W, drawer: 0, full: false });
    expect(w.page).toBe(1440 - DOCK_MAX - GAME_EDGE - SIDEBAR_W);
  });

  it("gives the page everything when the game floats or is off", () => {
    expect(widthsFor({ width: 1440, game: { ...docked(), floating: true }, sidebarOpen: true, drawer: false }).page).toBe(1440 - SIDEBAR_W);
    expect(widthsFor({ width: 1440, game: { ...docked(), on: false }, sidebarOpen: false, drawer: false }).page).toBe(1440 - SIDEBAR_ICONS);
  });

  it("keeps the docked width between its least and the game's own size", () => {
    expect(widthsFor({ width: 2000, game: docked(9999), sidebarOpen: true, drawer: false }).game).toBe(DOCK_MAX);
    expect(widthsFor({ width: 2000, game: docked(10), sidebarOpen: true, drawer: false }).game).toBe(DOCK_MIN);
  });

  it("shrinks the game so the page keeps its least beside the collapsed sidebar", () => {
    const w = widthsFor({ width: 1000, game: docked(), sidebarOpen: true, drawer: false });
    expect(w.game).toBe(1000 - SIDEBAR_ICONS - PAGE_MIN - GAME_EDGE);
    expect(w.page).toBe(PAGE_MIN);
    expect(w.sidebarAuto).toBe(true);
  });

  it("goes full width when even its least would starve the page", () => {
    const w = widthsFor({ width: 700, game: docked(), sidebarOpen: true, drawer: true });
    expect(w).toMatchObject({ game: 700, page: 0, sidebar: 0, full: true });
  });

  it("never lets chat move the game: the sidebar folds, then the drawer floats", () => {
    const without = widthsFor({ width: 1600, game: docked(), sidebarOpen: true, drawer: false });
    const withChat = widthsFor({ width: 1600, game: docked(), sidebarOpen: true, drawer: true });
    expect(withChat.game).toBe(without.game);
    expect(withChat.sidebarAuto).toBe(true);
    expect(withChat.drawerFloats).toBe(false);
    expect(withChat.drawer).toBe(DRAWER_W);
    expect(withChat.page).toBeGreaterThanOrEqual(PAGE_MIN);

    const narrow = widthsFor({ width: 1250, game: docked(), sidebarOpen: true, drawer: true });
    expect(narrow.game).toBe(without.game);
    expect(narrow).toMatchObject({ drawer: 0, drawerFloats: true, sidebar: SIDEBAR_ICONS });
    expect(narrow.page).toBeGreaterThanOrEqual(PAGE_MIN);
  });

  it("leaves the sidebar open when there is room for everything", () => {
    const w = widthsFor({ width: 1800, game: docked(), sidebarOpen: true, drawer: true });
    expect(w).toMatchObject({ sidebar: SIDEBAR_W, sidebarAuto: false, drawer: DRAWER_W, drawerFloats: false });
  });
});

describe("the floating game", () => {
  it("is as tall as its picture plus its head", () => {
    expect(floatHeight(765)).toBe(535 + 26);
  });

  it("sits in its corner, a margin in", () => {
    const r = floatRect("br", 300, area);
    expect(r.left).toBe(area.width - 300 - SNAP);
    expect(r.top).toBe(area.height - floatHeight(300) - SNAP);
    expect(floatRect("tl", 300, area)).toMatchObject({ left: SNAP, top: SNAP });
  });

  it("keeps its width between its least and most, and inside a small area", () => {
    expect(floatRect("tl", 10, area).width).toBe(FLOAT_MIN);
    expect(floatRect("tl", 9999, area).width).toBe(FLOAT_MAX);
    const tiny = floatRect("br", 480, { width: 260, height: 200 });
    expect(tiny.left).toBeGreaterThanOrEqual(0);
    expect(tiny.top).toBeGreaterThanOrEqual(0);
  });

  it("stays inside the page while dragged off it", () => {
    const box = { left: -500, top: 5000, width: 300, height: floatHeight(300) };
    const kept = clampBox(box, area);
    expect(kept.left).toBe(0);
    expect(kept.top).toBe(area.height - box.height);
  });

  it("docks when dropped near a side, and snaps to the nearest corner otherwise", () => {
    const h = floatHeight(300);
    expect(nearEdge({ left: 20, top: 300, width: 300, height: h }, area)).toBe("left");
    expect(nearEdge({ left: area.width - 310, top: 300, width: 300, height: h }, area)).toBe("right");
    expect(nearEdge({ left: 400, top: 300, width: 300, height: h }, area)).toBeNull();
    expect(dropFloat({ left: 20, top: 300, width: 300, height: h }, area)).toEqual({ dock: "left" });
    expect(dropFloat({ left: 100, top: 100, width: 300, height: h }, area)).toEqual({ corner: "tl" });
    expect(dropFloat({ left: 700, top: 500, width: 300, height: h }, area)).toEqual({ corner: "br" });
  });

  it("never docks by a drag on a phone", () => {
    expect(dropFloat({ left: 0, top: 0, width: 176, height: 150 }, { width: 375, height: 700 }, true)).toEqual({ corner: "tl" });
  });
});

describe("what is kept of the game", () => {
  it("reads back what it kept", () => {
    const g: GameState = { on: false, floating: true, side: "left", dockWidth: 500, corner: "tl", floatWidth: 360 };
    expect(readGame(JSON.parse(JSON.stringify(g)))).toEqual(g);
  });

  it("is the default for anything odd", () => {
    expect(readGame(null)).toEqual(GAME_DEFAULT);
    expect(readGame({ side: "up", corner: 3, dockWidth: "x", floatWidth: -1 })).toEqual(GAME_DEFAULT);
  });

  it("starts at the front door unless it was closed, and waits for Play on a link", () => {
    expect(gameOnAtStart(null, true)).toBe(true);
    expect(gameOnAtStart("/play", true)).toBe(true);
    expect(gameOnAtStart("/", false)).toBe(false);
    expect(gameOnAtStart("/adventurer/zezima", true)).toBe(false);
  });
});
