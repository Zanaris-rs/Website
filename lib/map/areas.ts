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

/** Tiles of the game to a side of one of the pane's pictures, at a zoom: 256 pixels, or 384 or 512 at the odd zooms. */
export const spanAt = (zoom: number) => (zoom >= 8 ? 32 : zoom >= 4 ? 64 : zoom >= 2 ? 128 : 256);

export type Spot = { x: number; z: number; level: number };
export type MapQuery = {
  at: { x: number; z: number; zoom: number } | null;
  /** What the ground items are narrowed to, "" for all of them, or null for none. */
  items: string | null;
  /** The kinds of place ringed, by name. */
  mark: readonly string[];
  /** The route's stops, in order: two or more make one. */
  stops: readonly Spot[];
  /** The player whose levels it goes by, or "" for the reader. */
  who: string;
  /** What the route does without: "run", "members", "spells", "jewellery"; or "levels", to take any level as met. */
  off: readonly string[];
  avoid: readonly string[];
  /** Everyone of these names marked where they stand (`lib/npcs`). */
  npc: readonly string[];
  /** A quest whose steps are shown, by id, and the one of them picked out (1 on; 0 for its start). */
  quest: string;
  step: number | null;
  /** Whether each quest's start is marked; on unless turned off. */
  quests: boolean;
  /** A spot a link points at, drawn as a pin. */
  pin: Spot | null;
};

export const MAP_KEYS = ["at", "items", "mark", "stops", "from", "to", "who", "off", "avoid", "npc", "quest", "step", "quests", "pin"] as const;
export const OFF = ["run", "members", "spells", "jewellery", "levels"] as const;
export const MAX_STOPS = 12;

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
  // Two ends were once all a route had, each under its own key.
  const stops = params.has("stops") ? params.get("stops")!.split("_") : [params.get("from"), params.get("to")];
  const who = params.get("who") ?? "";
  const names = (key: string) => (params.get(key) ?? "").split("_").map((a) => a.trim().slice(0, 60)).filter(Boolean).slice(0, 30);
  return {
    at: at && areaOf(at[0], at[1]) >= 0 && (ZOOMS as readonly number[]).includes(at[2]) ? { x: at[0], z: at[1], zoom: at[2] } : null,
    items: items === "-" ? null : items.trim().slice(0, 60),
    mark: names("mark"),
    stops: stops.flatMap((text) => spot(text) ?? []).slice(0, MAX_STOPS),
    who: /^[a-z0-9_ ]{1,12}$/i.test(who) ? who.trim() : "",
    off: OFF.filter((o) => (params.get("off") ?? "").split(".").includes(o)),
    avoid: names("avoid"),
    npc: names("npc"),
    quest: /^[a-z][a-z0-9_]{0,40}$/.test(params.get("quest") ?? "") ? params.get("quest")! : "",
    step: /^\d{1,2}$/.test(params.get("step") ?? "") ? Number(params.get("step")) : null,
    quests: params.get("quests") !== "0",
    pin: spot(params.get("pin")),
  };
}

export function mapHref(q: Partial<MapQuery>): string {
  const params = new URLSearchParams();
  if (q.at) params.set("at", `${q.at.x}.${q.at.z}.${q.at.zoom}`);
  if (q.items === null) params.set("items", "-");
  else if (q.items) params.set("items", q.items);
  if (q.mark?.length) params.set("mark", q.mark.join("_"));
  if (q.stops?.length) params.set("stops", q.stops.map((stop) => `${stop.x}.${stop.z}.${stop.level}`).join("_"));
  if (q.who) params.set("who", q.who);
  if (q.off?.length) params.set("off", q.off.join("."));
  if (q.avoid?.length) params.set("avoid", q.avoid.join("_"));
  if (q.npc?.length) params.set("npc", q.npc.join("_"));
  if (q.quest) params.set("quest", q.quest);
  if (q.quest && q.step !== null && q.step !== undefined) params.set("step", String(q.step));
  if (q.quests === false) params.set("quests", "0");
  if (q.pin) params.set("pin", `${q.pin.x}.${q.pin.z}.${q.pin.level}`);
  const text = params.toString();
  return text ? `/worldmap?${text}` : "/worldmap";
}

/**
 * The retired Atlas's address (`/atlas?at=x.z.zoom`, 2^zoom pixels to a tile,
 * -3 to 6) as the Map's, at the nearest zoom the Map has.
 */
export function atlasToMap(at: string | null): string {
  const m = at?.match(/^(\d{1,5})\.(\d{1,5})\.(-?\d)$/);
  if (!m || areaOf(Number(m[1]), Number(m[2])) < 0) return mapHref({});
  const want = Number(m[3]);
  const zoom = ZOOMS.reduce((a, b) => (Math.abs(Math.log2(b) - want) < Math.abs(Math.log2(a) - want) ? b : a));
  return mapHref({ at: { x: Number(m[1]), z: Number(m[2]), zoom } });
}

/** The map at a spot, with a pin in it. */
export function pinHref(x: number, z: number, level = 0, zoom = 8): string {
  return mapHref({ at: { x, z, zoom }, pin: { x, z, level } });
}

/** The map where someone stands, with everyone of that name marked. */
export function npcHref(name: string, at: readonly [number, number, ...number[]] | null, zoom = 8): string {
  return mapHref({ ...(at ? { at: { x: at[0], z: at[1], zoom } } : {}), npc: [name] });
}

/** The map showing a quest's steps, at one of them (0 for the start). */
export function questMapHref(id: string, step: number | null, at: readonly [number, number, ...number[]] | null, zoom = 8): string {
  return mapHref({ ...(at ? { at: { x: at[0], z: at[1], zoom } } : {}), quest: id, step });
}

/** The map, at a ground spawn, with only items of that name on it; pinned, when its floor is known. */
export function spawnHref(spawn: { x: number; z: number; level?: number }, name: string): string {
  const pin = spawn.level === undefined ? null : { x: spawn.x, z: spawn.z, level: spawn.level };
  return mapHref({ at: { x: spawn.x, z: spawn.z, zoom: 8 }, items: name, pin });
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
