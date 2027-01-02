/**
 * Where the deep-zoom map's tiles (`/atlas`) are served from: the newest
 * version is named in `map/current.json` under it, and each version's tiles
 * are under `map/<version>/`. `npm run map:tiles -- --pages` publishes there.
 *
 * Its own module, so the app's content policy (`lib/play/entry.ts`, sent by
 * the proxy with every page) can allow its pictures without pulling in the
 * map's data.
 */
export const TILE_HOST = "https://zanaris-rs.github.io/atlas-tiles";

/** The host alone, for an `img-src` source: a policy's path part is dropped after any redirect. */
export const TILE_ORIGIN = new URL(TILE_HOST).origin;
