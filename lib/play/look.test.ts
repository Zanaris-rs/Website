import { describe, expect, it } from "vitest";

import { LOOK_AUTO_MAX, LOOK_MIN, LOOK_STEPS, linkGoes, lookAt, lookBox, lookOpen, lookReplace, lookStep } from "./look";

describe("the Look's trail", () => {
  it("opens, steps on, and goes back and forward", () => {
    let look = lookOpen(null, "/drops/goblin");
    expect(lookAt(look)).toBe("/drops/goblin");
    look = lookOpen(look, "/worldmap?x=1");
    look = lookOpen(look, "/adventurer/zezima");
    expect(look.stack).toEqual(["/drops/goblin", "/worldmap?x=1", "/adventurer/zezima"]);
    look = lookStep(look, -1);
    expect(lookAt(look)).toBe("/worldmap?x=1");
    look = lookStep(look, 1);
    expect(lookAt(look)).toBe("/adventurer/zezima");
    expect(lookStep(look, 1)).toBe(look);
    expect(lookStep(lookStep(lookStep(look, -1), -1), -1).at).toBe(0);
  });

  it("drops what was ahead when it opens something after stepping back", () => {
    const look = lookStep(lookOpen(lookOpen(null, "/a"), "/b"), -1);
    expect(lookOpen(look, "/c").stack).toEqual(["/a", "/c"]);
  });

  it("opening what it shows changes nothing", () => {
    const look = lookOpen(null, "/a");
    expect(lookOpen(look, "/a")).toBe(look);
  });

  it("keeps only the last LOOK_STEPS steps", () => {
    let look = lookOpen(null, "/0");
    for (let i = 1; i < LOOK_STEPS + 10; i++) look = lookOpen(look, `/${i}`);
    expect(look.stack).toHaveLength(LOOK_STEPS);
    expect(lookAt(look)).toBe(`/${LOOK_STEPS + 9}`);
  });

  it("replaces the step it is on without a new one", () => {
    const look = lookReplace(lookOpen(lookOpen(null, "/a"), "/b"), "/b2");
    expect(look).toEqual({ stack: ["/a", "/b2"], at: 1 });
  });
});

describe("where a link in a kept pane goes", () => {
  it("modifiers win: Ctrl or ⌘ a tab, Shift or middle a pane", () => {
    expect(linkGoes({ fromKind: "log", toKind: "log", keptKind: false, mods: { ctrl: true } })).toBe("tab");
    expect(linkGoes({ fromKind: "log", toKind: "log", keptKind: false, mods: { meta: true } })).toBe("tab");
    expect(linkGoes({ fromKind: "log", toKind: "map", keptKind: true, mods: { shift: true } })).toBe("pane");
    expect(linkGoes({ fromKind: "log", toKind: "map", keptKind: true, mods: { middle: true } })).toBe("pane");
  });

  it("the same kind of place moves the pane on", () => {
    expect(linkGoes({ fromKind: "hiscores", toKind: "hiscores", keptKind: true })).toBe("here");
  });

  it("another kind goes to a pane keeping that kind, else the Look", () => {
    expect(linkGoes({ fromKind: "drops", toKind: "map", keptKind: true })).toBe("kept");
    expect(linkGoes({ fromKind: "drops", toKind: "map", keptKind: false })).toBe("look");
    expect(linkGoes({ fromKind: "community", toKind: "log", keptKind: false })).toBe("look");
  });

  it("a framed page (no kind) never counts as the same kind", () => {
    expect(linkGoes({ fromKind: null, toKind: null, keptKind: false })).toBe("look");
  });
});

describe("where the Look sits", () => {
  const area = { left: 210, top: 40, width: 1230, height: 860 };

  it("takes the room beside the game, so the game stays whole", () => {
    const game = { left: 210, top: 40, width: 766, height: 534 };
    const box = lookBox(area, game, null);
    expect(box.side).toBe("right");
    expect(box.left + box.width).toBe(area.left + area.width);
    expect(box.left).toBeGreaterThanOrEqual(game.left + game.width);
  });

  it("is snug beside the game rather than cover it, down to LOOK_SNUG", () => {
    const game = { left: 210, top: 40, width: 900, height: 534 };
    const box = lookBox(area, game, null);
    expect(box.width).toBe(area.width - 900);
    expect(box.left).toBe(game.left + game.width);
  });

  it("sits under the game when there is no room beside it but room below", () => {
    const game = { left: 210, top: 40, width: 1100, height: 534 };
    const box = lookBox(area, game, null);
    expect(box.side).toBe("below");
    expect(box.top).toBe(game.top + game.height);
    expect(box.top + box.height).toBe(area.top + area.height);
  });

  it("covers part of the game only as a last resort, under the game pane's bar", () => {
    const game = { left: 210, top: 70, width: 1100, height: 700 };
    const box = lookBox(area, game, null);
    expect(box.width).toBe(LOOK_MIN);
    expect(box.top).toBe(game.top);
  });

  it("chooses no wider than LOOK_AUTO_MAX", () => {
    const wide = { left: 0, top: 0, width: 2400, height: 1000 };
    expect(lookBox(wide, { left: 0, top: 0, width: 766, height: 534 }, null).width).toBe(LOOK_AUTO_MAX);
    expect(lookBox(wide, null, null).width).toBe(LOOK_AUTO_MAX);
  });

  it("docks left when the game hugs the right edge", () => {
    const game = { left: area.left + area.width - 766, top: 40, width: 766, height: 534 };
    const box = lookBox(area, game, null);
    expect(box.side).toBe("left");
    expect(box.left).toBe(area.left);
    expect(box.left + box.width).toBeLessThanOrEqual(game.left);
  });

  it("a dragged width wins, inside the area", () => {
    expect(lookBox(area, null, 900).width).toBe(900);
    expect(lookBox(area, null, 5000).width).toBe(area.width - 48);
    expect(lookBox(area, null, 100).width).toBe(LOOK_MIN);
  });

  it("never wider than a narrow area", () => {
    const narrow = { left: 0, top: 0, width: 380, height: 700 };
    expect(lookBox(narrow, null, null).width).toBe(380);
  });
});
