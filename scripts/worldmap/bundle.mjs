/**
 * Bundles the client's map code: worker.ts for the map pane (run by
 * ../update-worldmap.sh), or, with `pyramid`, pyramid.ts for the deep-zoom
 * tiles (run by ../map-tiles.sh). Under bun.
 */
import { existsSync } from "node:fs";
import path from "node:path";

const client = path.resolve(process.env.CLIENT_DIR ?? ".cache/Client-TS");
const here = import.meta.dir;
const shell = path.join(here, "shell.ts");
/** The parts of the client that reach for a page. */
const STUBBED = /#\/(client\/GameShell|graphics\/Canvas|graphics\/PixMap|graphics\/Jpeg)\.js$/;

const pyramid = process.argv[2] === "pyramid";
const build = await Bun.build({
  entrypoints: [path.join(here, pyramid ? "pyramid.ts" : "worker.ts")],
  minify: !pyramid,
  target: pyramid ? "bun" : "browser",
  plugins: [
    {
      name: "client",
      setup(b) {
        b.onResolve({ filter: /^client:/ }, ({ path: p }) => {
          const name = p.slice(7);
          const dir = name === "MapView" ? "mapview" : name === "JagFile" ? "io" : "graphics";
          return { path: path.join(client, "src", dir, `${name}.ts`) };
        });
        b.onResolve({ filter: STUBBED }, () => ({ path: shell }));
        b.onResolve({ filter: /^#\// }, ({ path: p }) => {
          const file = path.join(client, "src", p.slice(2));
          const source = file.replace(/\.js$/, ".ts");
          return { path: existsSync(source) ? source : file };
        });
      },
    },
  ],
});
if (!build.success) {
  build.logs.forEach((log) => console.error(log));
  process.exit(1);
}
const out = pyramid ? ".cache/worldmap-pyramid.js" : "public/js/worldmap-tiles.js";
await Bun.write(out, await build.outputs[0].text());
console.log(`wrote    ${out}`);
