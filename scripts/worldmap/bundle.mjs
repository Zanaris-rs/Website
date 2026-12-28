/** Bundles worker.ts with the client's map code. Run by ../update-worldmap.sh, under bun. */
import { existsSync } from "node:fs";
import path from "node:path";

const client = path.resolve(process.env.CLIENT_DIR ?? ".cache/Client-TS");
const here = import.meta.dir;
const shell = path.join(here, "shell.ts");
/** The parts of the client that reach for a page. */
const STUBBED = /#\/(client\/GameShell|graphics\/Canvas|graphics\/PixMap|graphics\/Jpeg)\.js$/;

const build = await Bun.build({
  entrypoints: [path.join(here, "worker.ts")],
  minify: true,
  target: "browser",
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
await Bun.write("public/js/worldmap-tiles.js", await build.outputs[0].text());
console.log("wrote    public/js/worldmap-tiles.js");
