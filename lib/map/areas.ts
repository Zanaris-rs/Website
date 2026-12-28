/** The world map's three sheets (the client's `reloadMain`, `reloadDungeon`, `reloadExtra`) and its address. Pure. */

export type Area = { name: string; x: number; z: number; w: number; h: number; home: readonly [number, number] };

export const AREAS: readonly Area[] = [
  { name: "Surface", x: 2048, z: 2624, w: 1600, h: 1408, home: [3222, 3218] },
  { name: "Underground", x: 2048, z: 9024, w: 1600, h: 1408, home: [3096, 9868] },
  { name: "Elsewhere", x: 1792, z: 4032, w: 1344, h: 1088, home: [2400, 4450] },
];

/** The sheet a tile is on, or -1. */
export function areaOf(x: number, z: number): number {
  return AREAS.findIndex((a) => x >= a.x && x < a.x + a.w && z >= a.z && z < a.z + a.h);
}

/** Pixels to a game tile. */
export const ZOOMS = [1, 2, 3, 4, 6, 8, 12, 16] as const;
export const HOME_ZOOM = 4;

export type Spot = { x: number; z: number; level: number };
export type MapQuery = {
  at: { x: number; z: number; zoom: number } | null;
  /** What the ground items are narrowed to, "" for all of them, or null for none. */
  items: string | null;
  /** The kinds of place ringed, by name. */
  mark: readonly string[];
  from: Spot | null;
  to: Spot | null;
  /** What the route does without: "run", "members", "spells", "jewellery". */
  off: readonly string[];
  avoid: readonly string[];
};

export const MAP_KEYS = ["at", "items", "mark", "from", "to", "off", "avoid"] as const;
export const OFF = ["run", "members", "spells", "jewellery"] as const;

function numbers(text: string | null, count: number): number[] | null {
  if (!text || !/^\d{1,5}(\.\d{1,5})*$/.test(text)) return null;
  const parts = text.split(".").map(Number);
  return parts.length === count ? parts : null;
}

function spot(text: string | null): Spot | null {
  const n = numbers(text, 3);
  return n && n[2] <= 3 ? { x: n[0], z: n[1], level: n[2] } : null;
}

export function parseMap(params: URLSearchParams): MapQuery {
  const at = numbers(params.get("at"), 3);
  const items = params.get("items") ?? "";
  const names = (key: string) => (params.get(key) ?? "").split("_").map((a) => a.trim().slice(0, 60)).filter(Boolean).slice(0, 30);
  return {
    at: at && areaOf(at[0], at[1]) >= 0 && (ZOOMS as readonly number[]).includes(at[2]) ? { x: at[0], z: at[1], zoom: at[2] } : null,
    items: items === "-" ? null : items.trim().slice(0, 60),
    mark: names("mark"),
    from: spot(params.get("from")),
    to: spot(params.get("to")),
    off: OFF.filter((o) => (params.get("off") ?? "").split(".").includes(o)),
    avoid: names("avoid"),
  };
}

export function mapHref(q: Partial<MapQuery>): string {
  const params = new URLSearchParams();
  if (q.at) params.set("at", `${q.at.x}.${q.at.z}.${q.at.zoom}`);
  if (q.items === null) params.set("items", "-");
  else if (q.items) params.set("items", q.items);
  if (q.mark?.length) params.set("mark", q.mark.join("_"));
  if (q.from) params.set("from", `${q.from.x}.${q.from.z}.${q.from.level}`);
  if (q.to) params.set("to", `${q.to.x}.${q.to.z}.${q.to.level}`);
  if (q.off?.length) params.set("off", q.off.join("."));
  if (q.avoid?.length) params.set("avoid", q.avoid.join("_"));
  const text = params.toString();
  return text ? `/worldmap?${text}` : "/worldmap";
}

/** The map, at a ground spawn, with only items of that name on it. */
export function spawnHref(spawn: { x: number; z: number }, name: string): string {
  return mapHref({ at: { x: spawn.x, z: spawn.z, zoom: 8 }, items: name });
}

export type Camera = { x: number; z: number; zoom: number };

/** Where a point of the world is drawn, in a view `w` by `h` centred on the camera. */
export function toScreen(c: Camera, w: number, h: number, x: number, z: number): [number, number] {
  return [Math.round((x - c.x) * c.zoom + w / 2), Math.round((c.z - z) * c.zoom + h / 2)];
}

/** The world under a point of the view; a tile's own numbers are these rounded down. */
export function toWorld(c: Camera, w: number, h: number, px: number, py: number): [number, number] {
  return [c.x + (px - w / 2) / c.zoom, c.z - (py - h / 2) / c.zoom];
}

/** `zoom` with the world under (px, py) staying where it is, kept on its sheet. */
export function zoomAbout(c: Camera, w: number, h: number, zoom: number, px: number, py: number): Camera {
  const [x, z] = toWorld(c, w, h, px, py);
  return { x: x - (px - w / 2) / zoom, z: z + (py - h / 2) / zoom, zoom };
}

export function keepOn(area: number, c: Camera): Camera {
  const a = AREAS[area];
  return { x: Math.min(a.x + a.w, Math.max(a.x, c.x)), z: Math.min(a.z + a.h, Math.max(a.z, c.z)), zoom: c.zoom };
}
