/**
 * The world map's place names (`labels.json`, from the map's own data by
 * `scripts/worldmap/labels.ts`), for finding a place from outside the map:
 * Go to offers them, and each opens the map on it. Pure.
 */

import LABELS from "./labels.json";
import { areaOf, mapHref } from "./areas";

/** A name lettered on the map. `size` is the client's: 0 small, 1 a town, 2 a region. `near` says where a small one is. */
export type MapLabel = { readonly name: string; readonly x: number; readonly z: number; readonly size: number; readonly near?: string };

export const MAP_LABELS: readonly MapLabel[] = (LABELS as MapLabel[]).filter((l) => areaOf(l.x, l.z) >= 0);

/** How close the map opens on a place: a region whole, a town, a spot. */
const ZOOM_FOR = [6, 4, 2] as const;

/** The map, centred on a place. */
export function labelHref(label: MapLabel): string {
  return mapHref({ at: { x: label.x, z: label.z, zoom: ZOOM_FOR[label.size] ?? 4 } });
}

/** Whether `name` has a word from which it reads `q` (both lower case): "gnome str" finds Tree Gnome Stronghold, "ard" not Bone Yard. */
function readsFromAWord(name: string, q: string): boolean {
  for (let i = 0; i < name.length; i++) {
    if ((i === 0 || /[\s'-]/.test(name[i - 1])) && name.startsWith(q, i)) return true;
  }
  return false;
}

/**
 * The places with a word that starts what was typed (two letters at least):
 * regions before towns before spots, then by name.
 */
export function findPlaces(typed: string, max = 5): MapLabel[] {
  const q = typed.trim().toLowerCase().replace(/\s+/g, " ");
  if (q.length < 2) return [];
  return MAP_LABELS.filter((l) => readsFromAWord(l.name.toLowerCase(), q))
    .sort((a, b) => b.size - a.size || a.name.localeCompare(b.name))
    .slice(0, max);
}
