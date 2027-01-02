/**
 * The world map's drawing, shared by the map pane's worker (`worker.ts`) and
 * the tiles drawn ahead of time (`pane-tiles.ts`): both draw with the game
 * client's own `MapView`, bundled by `bundle.mjs`, so the two are one map.
 */

// Resolved by bundle.mjs to the client's source.
// @ts-expect-error -- not a module this project's tsc can see
import { MapView } from "client:MapView";
// @ts-expect-error -- as above
import Pix2D from "client:Pix2D";

export type View = InstanceType<typeof MapView>;
export type Drawn = { width: number; height: number; pixels: ArrayBuffer };
export type DrawnLabel = Drawn & { x: number; z: number; size: number; dx: number; dy: number };

/** Map squares: `reloadMain`, `reloadDungeon` and `reloadExtra`. */
export const SHEETS = [
  { x: 32, z: 41, w: 25, h: 22 },
  { x: 32, z: 141, w: 25, h: 22 },
  { x: 28, z: 63, w: 21, h: 17 },
];

// The map letters itself, over the tiles: left on, the renderer puts its own
// 4-pixel lettering into every tile, whatever zoom it is drawn at.
MapView.shouldDrawLabels = false;

/** One sheet of the map, loaded from `worldmap.jag` (a client `JagFile`). */
export async function openSheet(data: unknown, index: number): Promise<View> {
  const area = SHEETS[index];
  const view = new MapView();
  view.worldmap = data;
  view.mapWidth = area.w * 64;
  view.mapHeight = area.h * 64;
  view.mapOriginX = area.x * 64;
  view.mapOriginZ = area.z * 64;
  view.mapArea = index;
  await view.maininit();
  // Only the applet's own overlays use these, and they are large.
  view.objPos = view.npcPos = view.multiPos = view.freePos = view.floort1 = [];
  view.overview = null;
  view.blankColumn = new Uint8Array(view.mapHeight);
  return view;
}

/** The client's 0xRRGGBB to a canvas's bytes; `key` is left clear. */
export function toBytes(pixels: Int32Array, key: number): ArrayBuffer {
  const out = new Uint32Array(pixels.length);
  for (let i = 0; i < pixels.length; i++) {
    const p = pixels[i];
    if (p !== key) out[i] = 0xff000000 | ((p & 0xff) << 16) | (p & 0xff00) | ((p >> 16) & 0xff);
  }
  return out.buffer;
}

/**
 * `span` tiles square from (x, z), its south-west corner, at `zoom` pixels a
 * tile, as client pixels, `blank` where nothing is drawn: the client's 0,
 * black, on the pane's black ground, unless asked for another.
 */
export function drawTilePixels(view: View, x: number, z: number, span: number, zoom: number, blank = 0): Int32Array {
  const size = span * zoom;
  const out = new Int32Array(size * size);
  if (blank !== 0) out.fill(blank);
  // Icons and scenery hang over their tile, so more is drawn than is kept.
  const margin = Math.ceil(10 / zoom) + 1;
  const left = x - view.mapOriginX;
  const top = view.mapOriginZ + view.mapHeight - z - span;
  const from = [Math.max(0, left - margin), Math.max(0, top - margin)];
  const to = [Math.min(view.mapWidth, left + span + margin), Math.min(view.mapHeight, top + span + margin)];
  const [w, h] = [(to[0] - from[0]) * zoom, (to[1] - from[1]) * zoom];
  if (w > 0 && h > 0) {
    const pixels = new Int32Array(w * h);
    if (blank !== 0) pixels.fill(blank);
    Pix2D.setPixels(pixels, w, h);
    // Far out, 15-pixel symbols would hide the land they mark.
    const symbols = view.locMapfunction;
    if (zoom < 3) view.locMapfunction = new Array(view.mapWidth).fill(view.blankColumn);
    view.renderWorldMap(from[0], from[1], to[0], to[1], 0, 0, w, h);
    view.locMapfunction = symbols;
    const [dx, dy] = [(from[0] - left) * zoom, (from[1] - top) * zoom];
    for (let y = Math.max(0, dy); y < Math.min(size, dy + h); y++) {
      const a = Math.max(0, dx);
      const b = Math.min(size, dx + w);
      if (b > a) out.set(pixels.subarray((y - dy) * w + a - dx, (y - dy) * w + b - dx), y * size + a);
    }
  }
  return out;
}

export function drawTile(view: View, x: number, z: number, span: number, zoom: number): Drawn {
  const size = span * zoom;
  return { width: size, height: size, pixels: toBytes(drawTilePixels(view, x, z, span, zoom), -1) };
}

export const CLEAR = 0xff00ff;

/**
 * The sheet's labels in the client's lettering for a zoom, each on its own,
 * as client pixels with `CLEAR` where there is no letter. `(dx, dy)` is where
 * the picture's corner goes from the label's own point.
 */
export function drawLabelPixels(view: View, zoom: number) {
  // The client letters at 3, 4, 6 and 8; nearer uses 8's, further 3's.
  const row = zoom <= 3 ? 0 : zoom === 4 ? 1 : zoom === 6 ? 2 : 3;
  const fonts = [
    [view.f11, view.f12, view.f14, view.f17],
    [view.f14, view.f17, view.f19, view.f22],
    [view.f19, view.f22, view.f26, view.f30],
  ];
  const labels = [];
  for (let i = 0; i < view.mapLabelCount; i++) {
    const size = view.mapLabelSize[i];
    const x = view.mapLabelX[i];
    const z = view.mapLabelY[i];
    if (x < view.mapOriginX || x >= view.mapOriginX + view.mapWidth || z < view.mapOriginZ || z >= view.mapOriginZ + view.mapHeight) continue;
    if ((zoom <= 1 && size < 2) || (zoom === 2 && size < 1)) continue;
    const font = fonts[size]?.[row];
    if (!font) continue;
    const lines = view.mapLabel[i].split("/");
    const width = Math.max(...lines.map((line: string) => font.stringWid(line))) + 4;
    const line = font.getHeight();
    const height = line * (lines.length + 1) + 4;
    const pixels = new Int32Array(width * height).fill(CLEAR);
    Pix2D.setPixels(pixels, width, height);
    lines.forEach((text: string, n: number) => font.centreString(text, width >> 1, line * (n + 1), size === 2 ? 0xffaa00 : 0xffffff, true));
    const rise = -((line * (lines.length - 1)) >> 1) + (font.getYOffset() >> 1);
    labels.push({ x, z, size, dx: -(width >> 1), dy: rise - line, width, height, pixels });
  }
  return labels;
}

export function drawLabels(view: View, zoom: number): DrawnLabel[] {
  return drawLabelPixels(view, zoom).map((l) => ({ ...l, pixels: toBytes(l.pixels, CLEAR) }));
}

type Sprite = { owi: number; ohi: number; plotSprite(x: number, y: number): void };

/** A map key symbol, 15 pixels square, as client pixels with `CLEAR` round it. */
export function symbolPixels(sprite: Sprite): Int32Array {
  const pixels = new Int32Array(15 * 15).fill(CLEAR);
  Pix2D.setPixels(pixels, 15, 15);
  sprite.plotSprite(0, 0);
  return pixels;
}

export function drawSymbol(sprite: Sprite): Drawn {
  return { width: 15, height: 15, pixels: toBytes(symbolPixels(sprite), CLEAR) };
}

/** What the pane asks the worker for first: each sheet's key, symbols, places and place names. */
export function sheetInfo<T>(view: View, symbol: (sprite: Sprite) => T) {
  const places = [];
  for (let i = 0; i < view.activeMapFunctionCount; i++) {
    places.push({ symbol: view.activeMapFunctions[i] as number, x: view.mapOriginX + view.activeMapFunctionX[i], z: view.mapOriginZ + view.mapHeight - 1 - view.activeMapFunctionZ[i] });
  }
  const labels = [];
  for (let i = 0; i < view.mapLabelCount; i++) labels.push({ name: (view.mapLabel[i] as string).replaceAll("/", " "), x: view.mapLabelX[i] as number, z: view.mapLabelY[i] as number, size: view.mapLabelSize[i] as number });
  return { names: view.keyNames as string[], symbols: (view.mapfunction as Sprite[]).map(symbol), places, labels };
}

export { spanAt } from "../../lib/map/areas";
