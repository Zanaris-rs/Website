/**
 * The world map's tiles, drawn by the game client's own `MapView`.
 *
 * Bundled by `bundle.mjs` from the Client-TS checkout into
 * `public/js/worldmap-tiles.js`, a worker. A page asks for an area, then for
 * tiles of it at any whole number of pixels to the game tile; it gets back
 * what `renderWorldMap` draws, the same routine the applet uses.
 * `components/play/map/tiles.ts` is the page's end and holds the types.
 */

// Resolved by bundle.mjs to the client's source.
// @ts-expect-error -- not a module this project's tsc can see
import { MapView } from "client:MapView";
// @ts-expect-error -- as above
import Pix2D from "client:Pix2D";
// @ts-expect-error -- as above
import JagFile from "client:JagFile";

type Area = { x: number; z: number; w: number; h: number };
type Drawn = { width: number; height: number; pixels: ArrayBuffer };

/** Map squares: `reloadMain`, `reloadDungeon` and `reloadExtra`. */
const AREAS: Area[] = [
  { x: 32, z: 41, w: 25, h: 22 },
  { x: 32, z: 141, w: 25, h: 22 },
  { x: 28, z: 63, w: 21, h: 17 },
];

// The page letters the map itself, over the tiles: left on, the renderer puts
// its own 4-pixel lettering into every tile, whatever zoom it is drawn at.
MapView.shouldDrawLabels = false;

let jag: Promise<unknown> | null = null;
const views = new Map<number, Promise<InstanceType<typeof MapView>>>();

async function open(index: number) {
  jag ??= fetch("/worldmap.jag").then(async (response) => {
    if (!response.ok) throw new Error(`worldmap.jag: HTTP ${response.status}`);
    return new JagFile(new Uint8Array(await response.arrayBuffer()));
  });
  const data = await jag;
  const area = AREAS[index];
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

function areaView(index: number) {
  let view = views.get(index);
  if (!view) {
    view = open(index).catch((error) => {
      // A dropped download is asked for again, not remembered.
      views.delete(index);
      jag = null;
      throw error;
    });
    views.set(index, view);
  }
  return view;
}

/** The client's 0xRRGGBB to a canvas's bytes; `key` is left clear. */
function toBytes(pixels: Int32Array, key: number): ArrayBuffer {
  const out = new Uint32Array(pixels.length);
  for (let i = 0; i < pixels.length; i++) {
    const p = pixels[i];
    if (p !== key) out[i] = 0xff000000 | ((p & 0xff) << 16) | (p & 0xff00) | ((p >> 16) & 0xff);
  }
  return out.buffer;
}

/** `span` tiles square from (x, z), its south-west corner, at `zoom` pixels a tile. */
function drawTile(view: InstanceType<typeof MapView>, x: number, z: number, span: number, zoom: number): Drawn {
  const size = span * zoom;
  const out = new Int32Array(size * size);
  // Icons and scenery hang over their tile, so more is drawn than is kept.
  const margin = Math.ceil(10 / zoom) + 1;
  const left = x - view.mapOriginX;
  const top = view.mapOriginZ + view.mapHeight - z - span;
  const from = [Math.max(0, left - margin), Math.max(0, top - margin)];
  const to = [Math.min(view.mapWidth, left + span + margin), Math.min(view.mapHeight, top + span + margin)];
  const [w, h] = [(to[0] - from[0]) * zoom, (to[1] - from[1]) * zoom];
  if (w > 0 && h > 0) {
    const pixels = new Int32Array(w * h);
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
  return { width: size, height: size, pixels: toBytes(out, -1) };
}

const CLEAR = 0xff00ff;

/** The area's labels in the client's lettering for a zoom, each on its own. */
function drawLabels(view: InstanceType<typeof MapView>, zoom: number) {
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
    // Where the picture's corner goes, from the label's own point.
    const rise = -((line * (lines.length - 1)) >> 1) + (font.getYOffset() >> 1);
    labels.push({ x, z, size, dx: -(width >> 1), dy: rise - line, width, height, pixels: toBytes(pixels, CLEAR) });
  }
  return labels;
}

function drawSymbol(sprite: { owi: number; ohi: number; plotSprite(x: number, y: number): void }): Drawn {
  const pixels = new Int32Array(15 * 15).fill(CLEAR);
  Pix2D.setPixels(pixels, 15, 15);
  sprite.plotSprite(0, 0);
  return { width: 15, height: 15, pixels: toBytes(pixels, CLEAR) };
}

let queue = Promise.resolve();
/** Tiles the page no longer wants, by id: a fast zoom asks for many it scrolls past. */
const dropped = new Set<number>();

self.onmessage = (event: MessageEvent) => {
  const ask = event.data;
  if (ask.kind === "drop") {
    for (const id of ask.ids) dropped.add(id);
    return;
  }
  // One at a time, and each its own turn, so a drop is heard between tiles.
  queue = queue.then(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (dropped.delete(ask.id)) return;
    try {
      const view = await areaView(ask.area);
      const buffers: ArrayBuffer[] = [];
      let result: unknown;
      if (ask.kind === "tile") {
        const tile = drawTile(view, ask.x, ask.z, ask.span, ask.zoom);
        buffers.push(tile.pixels);
        result = tile;
      } else if (ask.kind === "labels") {
        const labels = drawLabels(view, ask.zoom);
        buffers.push(...labels.map((l) => l.pixels));
        result = labels;
      } else {
        const symbols = view.mapfunction.map(drawSymbol);
        buffers.push(...symbols.map((s: Drawn) => s.pixels));
        const places = [];
        for (let i = 0; i < view.activeMapFunctionCount; i++) {
          places.push({ symbol: view.activeMapFunctions[i], x: view.mapOriginX + view.activeMapFunctionX[i], z: view.mapOriginZ + view.mapHeight - 1 - view.activeMapFunctionZ[i] });
        }
        const labels = [];
        for (let i = 0; i < view.mapLabelCount; i++) labels.push({ name: view.mapLabel[i].replaceAll("/", " "), x: view.mapLabelX[i], z: view.mapLabelY[i], size: view.mapLabelSize[i] });
        result = { names: view.keyNames, symbols, places, labels };
      }
      (self as unknown as Worker).postMessage({ id: ask.id, result }, buffers);
    } catch (error) {
      (self as unknown as Worker).postMessage({ id: ask.id, error: error instanceof Error ? error.message : "unknown" });
    }
  });
};
