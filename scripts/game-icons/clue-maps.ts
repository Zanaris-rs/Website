/**
 * Draw every treasure-trail map clue as the game draws it, out of the
 * engine's packed cache, with the game client's own code. Run through
 * `scripts/update-clue-maps.sh` (`npm run clues:maps`), which supplies:
 *
 *   CLIENT_DIR  a Client-TS checkout of the revision the fleet runs
 *   ENGINE_DIR  an engine checkout whose `data/pack` has been built
 *   OUT_DIR     this repository
 *
 * A map clue is not a picture in the cache. It is an interface (`trail_map01`,
 * `inter_176`, ...) built of 3D models — the scroll, coastlines, trees,
 * buildings, the red cross — each posed by its component's zoom and angles.
 * So this does what the client's `drawInterface` does for a modal opened on
 * the 512x334 game view: for each model component, centre the 3D origin on
 * it and `objRender` it with the component's own pose. Text and graphic
 * components are drawn too, in case a map has any.
 *
 * Writes `public/img/clues/maps/<interface>.png`, cropped to what was drawn,
 * transparent around it. The output is deterministic.
 */

import "./dom-shim.ts";

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import FileCache from "./cache.ts";
import { encodePng } from "./png.ts";

type Jag = { read(name: string): Uint8Array | null };
type Font = { height: number; drawStringTag(s: string, x: number, y: number, rgb: number, shadow: boolean): void; centreStringTag(s: string, x: number, y: number, rgb: number, shadow: boolean): void };
type Sprite = { plotSprite(x: number, y: number): void };
type Drawn = { objRender(a: number, b: number, c: number, d: number, e: number, f: number, g: number): void };
type Com = {
  id: number;
  type: number;
  x: number;
  y: number;
  width: number;
  height: number;
  children: number[] | null;
  childX: number[] | null;
  childY: number[] | null;
  modelXAn: number;
  modelYAn: number;
  modelZoom: number;
  font: Font | null;
  text: string | null;
  colour: number;
  centre: boolean;
  shadow: boolean;
  graphic: Sprite | null;
  buttonType: number;
  getTempModel(a: number, b: number, active: boolean, player: null): Drawn | null;
};

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`error: ${name} is not set; run this through scripts/update-clue-maps.sh`);
    process.exit(1);
  }
  return path.resolve(value);
}

const CLIENT_DIR = required("CLIENT_DIR");
const ENGINE_DIR = required("ENGINE_DIR");
const OUT_DIR = required("OUT_DIR");
const CONTENT_DIR = path.resolve(process.env.CONTENT_DIR ?? path.join(OUT_DIR, "../Content"));

async function client<T>(file: string): Promise<T> {
  return (await import(path.join(CLIENT_DIR, "src", file))).default as T;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- the client's classes, used as the client uses them */
const JagFile: any = await client("io/JagFile.ts");
const Pix2D: any = await client("graphics/Pix2D.ts");
const Pix3D: any = await client("dash3d/Pix3D.ts");
const PixFont: any = await client("graphics/PixFont.ts");
const Model: any = await client("dash3d/Model.ts");
const ObjType: any = await client("config/ObjType.ts");
const NpcType: any = await client("config/NpcType.ts");
const IfType: any = await client("config/IfType.ts");
/* eslint-enable @typescript-eslint/no-explicit-any */

const PACK = path.join(ENGINE_DIR, "data/pack");
const jag = (name: string): Jag => new JagFile(readFileSync(path.join(PACK, "client", name)));
const config = jag("config");
const media = jag("media");
const title = jag("title");
const textures = jag("textures");
const cache = new FileCache(PACK, 5);

Pix3D.lowMem = false;
Pix3D.unpackTextures(textures);
const random = Math.random;
Math.random = () => 0.5;
Pix3D.initColourTable(0.8);
Math.random = random;
Pix3D.initPool(20);
ObjType.init(config, true);
NpcType.init(config);

const modelCount = cache.count(1);
Model.init(modelCount, {
  requestModel(id: number) {
    throw new Error(`model ${id} is not in the cache (${modelCount} models)`);
  },
});
for (let id = 0; id < modelCount; id++) Model.unpack(id, cache.readGzip(1, id));

const fonts = [PixFont.depack(title, "p11_full", false), PixFont.depack(title, "p12_full", false), PixFont.depack(title, "b12_full", false), PixFont.depack(title, "q8_full", true)];
IfType.init(jag("interface"), media, fonts);

/** Interface names to ids, from the content's pack. */
const ids = new Map<string, number>();
for (const line of readFileSync(path.join(CONTENT_DIR, "pack/interface.pack"), "utf8").split("\n")) {
  const eq = line.indexOf("=");
  if (eq > 0 && !line.includes(":")) ids.set(line.slice(eq + 1).trim(), Number(line.slice(0, eq)));
}

/**
 * The map interfaces the clue scripts open (`~full_trail_readclue_map(<name>)`
 * under a scroll's `opheld1`), for the scrolls each tier's enum hands out: a
 * scroll left out of its enum, as medium map002 is, is never seen.
 */
const maps = new Set<string>();
const game = path.join(CONTENT_DIR, "scripts/minigames/game_trail");
for (const tier of ["easy", "medium", "hard"]) {
  const handed = new Set([...readFileSync(path.join(game, "configs", `trail_${tier}.enum`), "utf8").matchAll(/^val=\d+,(\w+)/gm)].map((m) => m[1]));
  const source = readFileSync(path.join(game, "scripts", tier, `trail_clue_${tier}.rs2`), "utf8");
  for (const m of source.matchAll(/\[opheld1,(\w+)\]\s*~full_trail_readclue_map\((\w+)\)/g)) if (handed.has(m[1])) maps.add(m[2]);
}

const W = 512;
const H = 334;
const pixels = new Int32Array(W * H);

/** The client's `drawInterface`, for the component types a map is made of. */
function draw(com: Com, x: number, y: number): void {
  if (com.type !== 0 || !com.children || !com.childX || !com.childY) return;
  for (let i = 0; i < com.children.length; i++) {
    const child: Com = IfType.list[com.children[i]];
    const cx = com.childX[i] + x + child.x;
    const cy = com.childY[i] + y + child.y;
    if (child.type === 0) {
      draw(child, cx, cy);
    } else if (child.type === 6) {
      // A model: the 3D origin on the component's centre, posed as it says.
      Pix3D.originX = cx + ((child.width / 2) | 0);
      Pix3D.originY = cy + ((child.height / 2) | 0);
      const eyeY = (Pix3D.sinTable[child.modelXAn] * child.modelZoom) >> 16;
      const eyeZ = (Pix3D.cosTable[child.modelXAn] * child.modelZoom) >> 16;
      child.getTempModel(-1, -1, false, null)?.objRender(0, child.modelYAn, 0, child.modelXAn, 0, eyeY, eyeZ);
    } else if (child.type === 4 && child.font && child.text && child.buttonType !== 3) {
      // Text, but not the "Close Window" button: that belongs to the game's frame, not the map.
      const lines = child.text.split("\\n");
      lines.forEach((line, n) => {
        const ly = cy + child.font!.height * (n + 1);
        if (child.centre) child.font!.centreStringTag(line, cx + ((child.width / 2) | 0), ly, child.colour, child.shadow);
        else child.font!.drawStringTag(line, cx, ly, child.colour, child.shadow);
      });
    } else if (child.type === 5) {
      child.graphic?.plotSprite(cx, cy);
    }
  }
}

const out = path.join(OUT_DIR, "public/img/clues/maps");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

for (const name of [...maps].sort()) {
  const id = ids.get(name);
  if (id === undefined || !IfType.list[id]) throw new Error(`no interface ${name}`);
  pixels.fill(0);
  Pix2D.setPixels(pixels, W, H);
  Pix3D.setRenderClipping();
  draw(IfType.list[id], 0, 0);

  // Crop to what was drawn.
  let [x0, y0, x1, y1] = [W, H, -1, -1];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (pixels[x + y * W] !== 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) throw new Error(`${name} drew nothing`);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const crop = new Int32Array(w * h);
  for (let y = 0; y < h; y++) crop.set(pixels.subarray(x0 + (y0 + y) * W, x0 + (y0 + y) * W + w), y * w);
  writeFileSync(path.join(out, `${name}.png`), encodePng(crop, w, h));
  console.log(`map      ${name} ${w}x${h}`);
}
console.log(`wrote    ${maps.size} maps -> public/img/clues/maps/<interface>.png`);
