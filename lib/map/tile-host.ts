import published from "./tiles.json";

/**
 * Where the map pane's tiles, drawn ahead of time, are served from:
 * `map/current.json` names the newest version, and each version's files are
 * under `map/<version>/` (`scripts/worldmap/pane-tiles.ts` says what they
 * are). `npm run map:tiles -- --pages` publishes there and writes the version
 * into `tiles.json`.
 *
 * Its own module, so the app's content policy (`lib/play/entry.ts`, sent by
 * the proxy with every page) can allow its pictures without pulling in more.
 */
export const TILE_HOST = "https://zanaris-rs.github.io/atlas-tiles";

/** The host alone, for an `img-src` source: a policy's path part is dropped after any redirect. */
export const TILE_ORIGIN = new URL(TILE_HOST).origin;

export type TileMeta = { version: string; files: number; bytes: number };

/**
 * Where this site's version of the tiles is; null when none is published, and
 * the pane draws its own. `NEXT_PUBLIC_MAP_TILES` stands in for the whole
 * base, for trying tiles served from this machine (`npm run map:tiles -- --local`).
 */
export function tileBase(override = process.env.NEXT_PUBLIC_MAP_TILES, version: string | null = published.version): string | null {
  if (override) return override.replace(/\/+$/, "");
  return version ? `${TILE_HOST}/map/${version}` : null;
}
