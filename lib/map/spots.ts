import { pinHref } from "@/lib/map/areas";
import { MAP_LABELS } from "@/lib/map/labels";

/** A square of the world: x, z and the floor. */
export type Spot = readonly [number, number, number];

/** The map at a spot, with a pin in it. */
export function spotHref([x, z, level]: Spot): string {
  return pinHref(x, z, level);
}

const FLOORS = ["", "first floor", "second floor", "top floor"];

/** The nearest small place name, as the drop tables find one (not imported, to keep their table out of this bundle). */
function placeNear(x: number, z: number): string | null {
  const under = z >= 6400;
  const surface = under ? z - 6400 : z;
  let best: { name: string; d: number } | null = null;
  for (const label of MAP_LABELS) {
    if (label.size > 1) continue;
    const d = Math.max(Math.abs(label.x - x), Math.abs(label.z - surface));
    if (!best || d < best.d) best = { name: label.name, d };
  }
  if (!best || best.d > 120) return null;
  return `${under ? "under" : "near"} ${best.name}`;
}

/** "near Lumbridge", "near Varrock, first floor", or the numbers when nothing is named near. */
export function spotText([x, z, level]: Spot): string {
  const place = placeNear(x, z) ?? `at ${x}, ${z}`;
  return level > 0 ? `${place}, ${FLOORS[level]}` : place;
}
