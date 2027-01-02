/**
 * The deep-zoom world map (`/atlas`): its tile pyramid's shape and address,
 * and game coordinates to Leaflet's and back. Pure.
 *
 * The tiles are drawn by `scripts/worldmap/pyramid.ts` and served from
 * `TILE_HOST` (`./tile-host.ts`) under `map/<version>/`. `deep-zoom.json`
 * names the version published; `npm run map:tiles` writes it.
 * `NEXT_PUBLIC_MAP_TILES` overrides the whole base, for trying tiles served
 * from this machine.
 */

import published from "./deep-zoom.json";
import { AREAS, areaOf } from "./areas";
import { TILE_HOST } from "./tile-host";

export { TILE_HOST };

export const TILE = 256;
/** At zoom z a game tile is 2^z pixels. */
export const MIN_ZOOM = -3;
export const MAX_NATIVE_ZOOM = 4;
/** Past the tiles drawn, Leaflet enlarges the last ones, pixel for pixel. */
export const MAX_ZOOM = 6;
export const HOME_ZOOM = 1;

/** Each sheet's name in tile addresses, in `AREAS` order. */
export const MAP_SHEETS = ["surface", "underground", "elsewhere"] as const;

export type TileMeta = { version: string; tiles: number; bytes: number };

/** Where a version's tiles are; null when none is published. */
export function tileBase(override = process.env.NEXT_PUBLIC_MAP_TILES, version: string | null = published.version): string | null {
  if (override) return override.replace(/\/+$/, "");
  return version ? `${TILE_HOST}/map/${version}` : null;
}

export function tileTemplate(base: string, sheet: number): string {
  return `${base}/${MAP_SHEETS[sheet]}/{z}/{x}/{y}.png`;
}

/**
 * Leaflet's simple CRS puts pixel (0, 0) at [0, 0] and grows y downwards as
 * lat falls, so a sheet's north-west corner is [0, 0]: lng is tiles east of
 * its west edge, lat is tiles north of its north edge (never positive).
 */
export function toLatLng(sheet: number, x: number, z: number): [number, number] {
  const a = AREAS[sheet];
  return [z - (a.z + a.h), x - a.x];
}

/** The game tile under a Leaflet point. */
export function toTile(sheet: number, lat: number, lng: number): { x: number; z: number } {
  const a = AREAS[sheet];
  return { x: Math.floor(lng + a.x), z: Math.floor(lat + a.z + a.h) };
}

/** A sheet's corners, for Leaflet's bounds: [south-west, north-east]. */
export function sheetBounds(sheet: number): [[number, number], [number, number]] {
  const a = AREAS[sheet];
  return [
    [-a.h, 0],
    [0, a.w],
  ];
}

export type AtlasView = { sheet: number; x: number; z: number; zoom: number };

/** `?at=x.z.zoom`; the sheet is the one the tile is on. */
export function parseAtlas(at: string | null): AtlasView {
  const m = at?.match(/^(\d{1,5})\.(\d{1,5})\.(-?\d)$/);
  if (m) {
    const [x, z, zoom] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const sheet = areaOf(x, z);
    if (sheet >= 0 && zoom >= MIN_ZOOM && zoom <= MAX_ZOOM) return { sheet, x, z, zoom };
  }
  const [x, z] = AREAS[0].home;
  return { sheet: 0, x, z, zoom: HOME_ZOOM };
}

export function atlasHref(view: Omit<AtlasView, "sheet">): string {
  return `/atlas?at=${view.x}.${view.z}.${view.zoom}`;
}
