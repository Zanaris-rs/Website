/**
 * Themes for `/play`, the themes Zanaris Kit has (its
 * `src/shared/themes.ts`): the same tokens, the same built-ins derived by
 * the same rule, the same ids, and the same readers, so a theme made in the
 * kit opens here and one made here opens in the kit. Every built-in but one
 * comes from the kit's floor samples and `themes.test.ts` holds them to the kit's
 * values. Zanaris is the one the site makes its own: here it is the moon
 * (see `THEMES`), while the kit's keeps the 274 floors.
 *
 * A theme dresses the window's frame: the bar, the sidebar, pane headers,
 * the native views and Settings, and the ground the game's frame sits on.
 * Never the game itself, which is the world's own page, and never a website
 * page shown in a pane, which keeps the site's own look, as a reference page
 * keeps its own in the kit.
 *
 * Beside the built-ins, a player can make their own: every colour theirs to set,
 * and a picture that shows through the stone across the whole window. Those
 * live in this browser (`components/play/useAppearance.ts`) and travel
 * between people, and between here and the kit, as theme files
 * (`theme-file.ts`).
 *
 * Pure: the hook decides when, this decides what.
 */

/**
 * The names a theme fills, in the kit's order. Each is one of `/play`'s
 * stylesheet variables (`PLAY_VARS`); the kit's own names are what theme
 * files carry.
 */
export const THEME_TOKENS = [
  "ink",
  "stone",
  "stone-lit",
  "tab",
  "well",
  "edge-lit",
  "edge-dark",
  "cream",
  "dim",
  "faint",
  "gold",
  "link",
  "good",
  "warn",
  "red",
  "red-edge",
  "alarm",
  "red-lit",
  "tab-down",
  "outline",
  "window",
] as const;

export type ThemeToken = (typeof THEME_TOKENS)[number];
export type ThemeColors = Record<ThemeToken, string>;

/** How a picture fills the window: cropped to fill it, fitted inside it, or repeated at its own size. */
export const FITS = ["cover", "contain", "tile"] as const;
export type Fit = (typeof FITS)[number];

/** A theme's picture, shown across the whole window through the stone. */
export type Background = {
  /** The stored picture, named by its content (`PICTURE_NAME`). */
  readonly picture: string;
  readonly fit: Fit;
  /** How much of the picture shows through the stone, from 0 to `SHOW_MAX`. */
  readonly show: number;
};

export type Theme = {
  /** A built-in's is stored and never renamed once shipped. A custom theme's is `custom-` and 8 hex digits, which no built-in's is. */
  readonly id: string;
  /** Sentence case. A custom theme's is the player's, as typed. */
  readonly name: string;
  readonly colors: ThemeColors;
  /** Null for every built-in. */
  readonly background: Background | null;
  /**
   * The scene at the foot of the sidebar (`.sideArt`), drawn by the game
   * client (`scripts/scenes/theme-art.ts`): the site's own, for its
   * Zanaris theme. Not a colour or a picture, so no theme file carries it,
   * and a copy is without it.
   */
  readonly art?: SideArt;
};

/** What the window wears: a theme without its name and id. */
export type ThemeLook = Pick<Theme, "colors" | "background" | "art">;

/** The sidebar's scenes: each is `public/play/img/<art>.png`, and shown while `--art-<art>` is block. */
export const SIDE_ARTS = ["moonrise"] as const;
export type SideArt = (typeof SIDE_ARTS)[number];

/** What this browser keeps: the theme the window wears, and the player's own themes. */
export type Appearance = {
  readonly theme: string;
  readonly custom: readonly Theme[];
};

/** The most of the picture a theme can let through the stone. Past this, the words on it lose to the picture. */
export const SHOW_MAX = 0.6;
/** Enough for anyone's collection, and a bound on what this browser keeps. */
export const CUSTOM_MAX = 32;
export const THEME_NAME_MAX = 40;
/** A stored picture's name: its sha-256 and the type its bytes said it was. */
export const PICTURE_NAME = /^[0-9a-f]{64}\.(?:png|jpg|webp|gif)$/;
const CUSTOM_ID = /^custom-[0-9a-f]{8}$/;
const COLOR = /^#[0-9a-f]{6}$/i;

export const DEFAULT_THEME = "zanaris";

/** The client's own, sampled off it. `Play.module.css`'s `.app` block holds the same values, and `themes.test.ts` keeps the two one list. */
export const STONE: ThemeColors = {
  ink: "#1a1710",
  stone: "#443d31",
  "stone-lit": "#655c4b",
  tab: "#342e24",
  well: "#37311f",
  "edge-lit": "#7d7463",
  "edge-dark": "#211d16",
  cream: "#ece7dc",
  dim: "#a89c86",
  faint: "#7d735f",
  gold: "#ffe139",
  link: "#90c040",
  good: "#04a800",
  warn: "#ff981f",
  red: "#a70700",
  "red-edge": "#570700",
  alarm: "#ff5a48",
  "red-lit": "#c8503f",
  "tab-down": "#332d24",
  outline: "#3a3428",
  window: "#17120d",
};

// ── the rule ──────────────────────────────────────────────────────────────

/** OKLCH: lightness, chroma, and hue in radians. */
type Lch = { l: number; c: number; h: number };

const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gamma = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** Refuses anything but `#rrggbb` up front: a misspelt colour would parse to NaN, and `fromLch`'s gamut loop never finishes on NaN. */
function toLch(hex: string): Lch {
  if (!COLOR.test(hex)) throw new Error(`${JSON.stringify(hex)} is not a #rrggbb colour`);
  const [r, g, b] = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: lightness, c: Math.hypot(a, bb), h: Math.atan2(bb, a) };
}

/** Back to hex. A colour outside sRGB loses chroma, 5% at a time, until it fits: hue and lightness are what a theme is, and chroma is what gives. */
function fromLch({ l, c, h }: Lch): string {
  for (let chroma = c; ; chroma *= 0.95) {
    const a = chroma * Math.cos(h);
    const b = chroma * Math.sin(h);
    const lp = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const mp = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const sp = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [
      4.0767416621 * lp - 3.3077115913 * mp + 0.2309699292 * sp,
      -1.2684380046 * lp + 2.6097574011 * mp - 0.3413193965 * sp,
      -0.0041960863 * lp - 0.7034186147 * mp + 1.707614701 * sp,
    ];
    if (chroma < 1e-4 || rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4)) {
      return `#${rgb.map((v) => Math.round(gamma(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, "0")).join("")}`;
    }
  }
}

/** The client's panel mid, which 2004 stone was sampled from: what a place's colour is measured against. */
const REFERENCE = toLch("#504d3b");
/** How far past stone's own saturation a vivid place may push the frame. */
const CHROMA_CAP = 4;

const GROUND: readonly ThemeToken[] = ["ink", "stone", "tab", "well", "edge-dark", "tab-down", "outline", "window"];
const TRIM: readonly ThemeToken[] = ["stone-lit", "edge-lit"];
const TEXT: readonly ThemeToken[] = ["cream", "dim", "faint"];

/**
 * A theme from a place's two colours: `ground`, the floor that sets the place
 * apart, and `trim`, its second. The kit's rule, unchanged.
 *
 * Every token starts from stone's own value. Ground tokens turn their hue by
 * the angle from the reference's hue to the ground's, trim tokens by the
 * angle to the trim's, and both scale their chroma by how much more saturated
 * the place is than the reference, capped. Lightness stays stone's, token
 * by token, whatever the place's, so contrast stays at stone's both ways. A
 * darker place once darkened the frame by that much while the text kept its
 * light, and near-white words on near-black glared. Text turns with the
 * ground but is never more tinted than stone's. Gold, the links and
 * the red button are the client's voice in every place and stay stone's.
 */
export function deriveTheme(ground: string, trim: string): ThemeColors {
  const g = toLch(ground);
  const t = toLch(trim);
  const saturation = (from: Lch): number => Math.min(CHROMA_CAP, from.c / REFERENCE.c);
  const turn = (token: ThemeToken, from: Lch, chroma: number): string => {
    const own = toLch(STONE[token]);
    return fromLch({ l: own.l, c: own.c * chroma, h: own.h + from.h - REFERENCE.h });
  };
  const colors: ThemeColors = { ...STONE };
  for (const token of GROUND) colors[token] = turn(token, g, saturation(g));
  for (const token of TRIM) colors[token] = turn(token, t, saturation(t));
  for (const token of TEXT) colors[token] = turn(token, g, Math.min(1, saturation(g)));
  return colors;
}

// ── the themes ────────────────────────────────────────────────────────────

const STONE_THEME: Theme = { id: "stone", name: "2004 stone", colors: STONE, background: null };

/**
 * The kit's built-ins, with the kit's samples (its `scripts/sample-floors.mjs`, off
 * the 274 content pin). Each place's ground and trim are the floors that
 * cover more of it than of the whole map; the kit's file says which squares
 * and how many tiles.
 */
export const THEMES: readonly Theme[] = [
  STONE_THEME,
  /*
   * Zanaris is the moon now (the welcome box says so), so on the site its
   * theme is the moon's: the same rule, fed from `/play`'s own moon art
   * (`.welcomeArt` and `.welcomeMoon` in `Play.module.css`) rather than the
   * map. Ground is the night sky's lower blue, #232a4a, which gives the
   * frame its hue; the rule keeps stone's light, so the frame is a moonlit
   * slate rather than the sky's near black. Trim is the moon's lit cream,
   * #eee5c2. The site's own
   * choice, made 2026-12-29: the kit's Zanaris keeps
   * the 274 floors (`l_brownfloor1` and `lightgrass`), so a theme file of
   * either still opens in both. And the moon itself rises at the foot of the
   * sidebar, behind the shed in the swamp that was once the way in. It is
   * what a window wears until its player picks another (`DEFAULT_THEME`).
   */
  { id: "zanaris", name: "Zanaris", colors: deriveTheme("#232a4a", "#eee5c2"), background: null, art: "moonrise" },
  /* The scorched earth, `mud4_skew`, and `lava`. Until 2026-12-30 its ground was `verydarkrock`, which darkened the frame. */
  { id: "wilderness", name: "Wilderness", colors: deriveTheme("#663300", "#f8902e"), background: null },
  /* `desert2` and the duel arena's own floor. */
  { id: "alkharid", name: "Al Kharid", colors: deriveTheme("#d0c074", "#b79767"), background: null },
  /* `swamp2` and `gungywater`. */
  { id: "morytania", name: "Morytania", colors: deriveTheme("#125841", "#348266"), background: null },
  /* The town's `road` and the castle's `woodenfloor`. */
  { id: "lumbridge", name: "Lumbridge", colors: deriveTheme("#505050", "#58351a"), background: null },
  /* The manor's carpet, `redfloor`, and its `darkstone` floors. */
  { id: "draynormanor", name: "Draynor Manor", colors: deriveTheme("#993333", "#222222"), background: null },
  /* `waterfallblue`, laid nowhere else on the map, and the banks' `mudfloor`. */
  { id: "baxtorian", name: "Baxtorian Falls", colors: deriveTheme("#3f6181", "#3d2b0b"), background: null },
  /* The pine slopes' `darkgrass` and the mountain's rock, `mountain_overlay`. */
  { id: "whitewolf", name: "White Wolf Mountain", colors: deriveTheme("#38562f", "#5c5444"), background: null },
];

// ── resolution ────────────────────────────────────────────────────────────

/** A built-in, or one of the customs given. */
export function isThemeId(x: unknown, custom: readonly Theme[] = []): x is string {
  return typeof x === "string" && (THEMES.some((theme) => theme.id === x) || custom.some((theme) => theme.id === x));
}

/** The theme with that id, or the default for one this page does not know: an unknown id costs only that one choice. */
export function themeById(id: string, custom: readonly Theme[] = []): Theme {
  return THEMES.find((theme) => theme.id === id) ?? custom.find((theme) => theme.id === id) ?? THEMES.find((theme) => theme.id === DEFAULT_THEME)!;
}

export const NO_APPEARANCE: Appearance = { theme: DEFAULT_THEME, custom: [] };

/**
 * What this browser kept, read as strictly as the kit reads state.json: a
 * custom theme that cannot be read is dropped, never guessed at, and a theme
 * id that names nothing falls back to the default, Zanaris.
 */
export function readAppearance(x: unknown): Appearance {
  if (typeof x !== "object" || x === null) return NO_APPEARANCE;
  const a = x as Record<string, unknown>;
  const custom: Theme[] = [];
  if (Array.isArray(a.custom)) {
    for (const raw of a.custom) {
      if (custom.length >= CUSTOM_MAX) break;
      const theme = readCustomTheme(raw);
      if (theme && !custom.some((t) => t.id === theme.id)) custom.push(theme);
    }
  }
  const theme = isThemeId(a.theme, custom) ? a.theme : DEFAULT_THEME;
  return { theme, custom };
}

// ── reading what a player made ────────────────────────────────────────────

/**
 * A theme's colours. Each must be `#rrggbb`, and one that is not refuses the
 * whole set. A token that is missing takes stone's; a key this page does not
 * know is ignored.
 */
export function readColors(x: unknown): ThemeColors | null {
  if (typeof x !== "object" || x === null) return null;
  const given = x as Record<string, unknown>;
  const colors: ThemeColors = { ...STONE };
  for (const token of THEME_TOKENS) {
    if (!Object.hasOwn(given, token)) continue;
    const value = given[token];
    if (typeof value !== "string" || !COLOR.test(value)) return null;
    colors[token] = value.toLowerCase();
  }
  return colors;
}

/** A theme's picture, or null for none or for one that cannot be read — which costs the picture, never the theme. */
export function readBackground(x: unknown): Background | null {
  if (typeof x !== "object" || x === null) return null;
  const b = x as Record<string, unknown>;
  if (typeof b.picture !== "string" || !PICTURE_NAME.test(b.picture)) return null;
  const fit = FITS.find((f) => f === b.fit);
  if (fit === undefined) return null;
  if (typeof b.show !== "number" || !Number.isFinite(b.show) || b.show < 0 || b.show > SHOW_MAX) return null;
  return { picture: b.picture, fit, show: b.show };
}

/** A theme's name: trimmed, 1 to `THEME_NAME_MAX` characters, and on one line. Null otherwise. */
export function readThemeName(x: unknown): string | null {
  if (typeof x !== "string") return null;
  const name = x.trim();
  return name.length >= 1 && name.length <= THEME_NAME_MAX && !/[\u0000-\u001f\u007f]/.test(name) ? name : null;
}

/** One stored custom theme, or null for one that cannot be read. */
export function readCustomTheme(x: unknown): Theme | null {
  if (typeof x !== "object" || x === null) return null;
  const t = x as Record<string, unknown>;
  if (typeof t.id !== "string" || !CUSTOM_ID.test(t.id)) return null;
  const name = readThemeName(t.name);
  const colors = readColors(t.colors);
  if (name === null || colors === null) return null;
  return { id: t.id, name, colors, background: readBackground(t.background) };
}

/** What the editor holds: a theme, with no id yet when it is a new one. */
export type ThemeDraft = {
  readonly id: string | null;
  readonly name: string;
  readonly colors: ThemeColors;
  readonly background: Background | null;
};

/** A custom id no theme has. `random` answers 8 hex digits. */
export function newCustomId(taken: readonly string[], random: () => string): string {
  for (;;) {
    const id = `custom-${random()}`;
    if (!taken.includes(id)) return id;
  }
}

/** `name`, or `name (2)`, `(3)` and on when another theme already has it, ignoring case. Kept within the length by shortening the name, never the number. */
export function uniqueName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map((t) => t.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`;
    const candidate = `${name.slice(0, THEME_NAME_MAX - suffix.length).trimEnd()}${suffix}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

/** What the editor opens on: a built-in as a copy, named as one and with no picture; one of the player's own as it is. */
export function draftOf(theme: Theme, custom: boolean): ThemeDraft {
  return custom
    ? { id: theme.id, name: theme.name, colors: { ...theme.colors }, background: theme.background ? { ...theme.background } : null }
    : { id: null, name: `${theme.name} (copy)`, colors: { ...theme.colors }, background: null };
}

/** Whether a theme is one of the player's own rather than a built-in. */
export const isCustom = (theme: Pick<Theme, "id">): boolean => CUSTOM_ID.test(theme.id);

export type Placed = { readonly appearance: Appearance; readonly theme: Theme } | { readonly error: string };

const TOO_MANY = `You can keep up to ${CUSTOM_MAX} themes of your own. Delete one to make another.`;

/**
 * The editor's Save, as the kit's: a new theme gets an id, any theme a name
 * no other has, and the saved theme becomes the one the window wears, since
 * the window has been wearing it all along.
 */
export function saveTheme(appearance: Appearance, draft: ThemeDraft, random: () => string): Placed {
  const name = readThemeName(draft.name);
  const colors = readColors(draft.colors);
  if (name === null) return { error: "Give the theme a name, of up to 40 characters." };
  if (colors === null) return { error: "One of its colours isn't a #rrggbb colour." };
  if (draft.id !== null && !appearance.custom.some((t) => t.id === draft.id)) return { error: "That theme is no longer there: it was deleted while it was open." };
  if (draft.id === null && appearance.custom.length >= CUSTOM_MAX) return { error: TOO_MANY };
  const others = [...THEMES, ...appearance.custom].filter((t) => t.id !== draft.id).map((t) => t.name);
  const id = draft.id ?? newCustomId(appearance.custom.map((t) => t.id), random);
  const theme: Theme = { id, name: uniqueName(name, others), colors, background: draft.background };
  const custom = draft.id === null ? [...appearance.custom, theme] : appearance.custom.map((t) => (t.id === id ? theme : t));
  return { appearance: { theme: id, custom }, theme };
}

/** Import theme…: a theme from a file becomes a new theme, beside the rest and never over one. It does not change what the window wears. */
export function addTheme(appearance: Appearance, from: Omit<ThemeDraft, "id">, random: () => string): Placed {
  if (appearance.custom.length >= CUSTOM_MAX) return { error: TOO_MANY };
  const placed = saveTheme(appearance, { ...from, id: null }, random);
  if ("error" in placed) return placed;
  return { appearance: { ...placed.appearance, theme: appearance.theme }, theme: placed.theme };
}

/** Delete: the theme goes, and a window wearing it goes back to the default, Zanaris. */
export function deleteTheme(appearance: Appearance, id: string): Appearance {
  return {
    theme: appearance.theme === id ? DEFAULT_THEME : appearance.theme,
    custom: appearance.custom.filter((t) => t.id !== id),
  };
}

/** Every picture the player's themes name, and the draft's: what pruning keeps. */
export function picturesNamed(appearance: Appearance, draft: ThemeDraft | null): Set<string> {
  const names = new Set<string>();
  for (const theme of appearance.custom) if (theme.background) names.add(theme.background.picture);
  if (draft?.background) names.add(draft.background.picture);
  return names;
}

// ── contrast ──────────────────────────────────────────────────────────────

/** The era's chat set, one fixed palette in every theme, as the kit deals names into it. */
export const NICK_COLOURS: readonly string[] = ["#9db8c3", "#faa8aa", "#c8a86a", "#90c040", "#c503fd", "#6fc9d8"];

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG contrast ratio between two `#rrggbb` colours. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT_ON: readonly [ThemeToken, string][] = [
  ["cream", "Cream text"],
  ["dim", "Dim text"],
  ["faint", "Faint text"],
  ["gold", "Gold headings"],
  ["link", "Links"],
  ["good", "Good news"],
  ["warn", "Warnings"],
  ["alarm", "Alarms"],
];
const GROUNDS: readonly [ThemeToken, string][] = [
  ["ink", "ink"],
  ["stone", "panels"],
  ["stone-lit", "lit stone"],
  ["tab", "tabs"],
  ["well", "wells"],
];
/** A pair may read down to this share of 2004 stone's own ratio. */
const FLOOR = 0.9;
/** And up to this many times it: past it, light words on a dark ground glare. */
const CEILING = 1 / FLOOR;

/**
 * Every pair that reads worse than 2004 stone's own, by name: each text
 * token on each surface, and each chat name colour on the wells, held to 90%
 * of stone's ratio for that pair; a text token is held to 1/0.9 of it the
 * other way, since far more contrast than stone's glares. Stone's ratios are the floors, not a
 * general standard: some of them are under WCAG AA, so a general standard
 * would fail the look the client has always had. Measured on solid colours;
 * a picture showing through can lower contrast where nothing here can see.
 */
export function contrastWarnings(colors: ThemeColors): string[] {
  const warnings: string[] = [];
  for (const [text, words] of TEXT_ON) {
    for (const [ground, where] of GROUNDS) {
      const ratio = contrastRatio(colors[text], colors[ground]);
      const stoneRatio = contrastRatio(STONE[text], STONE[ground]);
      if (ratio < FLOOR * stoneRatio) warnings.push(`${words} on ${where}`);
      else if (ratio > CEILING * stoneRatio) warnings.push(`${words} glares on ${where}`);
    }
  }
  for (const nick of NICK_COLOURS) {
    if (contrastRatio(nick, colors.well) < FLOOR * contrastRatio(nick, STONE.well)) warnings.push(`Chat names in ${nick} on wells`);
  }
  return warnings;
}

// ── putting a look on the page ────────────────────────────────────────────

/** Each token's variable in `Play.module.css`, whose short names came first. */
export const PLAY_VARS: Readonly<Record<ThemeToken, string>> = {
  ink: "--ink",
  stone: "--stone",
  "stone-lit": "--lit",
  tab: "--tab",
  well: "--well",
  "edge-lit": "--el",
  "edge-dark": "--ed",
  cream: "--cream",
  dim: "--dim",
  faint: "--faint",
  gold: "--gold",
  link: "--link",
  good: "--good",
  warn: "--warn",
  red: "--red",
  "red-edge": "--red-edge",
  alarm: "--alarm",
  "red-lit": "--red-lit",
  "tab-down": "--tab-down",
  outline: "--outline",
  window: "--window",
};

/**
 * The stylesheet's colours that are not tokens but follow one: menus, a lit
 * tab under the pointer, a red button under the pointer. Each keeps the step
 * stone's own value takes from its token — lightness added, chroma scaled,
 * hue turned, in OKLCH — so stone gives `Play.module.css`'s values back
 * exactly, and every other theme gets the same step from its own colours.
 */
const FOLLOWERS: readonly { name: string; from: ThemeToken; stone: string }[] = [
  { name: "--menu", from: "tab", stone: "#2a2620" },
  { name: "--lit-hov", from: "stone-lit", stone: "#726853" },
  { name: "--red-hov", from: "red", stone: "#bd1408" },
];

function follow(colors: ThemeColors, from: ThemeToken, stone: string): string {
  const base = toLch(STONE[from]);
  const own = toLch(stone);
  const now = toLch(colors[from]);
  const chroma = base.c > 1e-4 ? own.c / base.c : 1;
  return fromLch({ l: Math.min(1, Math.max(0, now.l + own.l - base.l)), c: now.c * chroma, h: now.h + own.h - base.h });
}

/** The surfaces a picture shows through. Edges stay solid, so every panel keeps its bevel; text and signals stay solid, so words stay words. */
const SURFACES: readonly string[] = ["--ink", "--stone", "--lit", "--tab", "--well", "--tab-down", "--lit-hov"];

function rgb(hex: string, alpha: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r} ${g} ${b} / ${Math.round(alpha * 1000) / 1000})`;
}

/**
 * A look as `/play`'s stylesheet variables, as the kit's `themeVars`: every
 * token, the colours that follow one, the hover wash, the picture as
 * `--picture`, `--picture-size` and `--picture-repeat`, which `.app` paints
 * under its ink, and `--art-<art>` for each of the sidebar's scenes, block
 * for the look's own and none for the rest.
 *
 * `pictureUrl` is where the page can draw the stored picture from, or null
 * while it is not loaded yet; until it is, the look is solid, rather than
 * see-through onto nothing. With a picture showing, each surface lets `show`
 * of it through, and one inside another stacks with it, so the wells, where
 * the words are, stay the most solid.
 */
export function playVars(look: ThemeLook, pictureUrl: string | null): Record<string, string> {
  const show = pictureUrl && look.background ? look.background.show : 0;
  const solid: Record<string, string> = {};
  for (const token of THEME_TOKENS) solid[PLAY_VARS[token]] = look.colors[token];
  for (const f of FOLLOWERS) solid[f.name] = follow(look.colors, f.from, f.stone);
  const vars: Record<string, string> = {};
  for (const [name, value] of Object.entries(solid)) vars[name] = show > 0 && SURFACES.includes(name) ? rgb(value, 1 - show) : value;
  vars["--hov"] = rgb(hoverWash(look.colors), 0.4);
  const background = show > 0 ? look.background : null;
  vars["--picture"] = background && pictureUrl ? `url("${pictureUrl}")` : "none";
  vars["--picture-size"] = background && background.fit !== "tile" ? background.fit : "auto";
  vars["--picture-repeat"] = background?.fit === "tile" ? "repeat" : "no-repeat";
  for (const art of SIDE_ARTS) vars[`--art-${art}`] = look.art === art ? "block" : "none";
  return vars;
}

/**
 * What a control under the pointer is washed with, at 40%: the kit's lit
 * stone, but in the stone's own hue. In 2004 stone the two hues are 2°
 * apart, so it is the kit's wash; in a theme whose trim is another hue
 * (Zanaris's is the moon's brown on navy) the trim's own would stain each
 * control it crosses, where this lightens it.
 */
export function hoverWash(colors: ThemeColors): string {
  const lit = toLch(colors["stone-lit"]);
  return fromLch({ l: lit.l, c: lit.c, h: toLch(colors.stone).h });
}

/** The variables as declarations, for the window's style element. */
export function declarations(vars: Readonly<Record<string, string>>): string {
  return Object.entries(vars)
    .map(([name, value]) => `${name}:${value}`)
    .join(";");
}

/**
 * What the page's first script may put on the window before React draws it,
 * so a reload never flashes stone: only declarations of colours, of the
 * shape `playVars` writes with no picture. Anything else in storage — a
 * brace, a `url(` — is refused whole.
 */
export const SAFE_DECLARATIONS = /^(?:--[a-z-]+:(?:#[0-9a-f]{6}|rgb\([0-9 ./]+\)|none|block|auto|no-repeat|repeat|cover|contain)(?:;|$))*$/;

// ── where the look is kept ────────────────────────────────────────────────

/** This browser's appearance: what `readAppearance` reads. */
export const APPEARANCE_KEY = "zanaris.play.appearance.v1";
/** The chosen theme's look as declarations, with no picture, for the page's first script. Absent while the window wears the default. */
export const LOOK_KEY = "zanaris.play.look.v1";
/** The style element that holds the window's look. */
export const LOOK_STYLE_ID = "play-look";
/** The window's root carries `data-play-app`; doubled, the selector outranks `.app`'s own block whatever the order. */
export const LOOK_SELECTOR = "[data-play-app][data-play-app]";

/**
 * The script `/play` runs before it draws: the look last worn, or the
 * default's when none is kept, put on the window before React has drawn it.
 * `.app`'s own block is stone, so without this a first visit or a reload
 * would flash stone first. Only declarations `SAFE_DECLARATIONS` takes are
 * used.
 */
export function earlyLookScript(): string {
  const fallback = declarations(playVars(themeById(DEFAULT_THEME), null));
  return `try{var c=localStorage.getItem(${JSON.stringify(LOOK_KEY)})||${JSON.stringify(fallback)};if(c&&${SAFE_DECLARATIONS.toString()}.test(c)){var e=document.createElement("style");e.id=${JSON.stringify(LOOK_STYLE_ID)};e.textContent=${JSON.stringify(LOOK_SELECTOR)}+"{"+c+"}";document.head.appendChild(e)}}catch(e){}`;
}
