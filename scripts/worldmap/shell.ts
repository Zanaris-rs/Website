/**
 * What `MapView` is given in place of the client's shell, canvas and pixmap
 * when it is bundled into the tile worker (`bundle.mjs`): nothing to draw on,
 * no loop, no listeners. Only its loading and drawing are used.
 */
export default class GameShell {
  fullredraw = false;
  drawArea: null = null;
  sWid = 635;
  sHei = 503;
  async run() {}
  async drawProgress() {}
}

export const canvas = { style: {} };
export const canvas2d = null;
export function saveDataURL() {}
/** The map's pictures are all sprites; the client's JPEG reader needs a page. */
export async function decodeJpeg(): Promise<never> {
  throw new Error("no JPEGs in worldmap.jag");
}
