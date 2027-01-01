/**
 * The deep-zoom world map's tiles: every sheet of the map, drawn by the
 * client's own `MapView` (`draw.ts`), cut into 256-pixel PNGs for Leaflet.
 *
 *   <out>/<version>/<sheet>/<z>/<x>/<y>.png
 *   <out>/<version>/meta.json
 *
 * At zoom `z` a game tile is 2^z pixels. 0 to 4 (1 to 16 pixels) are drawn
 * and lettered as the map pane draws them; -1 to -3 are 0 halved, unlettered.
 * Tile (0, 0) is a sheet's north-west corner. A tile with nothing on it is
 * not written: Leaflet shows nothing for it either way.
 *
 * `version` is a hash of the map data and of this renderer (client included),
 * so the same inputs always make the same keys and a change makes new ones:
 * everything under a version is immutable once uploaded.
 *
 * Bundled by `bundle.mjs` to `.cache/worldmap-pyramid.js` and run under bun by
 * `scripts/map-tiles.sh`:  bun .cache/worldmap-pyramid.js <worldmap.jag> <out>
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// @ts-expect-error -- resolved by bundle.mjs to the client's source
import JagFile from "client:JagFile";

import { AREAS } from "../../lib/map/areas";
import { MAP_SHEETS, MAX_NATIVE_ZOOM, MIN_ZOOM, TILE, type TileMeta } from "../../lib/map/deep-zoom";
import { encodePng } from "../game-icons/png";
import { CLEAR, drawLabelPixels, drawTilePixels, openSheet, type View } from "./draw";

const [jagPath, outDir] = process.argv.slice(2);
if (!jagPath || !outDir) {
  console.error("usage: bun .cache/worldmap-pyramid.js <worldmap.jag> <out dir>");
  process.exit(1);
}

const jagBytes = readFileSync(jagPath);
const version = createHash("sha256").update(jagBytes).update(readFileSync(fileURLToPath(import.meta.url))).digest("hex").slice(0, 12);
const root = path.join(outDir, version);
const jag = new JagFile(new Uint8Array(jagBytes));

let written = 0;
let bytes = 0;
function write(sheet: string, z: number, x: number, y: number, pixels: Int32Array) {
  if (pixels.every((p) => p === -1)) return;
  const dir = path.join(root, sheet, String(z), String(x));
  mkdirSync(dir, { recursive: true });
  const png = encodePng(pixels, TILE, TILE, -1);
  writeFileSync(path.join(dir, `${y}.png`), png);
  written++;
  bytes += png.length;
}

type Label = ReturnType<typeof drawLabelPixels>[number];

/** Letters over a tile whose north-west corner is game (x0, zTop). */
function letter(pixels: Int32Array, labels: Label[], x0: number, zTop: number, zoom: number) {
  for (const l of labels) {
    const left = Math.round((l.x - x0) * zoom) + l.dx;
    const top = Math.round((zTop - l.z) * zoom) + l.dy;
    if (left >= TILE || top >= TILE || left + l.width <= 0 || top + l.height <= 0) continue;
    for (let y = Math.max(0, -top); y < Math.min(l.height, TILE - top); y++) {
      for (let x = Math.max(0, -left); x < Math.min(l.width, TILE - left); x++) {
        const p = l.pixels[y * l.width + x];
        if (p !== CLEAR) pixels[(top + y) * TILE + left + x] = p;
      }
    }
  }
}

/** Half size: each pixel the mean of the drawn ones of four, or clear. */
function halve(src: Int32Array, w: number, h: number): { pixels: Int32Array; w: number; h: number } {
  const [hw, hh] = [Math.ceil(w / 2), Math.ceil(h / 2)];
  const out = new Int32Array(hw * hh).fill(-1);
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < hw; x++) {
      let [r, g, b, n] = [0, 0, 0, 0];
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const sx = 2 * x + dx;
          const sy = 2 * y + dy;
          if (sx >= w || sy >= h) continue;
          const p = src[sy * w + sx];
          if (p === -1) continue;
          r += (p >> 16) & 0xff;
          g += (p >> 8) & 0xff;
          b += p & 0xff;
          n++;
        }
      }
      if (n > 0) out[y * hw + x] = (Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n);
    }
  }
  return { pixels: out, w: hw, h: hh };
}

/** A whole picture of a sheet, cut into tiles. */
function cut(sheet: string, z: number, image: Int32Array, w: number, h: number) {
  for (let ty = 0; ty * TILE < h; ty++) {
    for (let tx = 0; tx * TILE < w; tx++) {
      const tile = new Int32Array(TILE * TILE).fill(-1);
      for (let y = 0; y < TILE && ty * TILE + y < h; y++) {
        const from = (ty * TILE + y) * w + tx * TILE;
        tile.set(image.subarray(from, from + Math.min(TILE, w - tx * TILE)), y * TILE);
      }
      write(sheet, z, tx, ty, tile);
    }
  }
}

const started = Date.now();
for (let index = 0; index < AREAS.length; index++) {
  const area = AREAS[index];
  const sheet = MAP_SHEETS[index];
  const view: View = await openSheet(jag, index);
  const zTopOf = area.z + area.h;
  // Zoom 0's picture of the whole sheet, before lettering, for the halves.
  const whole = new Int32Array(area.w * area.h).fill(-1);
  for (let z = 0; z <= MAX_NATIVE_ZOOM; z++) {
    const zoom = 2 ** z;
    const span = TILE / zoom;
    const labels = drawLabelPixels(view, zoom);
    for (let ty = 0; ty * span < area.h; ty++) {
      for (let tx = 0; tx * span < area.w; tx++) {
        const x0 = area.x + tx * span;
        const zTop = zTopOf - ty * span;
        const pixels = drawTilePixels(view, x0, zTop - span, span, zoom, -1);
        if (z === 0) {
          for (let y = 0; y < TILE && ty * TILE + y < area.h; y++) {
            const row = pixels.subarray(y * TILE, y * TILE + Math.min(TILE, area.w - tx * TILE));
            whole.set(row, (ty * TILE + y) * area.w + tx * TILE);
          }
        }
        letter(pixels, labels, x0, zTop, zoom);
        write(sheet, z, tx, ty, pixels);
      }
    }
    console.log(`${sheet.padEnd(11)} z${z}  ${written} tiles so far`);
  }
  let image: { pixels: Int32Array; w: number; h: number } = { pixels: whole, w: area.w, h: area.h };
  for (let z = -1; z >= MIN_ZOOM; z--) {
    image = halve(image.pixels, image.w, image.h);
    cut(sheet, z, image.pixels, image.w, image.h);
  }
  console.log(`${sheet.padEnd(11)} done  ${written} tiles so far`);
}

const meta: TileMeta = { version, tiles: written, bytes };
writeFileSync(path.join(root, "meta.json"), `${JSON.stringify(meta)}\n`);
console.log(`wrote    ${written} tiles, ${(bytes / 1e6).toFixed(1)} MB, version ${version}, in ${((Date.now() - started) / 1000).toFixed(0)} s`);
console.log(`VERSION=${version}`);
