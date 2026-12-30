import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import kit from "./kit-themes.fixture.json";
import { checkPicture, pictureType, readThemeFile, themeFileName, writeThemeFile } from "./theme-file";
import {
  CUSTOM_MAX,
  DEFAULT_THEME,
  LOOK_KEY,
  PLAY_VARS,
  SIDE_ARTS,
  SAFE_DECLARATIONS,
  STONE,
  THEMES,
  THEME_TOKENS,
  addTheme,
  contrastWarnings,
  declarations,
  deriveTheme,
  deleteTheme,
  draftOf,
  earlyLookScript,
  hoverWash,
  playVars,
  readAppearance,
  saveTheme,
  themeById,
  uniqueName,
  type Appearance,
} from "./themes";

/** Counts up, so ids are predictable. */
function counter() {
  let n = 0;
  return () => (n++).toString(16).padStart(8, "0");
}

describe("the built-in themes", () => {
  // The fixture is the kit's `THEMES`, printed by running its
  // `src/shared/themes.ts`. A theme file names colours, not ids, but the
  // player picks a theme by name in both places: the same name must be the
  // same colours.
  it("are Zanaris Kit's, id for id and colour for colour, but for the site's Zanaris", () => {
    expect(THEMES.map((t) => t.id)).toEqual(Object.keys(kit));
    const kitRest = Object.fromEntries(Object.entries(kit).filter(([id]) => id !== "zanaris"));
    const ours = Object.fromEntries(THEMES.filter((t) => t.id !== "zanaris").map((t) => [t.id, t.colors]));
    expect(ours).toEqual(kitRest);
  });

  // The site's Zanaris is the moon: the kit's rule, fed from /play's moon art.
  it("makes Zanaris the moon: the night sky's blue and the moon's cream", () => {
    const zanaris = THEMES.find((t) => t.id === "zanaris")!;
    expect(zanaris.colors).toEqual(deriveTheme("#424a6d", "#eee5c2"));
    expect(zanaris.colors.stone).toBe("#2e3f56");
    expect(zanaris.colors).not.toEqual(kit.zanaris);
  });

  // The sky's own #232a4a made a near-black frame that glared under the text.
  // Lifted to the reference's lightness, Zanaris reads as stone reads.
  it("keeps Zanaris's text as easy on the eye as stone's", () => {
    const luminance = (c: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const v = parseInt(c.slice(i, i + 2), 16) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi! + 0.05) / (lo! + 0.05);
    };
    const zanaris = THEMES.find((t) => t.id === "zanaris")!.colors;
    for (const text of ["cream", "dim", "faint", "gold"] as const) {
      for (const ground of ["stone", "tab", "well", "window"] as const) {
        expect(contrast(zanaris[text], zanaris[ground])).toBeCloseTo(contrast(STONE[text], STONE[ground]), 0);
      }
    }
  });

  it("gives Zanaris its scene, and a copy of it none", () => {
    const zanaris = THEMES.find((t) => t.id === "zanaris")!;
    expect(THEMES.filter((t) => t.art).map((t) => [t.id, t.art])).toEqual([["zanaris", "moonrise"]]);
    expect(playVars(zanaris, null)["--art-moonrise"]).toBe("block");
    expect(playVars(THEMES[0]!, null)["--art-moonrise"]).toBe("none");
    expect(playVars(draftOf(zanaris, false), null)["--art-moonrise"]).toBe("none");
  });

  // Hover lightens a control in its own hue: the kit's wash in stone, navy in Zanaris, never the moon's brown.
  it("washes a control under the pointer in the stone's own hue", () => {
    const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    const stone = hex(hoverWash(STONE));
    hex(STONE["stone-lit"]).forEach((v, i) => expect(Math.abs(v - stone[i]!)).toBeLessThanOrEqual(2));
    const [r, , b] = hex(hoverWash(THEMES.find((t) => t.id === "zanaris")!.colors));
    expect(b).toBeGreaterThan(r!);
    expect(playVars(THEMES.find((t) => t.id === "zanaris")!, null)["--hov"]).toBe(`rgb(${hex(hoverWash(THEMES.find((t) => t.id === "zanaris")!.colors)).join(" ")} / 0.4)`);
  });

  // A window with nothing kept wears Zanaris, from the first paint: `.app`'s own block is stone.
  it("makes Zanaris the default, and the early script wears it when nothing is kept", () => {
    expect(DEFAULT_THEME).toBe("zanaris");
    expect(themeById("no-such-theme").id).toBe("zanaris");
    const script = earlyLookScript();
    expect(script).toContain(JSON.stringify(declarations(playVars(THEMES.find((t) => t.id === "zanaris")!, null))));
    const sheets: string[] = [];
    const store = new Map<string, string>();
    const run = () =>
      new Function("localStorage", "document", script)(
        { getItem: (k: string) => store.get(k) ?? null },
        { head: { appendChild: (e: { textContent: string }) => sheets.push(e.textContent) }, createElement: () => ({}) },
      );
    run();
    expect(sheets.pop()).toContain("--art-moonrise:block");
    store.set(LOOK_KEY, declarations(playVars(THEMES[0]!, null)));
    run();
    expect(sheets.pop()).toContain("--art-moonrise:none");
  });

  it("has a picture for every scene", () => {
    for (const art of SIDE_ARTS) expect(existsSync(new URL(`../../public/play/img/${art}.png`, import.meta.url)), art).toBe(true);
  });

  it("all read as well as 2004 stone does", () => {
    for (const theme of THEMES) expect(contrastWarnings(theme.colors), theme.id).toEqual([]);
  });

  it("start from the values Play.module.css already holds", () => {
    const css = readFileSync(new URL("../../components/play/Play.module.css", import.meta.url), "utf8");
    const block = css.slice(css.indexOf(".app {"), css.indexOf("position: fixed"));
    for (const token of THEME_TOKENS) {
      expect(block, token).toContain(`${PLAY_VARS[token]}: ${STONE[token]};`);
    }
    for (const [name, value] of Object.entries(playVars({ colors: STONE, background: null }, null))) {
      if (!value.startsWith("#")) continue;
      expect(block, name).toContain(`${name}: ${value};`);
    }
  });
});

describe("playVars", () => {
  const picture = { picture: `${"a".repeat(64)}.png`, fit: "tile" as const, show: 0.4 };

  it("is solid while the picture is not loaded, and see-through once it is", () => {
    const loading = playVars({ colors: STONE, background: picture }, null);
    expect(loading["--stone"]).toBe(STONE.stone);
    expect(loading["--picture"]).toBe("none");
    const shown = playVars({ colors: STONE, background: picture }, "blob:x");
    expect(shown["--stone"]).toBe("rgb(68 61 49 / 0.6)");
    // Edges and words stay solid.
    expect(shown["--ed"]).toBe(STONE["edge-dark"]);
    expect(shown["--cream"]).toBe(STONE.cream);
    expect(shown["--picture"]).toBe('url("blob:x")');
    expect(shown["--picture-repeat"]).toBe("repeat");
  });

  it("writes only what the page's first script will take", () => {
    for (const theme of THEMES) expect(declarations(playVars(theme, null))).toMatch(SAFE_DECLARATIONS);
    expect("--ink:#000000}body{color:red").not.toMatch(SAFE_DECLARATIONS);
    expect('--picture:url("https://x")').not.toMatch(SAFE_DECLARATIONS);
  });
});

describe("the player's own themes", () => {
  const none: Appearance = { theme: "stone", custom: [] };
  const fresh: Appearance = { theme: "zanaris", custom: [] };

  it("saves a new theme with an id and a free name, and wears it", () => {
    const placed = saveTheme(none, draftOf(THEMES[1]!, false), counter());
    if ("error" in placed) throw new Error(placed.error);
    expect(placed.theme.id).toBe("custom-00000000");
    expect(placed.theme.name).toBe("Zanaris (copy)");
    expect(placed.appearance.theme).toBe("custom-00000000");
    const again = saveTheme(placed.appearance, draftOf(THEMES[1]!, false), counter());
    if ("error" in again) throw new Error(again.error);
    expect(again.theme.name).toBe("Zanaris (copy) (2)");
  });

  it("keeps a renamed theme's id, and refuses one deleted while open", () => {
    const placed = saveTheme(none, draftOf(THEMES[0]!, false), counter());
    if ("error" in placed) throw new Error(placed.error);
    const edited = saveTheme(placed.appearance, { ...draftOf(placed.theme, true), name: "Ice" }, counter());
    if ("error" in edited) throw new Error(edited.error);
    expect(edited.appearance.custom).toHaveLength(1);
    expect(edited.theme.name).toBe("Ice");
    const gone = deleteTheme(edited.appearance, edited.theme.id);
    expect(gone).toEqual(fresh);
    expect(saveTheme(gone, draftOf(edited.theme, true), counter())).toHaveProperty("error");
  });

  it("adds an import beside the rest without changing what is worn", () => {
    const added = addTheme(none, { name: "2004 stone", colors: STONE, background: null }, counter());
    if ("error" in added) throw new Error(added.error);
    expect(added.appearance.theme).toBe("stone");
    expect(added.theme.name).toBe("2004 stone (2)");
  });

  it(`stops at ${CUSTOM_MAX}`, () => {
    let appearance = none;
    const random = counter();
    for (let i = 0; i < CUSTOM_MAX; i++) {
      const placed = addTheme(appearance, { name: "T", colors: STONE, background: null }, random);
      if ("error" in placed) throw new Error(placed.error);
      appearance = placed.appearance;
    }
    expect(addTheme(appearance, { name: "T", colors: STONE, background: null }, random)).toHaveProperty("error");
  });

  it("reads back strictly: a broken theme is dropped and an unknown id is the default", () => {
    const read = readAppearance({
      theme: "custom-0000000a",
      custom: [{ id: "custom-00000001", name: "Fine", colors: { ink: "#000000" } }, { id: "custom-00000002", name: "Bad", colors: { ink: "red" } }],
    });
    expect(read.theme).toBe("zanaris");
    expect(read.custom.map((t) => t.name)).toEqual(["Fine"]);
    expect(read.custom[0]!.colors.ink).toBe("#000000");
    expect(read.custom[0]!.colors.stone).toBe(STONE.stone);
    expect(readAppearance("nonsense")).toEqual(fresh);
    expect(readAppearance({ theme: "nexus" }).theme).toBe("zanaris");
  });

  it("shortens a name to make room for its number", () => {
    expect(uniqueName("x".repeat(40), ["x".repeat(40)])).toBe(`${"x".repeat(36)} (2)`);
  });
});

describe("theme files", () => {
  // The smallest PNG header that says 1×1.
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);

  it("round-trip the kit's format, picture and all", () => {
    const text = writeThemeFile({ name: "Ice", colors: THEMES[2]!.colors, background: { picture: `${"b".repeat(64)}.png`, fit: "cover", show: 0.3 } }, { bytes: png, type: "png" });
    expect(JSON.parse(text)).toMatchObject({ zanarisKitTheme: 1, name: "Ice", background: { type: "png", fit: "cover", show: 0.3 } });
    const read = readThemeFile(text);
    if (!read.ok) throw new Error(read.error);
    expect(read.theme.colors).toEqual(THEMES[2]!.colors);
    expect(Array.from(read.theme.background!.bytes)).toEqual(Array.from(png));
  });

  it("refuse what is not one", () => {
    expect(readThemeFile("{}")).toMatchObject({ ok: false });
    expect(readThemeFile("[".repeat(10))).toMatchObject({ ok: false });
    expect(readThemeFile(JSON.stringify({ zanarisKitTheme: 2, name: "x", colors: {} }))).toMatchObject({ ok: false, error: expect.stringContaining("newer") });
    expect(readThemeFile(JSON.stringify({ zanarisKitTheme: 1, name: "x", colors: { ink: "#12" } }))).toMatchObject({ ok: false });
    const svg = btoa("<svg xmlns='http://www.w3.org/2000/svg'/>".padEnd(44));
    expect(readThemeFile(JSON.stringify({ zanarisKitTheme: 1, name: "x", colors: {}, background: { fit: "cover", show: 0.2, data: svg } }))).toMatchObject({ ok: false });
  });

  it("check a picture by its bytes, not its name", () => {
    expect(pictureType(png)).toBe("png");
    expect(checkPicture(png)).toEqual({ type: "png" });
    const huge = png.slice();
    huge.set([0, 0, 0x4e, 0x20, 0, 0, 0x4e, 0x20], 16);
    expect(checkPicture(huge)).toHaveProperty("error");
    expect(checkPicture(new TextEncoder().encode("<svg/>"))).toHaveProperty("error");
  });

  it("are named safely", () => {
    expect(themeFileName('a/b:c?"')).toBe("a b c.zktheme");
    expect(themeFileName("...")).toBe("Theme.zktheme");
  });
});
