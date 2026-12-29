import { FITS, SHOW_MAX, readColors, readThemeName, type Fit, type Theme, type ThemeColors } from "./themes";

/**
 * A theme as a file one player hands another: `<name>.zktheme`, the format
 * Zanaris Kit reads and writes (its `src/main/themeFile.ts`), so a theme
 * passes between the kit and `/play` either way. One JSON object carrying the
 * look and nothing else, with its picture inline as base64.
 *
 * A theme file is somebody else's writing, so reading one is strict: every
 * colour a colour, the name a name, the picture one of four types by its own
 * bytes and within the limits. Anything else is refused with a sentence
 * saying what, and nothing is half-imported. And a picture is the player's
 * own file or a stranger's, so the same checks stand between either and the
 * page (`checkPicture`).
 */

export const THEME_FILE_VERSION = 1;
export const THEME_FILE_EXTENSION = "zktheme";
/** A 10 MB picture is about 13.4 MB as base64; past this a file is not a theme. Checked before the file is read. */
export const THEME_FILE_MAX = 16 * 1024 * 1024;

export type PictureType = "png" | "jpg" | "webp" | "gif";

/** A picture a theme can carry: big enough for any screen, small enough that a theme file stays something to pass around. */
export const PICTURE_MAX = 10 * 1024 * 1024;
/** A 5K screen's worth of pixels. The file limit says nothing about this: a tiny PNG can decode to gigabytes, in every page that shows it. */
export const PICTURE_PIXELS_MAX = 5120 * 2880;
export const PICTURE_SIDE_MAX = 8192;
export const MIME: Readonly<Record<PictureType, string>> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif" };

const at = (bytes: Uint8Array, offset: number, signature: readonly number[]): boolean => signature.every((b, i) => bytes[offset + i] === b);

/** What the first bytes say a picture is, or null for anything but the four kept types. Never SVG, which can carry script. */
export function pictureType(bytes: Uint8Array): PictureType | null {
  if (at(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (at(bytes, 0, [0xff, 0xd8, 0xff])) return "jpg";
  if (at(bytes, 0, [0x47, 0x49, 0x46, 0x38]) && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) return "gif";
  if (at(bytes, 0, [0x52, 0x49, 0x46, 0x46]) && at(bytes, 8, [0x57, 0x45, 0x42, 0x50])) return "webp";
  return null;
}

const u16be = (b: Uint8Array, i: number): number => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);
const u16le = (b: Uint8Array, i: number): number => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8);
const u24le = (b: Uint8Array, i: number): number => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8) | ((b[i + 2] ?? 0) << 16);
const u32be = (b: Uint8Array, i: number): number => (((b[i] ?? 0) << 24) >>> 0) + (((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0));
const u32le = (b: Uint8Array, i: number): number => (u16le(b, i) + u16le(b, i + 2) * 65536) >>> 0;

/** JPEG's start-of-frame markers, which carry the size: C0–CF except C4 (tables), C8 (reserved) and CC (arithmetic). */
const JPEG_FRAME = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1] ?? 0;
    if (marker === 0xff) {
      i++;
      continue;
    }
    if (JPEG_FRAME.has(marker)) return { width: u16be(b, i + 7), height: u16be(b, i + 5) };
    if ((marker >= 0xd0 && marker <= 0xd9) || marker === 0x01) {
      i += 2;
      continue;
    }
    const length = u16be(b, i + 2);
    if (length < 2) return null;
    i += 2 + length;
  }
  return null;
}

/** A picture's width and height, read off its header without decoding a pixel, or null when the header does not say. */
export function pictureSize(bytes: Uint8Array): { width: number; height: number } | null {
  const type = pictureType(bytes);
  let size: { width: number; height: number } | null = null;
  if (type === "png" && bytes.length >= 24) size = { width: u32be(bytes, 16), height: u32be(bytes, 20) };
  else if (type === "gif" && bytes.length >= 10) size = { width: u16le(bytes, 6), height: u16le(bytes, 8) };
  else if (type === "jpg") size = jpegSize(bytes);
  else if (type === "webp" && bytes.length >= 25) {
    const chunk = String.fromCharCode(...bytes.subarray(12, 16));
    if (chunk === "VP8 ") size = { width: u16le(bytes, 26) & 0x3fff, height: u16le(bytes, 28) & 0x3fff };
    else if (chunk === "VP8L" && bytes[20] === 0x2f) {
      const bits = u32le(bytes, 21);
      size = { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    } else if (chunk === "VP8X") size = { width: u24le(bytes, 24) + 1, height: u24le(bytes, 27) + 1 };
  }
  return size && size.width > 0 && size.height > 0 ? size : null;
}

/** Whether a picture may be kept, with the kit's words when not: its type, its file size and its pixels, all read off its bytes. */
export function checkPicture(bytes: Uint8Array): { type: PictureType } | { error: string } {
  if (bytes.length > PICTURE_MAX) return { error: `That picture is ${(bytes.length / 1024 / 1024).toFixed(1)} MB. A theme can carry one of up to 10 MB.` };
  const type = pictureType(bytes);
  if (type === null) return { error: "That isn't a PNG, JPEG, WebP or GIF picture." };
  const size = pictureSize(bytes);
  if (size === null) return { error: "That picture's size can't be read from it." };
  if (size.width > PICTURE_SIDE_MAX || size.height > PICTURE_SIDE_MAX || size.width * size.height > PICTURE_PIXELS_MAX) {
    return { error: `That picture is ${size.width}×${size.height} pixels. A theme can carry one of up to a 5K screen's worth, 5120×2880 pixels.` };
  }
  return { type };
}

/** A theme as a file hands it over: its look, with the picture's bytes rather than a stored name. */
export type ThemeFromFile = {
  readonly name: string;
  readonly colors: ThemeColors;
  readonly background: { readonly bytes: Uint8Array; readonly fit: Fit; readonly show: number } | null;
};

const NOT_A_THEME = "That file isn't a Zanaris Kit theme.";
/** Base64 as one character class and a length rule, never a repeated group: a group repeated over a 13 MB string overflows the regex engine's stack. */
const BASE64_CHARS = /^[A-Za-z0-9+/]*={0,2}$/;
const isBase64 = (data: string): boolean => data.length % 4 === 0 && BASE64_CHARS.test(data);

/** A theme file is three levels deep at most. */
const DEPTH_MAX = 4;

/** Whether JSON text nests deeper than `limit`, in one pass and without parsing, so a file of brackets costs nothing to refuse. Brackets inside strings are text. */
function nestsDeeper(text: string, limit: number): boolean {
  let depth = 0;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (inString) {
      if (c === 0x5c) i++;
      else if (c === 0x22) inString = false;
    } else if (c === 0x22) inString = true;
    else if (c === 0x5b || c === 0x7b) {
      if (++depth > limit) return true;
    } else if (c === 0x5d || c === 0x7d) depth--;
  }
  return false;
}

export function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

function fromBase64(data: string): Uint8Array {
  const text = atob(data);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

type Read<T> = { ok: true; value: T } | { ok: false; error: string };

function readPicture(x: unknown): Read<ThemeFromFile["background"]> {
  if (x === null || x === undefined) return { ok: true, value: null };
  if (typeof x !== "object") return { ok: false, error: "That theme's picture can't be read." };
  const b = x as Record<string, unknown>;
  const fit = FITS.find((f) => f === b.fit);
  const show = b.show;
  if (fit === undefined || typeof show !== "number" || !Number.isFinite(show) || show < 0 || show > SHOW_MAX || typeof b.data !== "string") {
    return { ok: false, error: "That theme's picture can't be read." };
  }
  const size = Math.floor((b.data.length * 3) / 4) - (b.data.endsWith("==") ? 2 : b.data.endsWith("=") ? 1 : 0);
  if (size > PICTURE_MAX) return { ok: false, error: `That theme's picture is ${(size / 1024 / 1024).toFixed(1)} MB. A theme can carry one of up to 10 MB.` };
  if (!isBase64(b.data)) return { ok: false, error: "That theme's picture can't be read." };
  const bytes = fromBase64(b.data);
  // Typed by its bytes, never by what the file says: `type` is only a note for a person reading the file.
  if (pictureType(bytes) === null) return { ok: false, error: "That theme's picture isn't a PNG, JPEG, WebP or GIF." };
  return { ok: true, value: { bytes, fit, show } };
}

export function readThemeFile(text: string): { ok: true; theme: ThemeFromFile } | { ok: false; error: string } {
  if (nestsDeeper(text, DEPTH_MAX)) return { ok: false, error: NOT_A_THEME };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: NOT_A_THEME };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return { ok: false, error: NOT_A_THEME };
  const f = parsed as Record<string, unknown>;
  if (typeof f.zanarisKitTheme !== "number") return { ok: false, error: NOT_A_THEME };
  if (f.zanarisKitTheme > THEME_FILE_VERSION) return { ok: false, error: "That theme was made by a newer Zanaris Kit, and this page can't open it yet." };
  if (f.zanarisKitTheme !== THEME_FILE_VERSION) return { ok: false, error: NOT_A_THEME };
  const name = readThemeName(f.name);
  if (name === null) return { ok: false, error: "That theme has no name that can be used: it needs one of 1 to 40 characters, on one line." };
  const colors = readColors(f.colors);
  if (colors === null) return { ok: false, error: "One of that theme's colours isn't a #rrggbb colour." };
  const background = readPicture(f.background);
  if (!background.ok) return background;
  return { ok: true, theme: { name, colors, background: background.value } };
}

/** A theme as its file. `picture` is its picture's bytes and type, or null for a theme with none, or one whose picture is gone, which is written without one. */
export function writeThemeFile(theme: Pick<Theme, "name" | "colors" | "background">, picture: { bytes: Uint8Array; type: PictureType } | null): string {
  const background =
    theme.background && picture ? { type: picture.type, fit: theme.background.fit, show: theme.background.show, data: toBase64(picture.bytes) } : null;
  return `${JSON.stringify({ zanarisKitTheme: THEME_FILE_VERSION, name: theme.name, colors: theme.colors, background }, null, 2)}\n`;
}

/** What Export calls the file: the theme's name made safe on every system, as the kit's is. */
export function themeFileName(name: string): string {
  const safe = name
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "")
    .slice(0, 80)
    .trim();
  return `${safe || "Theme"}.${THEME_FILE_EXTENSION}`;
}
