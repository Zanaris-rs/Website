/**
 * `public/js/mapview.js` is the client's own map applet, bundled from the
 * Client-TS source by `scripts/update-worldmap.sh` and loaded at runtime by
 * URL rather than through the bundler — so TypeScript has nothing to resolve
 * and needs to be told what the site uses of it.
 *
 * See `components/worldmap/WorldMapCanvas.tsx` and the app's map pane,
 * `components/play/views/MapPaneView.tsx`.
 */
declare module "*/mapview.js" {
  /** Draws the world map into the `<canvas id="canvas">` already in the page. */
  export class MapView {
    constructor();
    /**
     * Its loop's state, from the client's `GameShell`: 0 while running; set
     * it above 0 and the loop counts it down and shuts the applet down, which
     * takes off every listener it set and leaves it at -2.
     */
    state: number;
  }
}
