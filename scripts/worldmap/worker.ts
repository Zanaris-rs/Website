/**
 * The world map's tiles, drawn by the game client's own `MapView`.
 *
 * Bundled by `bundle.mjs` from the Client-TS checkout into
 * `public/js/worldmap-tiles.js`, a worker. A page asks for an area, then for
 * tiles of it at any whole number of pixels to the game tile; it gets back
 * what `renderWorldMap` draws, the same routine the applet uses.
 * `components/play/map/tiles.ts` is the page's end and holds the types; the
 * drawing itself is `draw.ts`, shared with the deep-zoom pyramid.
 */

// @ts-expect-error -- resolved by bundle.mjs to the client's source
import JagFile from "client:JagFile";

import { drawLabels, drawSymbol, drawTile, openSheet, type Drawn, type View } from "./draw";

let jag: Promise<unknown> | null = null;
const views = new Map<number, Promise<View>>();

async function open(index: number) {
  jag ??= fetch("/worldmap.jag").then(async (response) => {
    if (!response.ok) throw new Error(`worldmap.jag: HTTP ${response.status}`);
    return new JagFile(new Uint8Array(await response.arrayBuffer()));
  });
  return openSheet(await jag, index);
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
