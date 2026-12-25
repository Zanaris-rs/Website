import { describe, expect, it } from "vitest";

import {
  DRAWER_W,
  FRAME_H,
  FRAME_W,
  GAME_VIEWS,
  HOME,
  KEPT_DEFAULT,
  RAIL_MAX,
  RAIL_MIN,
  barPlaceOf,
  columnsFor,
  fitScale,
  gameAfter,
  gameAtStart,
  miniSize,
  pageName,
  phoneGameHeight,
  placeFrame,
  readKept,
  shownAs,
} from "./stage";

describe("gameAfter", () => {
  it("Play starts the game, or brings it back big from anywhere", () => {
    for (const view of GAME_VIEWS) expect(gameAfter(view, { kind: "play" })).toBe("playing");
  });

  it("side by side starts the game too, but a phone has no room and plays", () => {
    expect(gameAfter("off", { kind: "side" })).toBe("side");
    expect(gameAfter("mini", { kind: "side" })).toBe("side");
    expect(gameAfter("mini", { kind: "side" }, true)).toBe("playing");
  });

  it("mini shrinks a running game and leaves a stopped one stopped", () => {
    expect(gameAfter("playing", { kind: "mini" })).toBe("mini");
    expect(gameAfter("side", { kind: "mini" })).toBe("mini");
    expect(gameAfter("off", { kind: "mini" })).toBe("off");
  });

  it("asking for a place from the bar moves a playing game to its corner", () => {
    expect(gameAfter("playing", { kind: "browse" })).toBe("mini");
    // Side by side already shows the stage.
    expect(gameAfter("side", { kind: "browse" })).toBe("side");
    // On a phone side by side is playing, so it steps aside too.
    expect(gameAfter("side", { kind: "browse" }, true)).toBe("mini");
    expect(gameAfter("mini", { kind: "browse" })).toBe("mini");
    // Browsing never starts the game.
    expect(gameAfter("off", { kind: "browse" })).toBe("off");
  });

  it("closing is off from anywhere", () => {
    for (const view of GAME_VIEWS) expect(gameAfter(view, { kind: "close" })).toBe("off");
  });

  it("no event takes a running game to off except close", () => {
    const events = [{ kind: "play" }, { kind: "side" }, { kind: "mini" }, { kind: "browse" }] as const;
    for (const view of ["playing", "side", "mini"] as const) {
      for (const event of events) {
        expect(gameAfter(view, event)).not.toBe("off");
        expect(gameAfter(view, event, true)).not.toBe("off");
      }
    }
  });
});

describe("shownAs", () => {
  it("draws side by side as playing on a phone only", () => {
    expect(shownAs("side", true)).toBe("playing");
    expect(shownAs("side", false)).toBe("side");
    expect(shownAs("mini", true)).toBe("mini");
  });
});

describe("columnsFor", () => {
  it("gives the stage the whole width when the game is off or mini", () => {
    expect(columnsFor("off", 1400, false)).toEqual({ game: 0, stage: 1400, drawer: 0, view: "off", rail: false });
    expect(columnsFor("mini", 1400, true)).toEqual({ game: 0, stage: 1400 - DRAWER_W, drawer: DRAWER_W, view: "mini", rail: false });
  });

  it("playing: the game at full size and the stage a rail", () => {
    const c = columnsFor("playing", 1200, false);
    expect(c.game).toBeGreaterThanOrEqual(FRAME_W);
    expect(c.rail).toBe(true);
    expect(c.stage).toBeGreaterThanOrEqual(RAIL_MIN);
    expect(c.stage).toBeLessThanOrEqual(RAIL_MAX);
    expect(c.game + c.stage).toBe(1200);
  });

  it("playing on a wide window: the rail stops growing and the game's column takes the rest", () => {
    const c = columnsFor("playing", 2000, false);
    expect(c.stage).toBe(RAIL_MAX);
    expect(c.game).toBe(2000 - RAIL_MAX);
  });

  it("playing with no room for a rail: the game alone", () => {
    const c = columnsFor("playing", FRAME_W + RAIL_MIN - 1, false);
    expect(c).toMatchObject({ stage: 0, rail: false, game: FRAME_W + RAIL_MIN - 1 });
  });

  it("the drawer takes its room from the stage first", () => {
    const c = columnsFor("playing", 1500, true);
    expect(c.drawer).toBe(DRAWER_W);
    expect(c.game + c.stage + c.drawer).toBe(1500);
    expect(c.game).toBeGreaterThanOrEqual(FRAME_W);
  });

  it("side by side shares the window, the stage never under its minimum", () => {
    const c = columnsFor("side", 1400, false);
    expect(c.view).toBe("side");
    expect(c.game + c.stage).toBe(1400);
    expect(c.stage).toBe(700);
  });

  it("side by side without room for both is playing", () => {
    expect(columnsFor("side", 600, false).view).toBe("playing");
  });

  it("never draws negative widths", () => {
    for (const view of GAME_VIEWS) {
      for (const width of [0, 100, 720, 1000, 3000]) {
        for (const drawer of [false, true]) {
          const c = columnsFor(view, width, drawer);
          expect(c.game).toBeGreaterThanOrEqual(0);
          expect(c.stage).toBeGreaterThanOrEqual(0);
          expect(c.drawer).toBeGreaterThanOrEqual(0);
          expect(c.game + c.stage + c.drawer).toBe(width);
        }
      }
    }
  });
});

describe("phoneGameHeight", () => {
  it("puts the game on top at the screen's width when playing", () => {
    const h = phoneGameHeight("playing", 390, 800);
    expect(h).toBeGreaterThan(Math.floor((390 * FRAME_H) / FRAME_W));
    expect(h).toBeLessThanOrEqual(800 * 0.7);
  });

  it("is nothing when the game is mini or off", () => {
    expect(phoneGameHeight("mini", 390, 800)).toBe(0);
    expect(phoneGameHeight("off", 390, 800)).toBe(0);
  });

  it("treats side by side as playing", () => {
    expect(phoneGameHeight("side", 390, 800)).toBe(phoneGameHeight("playing", 390, 800));
  });
});

describe("fitScale and placeFrame", () => {
  it("is 1 where the frame fits, never larger", () => {
    expect(fitScale({ width: 2000, height: 1200 })).toBe(1);
  });

  it("shrinks to the tighter side", () => {
    expect(fitScale({ width: FRAME_W / 2, height: 2000 })).toBeCloseTo(0.5);
    expect(fitScale({ width: 2000, height: FRAME_H / 4 })).toBeCloseTo(0.25);
  });

  it("is 0 for an empty box", () => {
    expect(fitScale({ width: 0, height: 500 })).toBe(0);
  });

  it("centres the frame", () => {
    const p = placeFrame({ width: FRAME_W + 100, height: FRAME_H + 40 });
    expect(p).toEqual({ scale: 1, x: 50, y: 20 });
  });

  it("fills the mini window exactly", () => {
    const box = miniSize(false);
    const p = placeFrame(box);
    expect(Math.abs(FRAME_W * p.scale - box.width)).toBeLessThan(1);
    expect(Math.abs(FRAME_H * p.scale - box.height)).toBeLessThan(1.5);
  });
});

describe("readKept", () => {
  it("is the default for nothing, or for anything unreadable", () => {
    expect(readKept(null)).toEqual(KEPT_DEFAULT);
    expect(readKept("{")).toEqual(KEPT_DEFAULT);
    expect(readKept("7")).toEqual(KEPT_DEFAULT);
  });

  it("keeps what is sound and drops what is not", () => {
    expect(readKept(JSON.stringify({ place: "/adventurer/zezima", playing: false, drawer: "chat", corner: "left" }))).toEqual({
      place: "/adventurer/zezima",
      playing: false,
      drawer: "chat",
      corner: "left",
    });
    expect(readKept(JSON.stringify({ place: "//evil.example", playing: "yes", drawer: "nope", corner: 3 }))).toEqual({
      ...KEPT_DEFAULT,
      place: HOME,
    });
  });
});

describe("gameAtStart", () => {
  it("starts the game big at the front door", () => {
    expect(gameAtStart(null, KEPT_DEFAULT)).toBe("playing");
    expect(gameAtStart("/", KEPT_DEFAULT)).toBe("playing");
  });

  it("waits at the front door when the game was closed last time", () => {
    expect(gameAtStart("/", { ...KEPT_DEFAULT, playing: false })).toBe("off");
  });

  it("waits for Play when a link named a place", () => {
    expect(gameAtStart("/adventurer/zezima", KEPT_DEFAULT)).toBe("off");
  });
});

describe("barPlaceOf", () => {
  it("files a place under the bar's place it belongs to", () => {
    expect(barPlaceOf("/community")).toBe("community");
    expect(barPlaceOf("/adventurer/zezima")).toBe("logs");
    expect(barPlaceOf("/adventurers?name=z")).toBe("logs");
    expect(barPlaceOf("/clan/the-moon")).toBe("clans");
    expect(barPlaceOf("/hiscores/records?duration=day")).toBe("records");
    expect(barPlaceOf("/hiscores?category=1")).toBe("hiscores");
    expect(barPlaceOf("/news/some-post")).toBe("news");
    expect(barPlaceOf("/account")).toBeNull();
  });
});

describe("pageName", () => {
  it("names a framed page by its first path part when the registry can't", () => {
    expect(pageName("/economy/items?x=1", "Page")).toBe("Economy");
    expect(pageName("/world-list", "Page")).toBe("World list");
  });

  it("keeps a name the registry knows", () => {
    expect(pageName("/news/a-post", "News")).toBe("News");
  });

  it("keeps Page for anything odd", () => {
    expect(pageName("/", "Page")).toBe("Page");
    expect(pageName("/%41bc", "Page")).toBe("Page");
  });
});
