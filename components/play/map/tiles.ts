/**
 * The page's end of the map's tile worker (`scripts/worldmap/worker.ts`,
 * bundled to `public/js/worldmap-tiles.js`): one worker for every map pane,
 * with the pictures it has drawn kept for a while.
 */

type Raw = { width: number; height: number; pixels: ArrayBuffer };
export type MapLabel = { x: number; z: number; size: number; dx: number; dy: number; picture: HTMLCanvasElement };
export type MapInfo = {
  /** What each symbol means, in the map key's words. */
  names: string[];
  places: { symbol: number; x: number; z: number }[];
  labels: { name: string; x: number; z: number; size: number }[];
  /** Each symbol's own picture, and the same as an address for an `<img>`. */
  symbols: { picture: HTMLCanvasElement; src: string }[];
};

type Waiting = { done: (result: unknown) => void; failed: (error: Error) => void };

/** About 40 MB of tiles at most. */
const KEPT = 180;

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, Waiting>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

function ask<T>(message: Record<string, unknown>): { id: number; result: Promise<T> } {
  if (worker === null) {
    worker = new Worker("/js/worldmap-tiles.js");
    worker.onmessage = (event: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const { id, result, error } = event.data;
      const w = waiting.get(id);
      waiting.delete(id);
      if (error !== undefined) w?.failed(new Error(error));
      else w?.done(result);
    };
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
      const all = [...waiting.values()];
      waiting.clear();
      all.forEach((w) => w.failed(new Error("the map worker stopped")));
    };
  }
  const id = nextId++;
  const result = new Promise<T>((done, failed) => waiting.set(id, { done: done as Waiting["done"], failed }));
  worker.postMessage({ id, ...message });
  return { id, result };
}

function picture({ width, height, pixels }: Raw): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
  return canvas;
}

/** Tiles of the game to a side of one picture. */
export const spanAt = (zoom: number) => (zoom >= 8 ? 32 : zoom >= 4 ? 64 : zoom >= 2 ? 128 : 256);

const tiles = new Map<string, HTMLCanvasElement>();
const asked = new Map<string, number>();
let failures = 0;

export const hasFailed = () => failures > 2;

export function onTiles(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A picture if it is drawn; otherwise null, and it is asked for unless `cachedOnly`. */
export function tile(area: number, zoom: number, x: number, z: number, cachedOnly = false): HTMLCanvasElement | null {
  const key = `${area}/${zoom}/${x}/${z}`;
  const drawn = tiles.get(key);
  if (drawn) {
    // Newest last, so the oldest goes first.
    tiles.delete(key);
    tiles.set(key, drawn);
    return drawn;
  }
  if (cachedOnly || asked.has(key) || hasFailed()) return null;
  const { id, result } = ask<Raw>({ kind: "tile", area, x, z, span: spanAt(zoom), zoom });
  asked.set(key, id);
  result.then(
    (raw) => {
      failures = 0;
      asked.delete(key);
      tiles.set(key, picture(raw));
      for (const old of tiles.keys()) {
        if (tiles.size <= KEPT) break;
        tiles.delete(old);
      }
      changed();
    },
    () => {
      failures++;
      asked.delete(key);
      changed();
    },
  );
  return null;
}

/** Calls off tiles asked for at other zooms: a fast zoom passes through several. */
export function onlyZoom(zoom: number) {
  const ids: number[] = [];
  for (const [key, id] of asked) {
    if (Number(key.split("/")[1]) === zoom) continue;
    ids.push(id);
    asked.delete(key);
    waiting.delete(id);
  }
  if (ids.length > 0) worker?.postMessage({ kind: "drop", ids });
}

export function retry() {
  failures = 0;
  changed();
}

const labels = new Map<string, MapLabel[] | null>();

export function labelsAt(area: number, zoom: number): MapLabel[] | null {
  const key = `${area}/${zoom}`;
  const got = labels.get(key);
  if (got !== undefined) return got;
  labels.set(key, null);
  ask<(Omit<MapLabel, "picture"> & Raw)[]>({ kind: "labels", area, zoom }).result.then(
    (list) => {
      labels.set(key, list.map((l) => ({ x: l.x, z: l.z, size: l.size, dx: l.dx, dy: l.dy, picture: picture(l) })));
      changed();
    },
    () => labels.delete(key),
  );
  return null;
}

let info: Promise<MapInfo[]> | null = null;

/** The key and the place names of all three sheets. */
export function mapInfo(): Promise<MapInfo[]> {
  info ??= Promise.all([0, 1, 2].map((area) => ask<Omit<MapInfo, "symbols"> & { symbols: Raw[] }>({ kind: "info", area }).result))
    .then((sheets) =>
      sheets.map((sheet) => ({
        ...sheet,
        symbols: sheet.symbols.map((raw) => {
          const drawn = picture(raw);
          return { picture: drawn, src: drawn.toDataURL() };
        }),
      })),
    )
    .catch((error) => {
    info = null;
    throw error;
  });
  return info;
}
