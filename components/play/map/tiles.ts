import { spanAt } from "@/lib/map/areas";
import { tileBase } from "@/lib/map/tile-host";

/**
 * Where the map pane's pictures come from, kept for a while once had.
 *
 * First choice is the tiles drawn ahead of time and published on the tile
 * host (`lib/map/tile-host.ts`, drawn by `scripts/worldmap/pane-tiles.ts`):
 * the same pixels, with nothing to download first and nothing to draw here.
 * With none published, or the host out of reach, the pane draws its own in a
 * worker (`scripts/worldmap/worker.ts`, bundled to `public/js/worldmap-tiles.js`),
 * from the map data it downloads, as it always did.
 */

type Raw = { width: number; height: number; pixels: ArrayBuffer };
export type Picture = HTMLCanvasElement | HTMLImageElement;
export type MapLabel = { x: number; z: number; size: number; dx: number; dy: number; picture: Picture };
export type MapInfo = {
  /** What each symbol means, in the map key's words. */
  names: string[];
  places: { symbol: number; x: number; z: number }[];
  labels: { name: string; x: number; z: number; size: number }[];
  /** Each symbol's own picture, and the same as an address for an `<img>`. */
  symbols: { picture: Picture; src: string }[];
};

/* --- the tile host ---------------------------------------------------- */

const BASE = tileBase();
/** Pictures the host failed to give before it gave any; past a few, the worker draws instead. */
let hostMisses = 0;
let hostGave = false;
const hostOn = () => BASE !== null && (hostGave || hostMisses < 3);

function image(src: string): Promise<HTMLImageElement> {
  return new Promise((done, failed) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => done(img);
    img.onerror = () => failed(new Error(`could not load ${src}`));
    img.src = src;
  });
}

async function fromHost<T>(file: string): Promise<T> {
  const response = await fetch(`${BASE}/${file}`);
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

const hostWorked = () => {
  hostGave = true;
  hostMisses = 0;
};
const hostMissed = () => {
  if (!hostGave) hostMisses++;
};

/* --- the worker ------------------------------------------------------- */

type Waiting = { done: (result: unknown) => void; failed: (error: Error) => void };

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

/* --- tiles ------------------------------------------------------------ */

/** About 40 MB of tiles at most. */
const KEPT = 180;

const tiles = new Map<string, Picture>();
/** What each tile still being fetched or drawn is waiting on: a worker job's id, or the picture loading. */
const asked = new Map<string, number | HTMLImageElement>();
let failures = 0;

export const hasFailed = () => failures > 2;

export function onTiles(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function keep(key: string, got: Picture) {
  failures = 0;
  asked.delete(key);
  tiles.set(key, got);
  for (const old of tiles.keys()) {
    if (tiles.size <= KEPT) break;
    tiles.delete(old);
  }
  changed();
}

function lost(key: string) {
  failures++;
  asked.delete(key);
  changed();
}

/** A picture if it is had; otherwise null, and it is asked for unless `cachedOnly`. */
export function tile(area: number, zoom: number, x: number, z: number, cachedOnly = false): Picture | null {
  const key = `${area}/${zoom}/${x}/${z}`;
  const had = tiles.get(key);
  if (had) {
    // Newest last, so the oldest goes first.
    tiles.delete(key);
    tiles.set(key, had);
    return had;
  }
  if (cachedOnly || asked.has(key) || hasFailed()) return null;
  if (hostOn()) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      if (asked.get(key) !== img) return;
      hostWorked();
      keep(key, img);
    };
    img.onerror = () => {
      if (asked.get(key) !== img) return;
      asked.delete(key);
      // A host that has given tiles and now gives none is a failure like the
      // worker's; one that never has is given a few tries, then left for the worker.
      if (hostGave) failures++;
      else hostMissed();
      changed();
    };
    img.src = `${BASE}/t/${area}/${zoom}/${x}_${z}.png`;
    asked.set(key, img);
    return null;
  }
  const { id, result } = ask<Raw>({ kind: "tile", area, x, z, span: spanAt(zoom), zoom });
  asked.set(key, id);
  result.then(
    (raw) => keep(key, picture(raw)),
    () => lost(key),
  );
  return null;
}

/** Calls off tiles asked for at other zooms: a fast zoom passes through several. */
export function onlyZoom(zoom: number) {
  const ids: number[] = [];
  for (const [key, job] of asked) {
    if (Number(key.split("/")[1]) === zoom) continue;
    asked.delete(key);
    if (typeof job === "number") {
      ids.push(job);
      waiting.delete(job);
    } else {
      job.src = "";
    }
  }
  if (ids.length > 0) worker?.postMessage({ kind: "drop", ids });
}

export function retry() {
  failures = 0;
  changed();
}

/* --- place names ------------------------------------------------------ */

const labels = new Map<string, MapLabel[] | null>();

type HostLabel = Omit<MapLabel, "picture"> & { png: string };

export function labelsAt(area: number, zoom: number): MapLabel[] | null {
  const key = `${area}/${zoom}`;
  const got = labels.get(key);
  if (got !== undefined) return got;
  labels.set(key, null);
  const drawn: Promise<MapLabel[]> = hostOn()
    ? fromHost<HostLabel[]>(`labels/${area}/${zoom}.json`).then((list) => Promise.all(list.map(async ({ png, ...l }) => ({ ...l, picture: await image(png) }))))
    : ask<(Omit<MapLabel, "picture"> & Raw)[]>({ kind: "labels", area, zoom }).result.then((list) => list.map((l) => ({ x: l.x, z: l.z, size: l.size, dx: l.dx, dy: l.dy, picture: picture(l) })));
  drawn.then(
    (list) => {
      labels.set(key, list);
      changed();
    },
    () => {
      labels.delete(key);
      hostMissed();
    },
  );
  return null;
}

/* --- the key ---------------------------------------------------------- */

let info: Promise<MapInfo[]> | null = null;

type HostInfo = Omit<MapInfo, "symbols"> & { symbols: string[] };

async function infoFromHost(): Promise<MapInfo[]> {
  const sheets = await fromHost<HostInfo[]>("info.json");
  hostWorked();
  return Promise.all(sheets.map(async (sheet) => ({ ...sheet, symbols: await Promise.all(sheet.symbols.map(async (src) => ({ picture: await image(src), src }))) })));
}

async function infoFromWorker(): Promise<MapInfo[]> {
  const sheets = await Promise.all([0, 1, 2].map((area) => ask<Omit<MapInfo, "symbols"> & { symbols: Raw[] }>({ kind: "info", area }).result));
  return sheets.map((sheet) => ({
    ...sheet,
    symbols: sheet.symbols.map((raw) => {
      const drawn = picture(raw);
      return { picture: drawn, src: drawn.toDataURL() };
    }),
  }));
}

/** The key and the place names of all three sheets. */
export function mapInfo(): Promise<MapInfo[]> {
  info ??= (hostOn()
    ? infoFromHost().catch(() => {
        // Out of reach, or not this version: the worker for everything from here.
        hostMisses = 3;
        return infoFromWorker();
      })
    : infoFromWorker()
  ).catch((error) => {
    info = null;
    throw error;
  });
  return info;
}
