/**
 * The map pane's tiles, drawn ahead of time: every picture the pane would
 * otherwise ask its worker for (`worker.ts`), drawn by the same code
 * (`draw.ts`, the game client's own `MapView`), so the pane shows the same
 * pixels without downloading the map data or drawing anything itself.
 *
 *   <out>/<version>/t/<sheet>/<zoom>/<x>_<z>.png    land and symbols, one
 *                                                   picture of spanAt(zoom)
 *                                                   game tiles square, (x, z)
 *                                                   its south-west corner
 *   <out>/<version>/labels/<sheet>/<zoom>.json      the place names, lettered
 *   <out>/<version>/info.json                       each sheet's key, symbols,
 *                                                   places and place names
 *   <out>/<version>/meta.json                       written last: a version
 *                                                   with it is complete
 *
 * The sheets are AREAS' order (0 surface, 1 underground, 2 elsewhere) and the
 * zooms are the pane's (ZOOMS, pixels to a game tile). Pictures are PNG data
 * URLs inside the JSON, as they are small.
 *
 * `version` is a hash of the map data and this renderer (client included), so
 * the same inputs always make the same keys, and a change makes new ones.
 *
 * Bundled by `bundle.mjs` to `.cache/worldmap-pane-tiles.js` and run under bun
 * by `scripts/map-tiles.sh`:  bun .cache/worldmap-pane-tiles.js <jag> <out>
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// @ts-expect-error -- resolved by bundle.mjs to the client's source
import JagFile from "client:JagFile";

import { AREAS, ZOOMS } from "../../lib/map/areas";
import type { TileMeta } from "../../lib/map/tile-host";
import { encodePng } from "../game-icons/png";
import { CLEAR, drawLabelPixels, drawTilePixels, openSheet, sheetInfo, spanAt, symbolPixels, type View } from "./draw";

const [jagPath, outDir] = process.argv.slice(2);
if (!jagPath || !outDir) {
  console.error("usage: bun .cache/worldmap-pane-tiles.js <worldmap.jag> <out dir>");
  process.exit(1);
}

const jagBytes = readFileSync(jagPath);
const version = createHash("sha256").update(jagBytes).update(readFileSync(fileURLToPath(import.meta.url))).digest("hex").slice(0, 12);
const root = path.join(outDir, version);
const jag = new JagFile(new Uint8Array(jagBytes));

let written = 0;
let bytes = 0;
function write(file: string, data: Buffer | string) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, data);
  written++;
  bytes += data.length;
}

const dataUrl = (pixels: Int32Array, w: number, h: number) => `data:image/png;base64,${encodePng(pixels, w, h, CLEAR).toString("base64")}`;

const started = Date.now();
const info = [];
for (let index = 0; index < AREAS.length; index++) {
  const area = AREAS[index];
  const view: View = await openSheet(jag, index);
  info.push(sheetInfo(view, (sprite) => dataUrl(symbolPixels(sprite), 15, 15)));
  for (const zoom of ZOOMS) {
    const span = spanAt(zoom);
    const size = span * zoom;
    const start = (n: number) => Math.floor(n / span) * span;
    // The pane's own walk over the sheet (MapView.drawLand).
    for (let x = start(area.x); x < area.x + area.w; x += span) {
      for (let z = start(area.z); z < area.z + area.h; z += span) {
        // Opaque, like the worker's: the pane draws on black.
        write(path.join(root, "t", String(index), String(zoom), `${x}_${z}.png`), encodePng(drawTilePixels(view, x, z, span, zoom), size, size, -1));
      }
    }
    const labels = drawLabelPixels(view, zoom).map(({ pixels, width, height, ...l }) => ({ ...l, png: dataUrl(pixels, width, height) }));
    write(path.join(root, "labels", String(index), `${zoom}.json`), JSON.stringify(labels));
    console.log(`sheet ${index}  zoom ${String(zoom).padStart(2)}  ${written} files so far`);
  }
}
write(path.join(root, "info.json"), JSON.stringify(info));

const meta: TileMeta = { version, files: written + 1, bytes };
writeFileSync(path.join(root, "meta.json"), `${JSON.stringify(meta)}\n`);
console.log(`wrote    ${written + 1} files, ${(bytes / 1e6).toFixed(1)} MB, version ${version}, in ${((Date.now() - started) / 1000).toFixed(0)} s`);
console.log(`VERSION=${version}`);
