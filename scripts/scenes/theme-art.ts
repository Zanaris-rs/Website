/**
 * The art at the foot of `/play`'s sidebar in the two Zanaris themes, drawn
 * by the game client's own World, ClientBuild and Pix3D (`render.ts`'s
 * `view`), as the character card's scenes are:
 *
 *   public/play/img/moonrise.png  Zanaris: the shed in Lumbridge swamp that
 *                                 was the way in, at night, under the moon
 *   public/play/img/nexus.png     Nexus: Zanaris itself, and a fairy ring
 *                                 on its grass, the way to every other place
 *
 * 289 has no fairy ring (they came later in 2005), so the ring is the
 * game's own red mushroom (`plants_mushroom2`) set round in a circle, as
 * the rings were later drawn. The night is the game's frame darkened toward
 * blue, under a sky and a moon put in pixel by pixel, at the frame's own
 * scale, as a 2004 sprite is.
 *
 * Run through scripts/update-theme-art.sh, which supplies:
 *
 *   CLIENT_DIR  a Client-TS checkout of the revision the fleet runs
 *   ENGINE_DIR  an engine checkout whose `data/pack` has been built
 */

import "../chathead/browser-stub.ts";

import { writeFileSync } from "node:fs";
import path from "node:path";

import { encodePng } from "../game-icons/png.ts";
import { HEIGHT, openStudio, type Prop, WIDTH } from "./render.ts";
import type { SpotInput } from "./spots.ts";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`error: ${name} is not set; run this through scripts/update-theme-art.sh`);
    process.exit(1);
  }
  return path.resolve(value);
}

const studio = await openStudio(required("CLIENT_DIR"), required("ENGINE_DIR"), path.resolve("."));

const rgb = (r: number, g: number, b: number) => (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
const channels = (c: number) => [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff] as const;

/** A fixed sequence, so the stars are the same every run. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// --- Zanaris: the shed at night --------------------------------------------

/** The night: from near-black at the top to the theme's blue at the horizon, in steps of 12 rows, as the client's own gradients band. */
const nightSky = (y: number) => {
  const t = Math.floor(y / 12) / (HEIGHT / 12);
  return rgb(5 + 30 * t, 6 + 36 * t, 26 + 48 * t);
};

const shed: SpotInput = { key: "lumbridge", name: "the shed in the swamp", x: 3200, z: 3166, level: 0, pitch: 24, yaw: 1792, dist: 1150, lift: 260 };
const night = studio.view(shed, [], nightSky);

const sky = (i: number) => night[i] === nightSky((i / WIDTH) | 0);
// Everything the world drew goes dark and blue, as moonlight leaves it.
for (let i = 0; i < night.length; i++) {
  if (sky(i)) continue;
  const [r, g, b] = channels(night[i]);
  night[i] = rgb(r * 0.4, g * 0.46, Math.min(255, b * 0.62 + 18));
}

const put = (x: number, y: number, c: number, onlySky = true) => {
  if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return;
  const i = y * WIDTH + x;
  if (onlySky && !sky(i)) return;
  night[i] = c;
};

// Stars: single pixels, a few brighter ones with a cross.
const random = seeded(274);
for (let n = 0; n < 70; n++) {
  const x = (random() * WIDTH) | 0;
  const y = (random() ** 1.4 * HEIGHT * 0.7) | 0;
  const bright = random() > 0.85;
  put(x, y, bright ? 0xffffff : random() > 0.5 ? 0xc8d0ff : 0x8890c0);
  if (bright) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(x + dx, y + dy, 0x6870a8);
}

// The moon: a disc of the welcome's creams in three bands, lit from the upper left, with its seas.
const MX = 168;
const MY = 104;
const MR = 17;
for (let y = -MR - 3; y <= MR + 3; y++) {
  for (let x = -MR - 3; x <= MR + 3; x++) {
    const d = Math.hypot(x + 0.5, y + 0.5);
    if (d > MR + 3) continue;
    if (d > MR) {
      // A ring of glow, one step brighter than the sky, then another.
      const i = (MY + y) * WIDTH + MX + x;
      if (i >= 0 && i < night.length && sky(i)) {
        const [r, g, b] = channels(night[i]);
        const lift = d > MR + 1.5 ? 14 : 30;
        night[i] = rgb(r + lift, g + lift, b + lift + 10);
      }
      continue;
    }
    const lit = Math.hypot(x + MR * 0.35, y + MR * 0.35) / (MR * 1.6);
    let c = lit < 0.42 ? 0xfffbe8 : lit < 0.72 ? 0xeee5c2 : lit < 0.95 ? 0xc9bd93 : 0x9d916a;
    const sea = (cx: number, cy: number, r: number) => Math.hypot(x - cx, y - cy) < r;
    if (sea(4, 3, 5) || sea(-5, 7, 3.5) || sea(3, -8, 3) || sea(-7, -3, 2.5)) c = lit < 0.72 ? 0xc9bd93 : 0x9d916a;
    put(MX + x, MY + y, c);
  }
}

// --- Nexus: a fairy ring in Zanaris ----------------------------------------

/** Zanaris is under the world: where the frame leaves the clear colour, the void, faintly violet. */
const voidSky = (y: number) => rgb(14 + (y / HEIGHT) * 10, 8 + (y / HEIGHT) * 6, 24 + (y / HEIGHT) * 14);

const RING_X = 3234;
const RING_Z = 9541;
const ring: Prop[] = Array.from({ length: 12 }, (_, i) => {
  const angle = (2 * Math.PI * i) / 12;
  return { x: RING_X + 1.5 * Math.cos(angle), z: RING_Z + 1.5 * Math.sin(angle), model: 1579, yaw: (i * 347) % 2048, scale: 100 };
});
// The eye looks past the ring, a little west of north, so the ring sits low in the frame with Zanaris's trees and torches behind it.
const zanaris: SpotInput = { key: "lumbridge", name: "Zanaris", x: RING_X, z: RING_Z + 1.4, level: 0, pitch: 250, yaw: 1920, dist: 1500, lift: 40 };
const nexus = studio.view(zanaris, ring, voidSky);

for (const [name, pixels] of [
  ["moonrise", night],
  ["nexus", nexus],
] as const) {
  // encodePng writes 0 as transparent; nothing here is meant to be.
  for (let i = 0; i < pixels.length; i++) if (pixels[i] === 0) pixels[i] = 0x010101;
  const png = encodePng(pixels, WIDTH, HEIGHT);
  writeFileSync(path.join("public/play/img", `${name}.png`), png);
  console.log(`art      public/play/img/${name}.png ${WIDTH}x${HEIGHT}, ${(png.length / 1024).toFixed(1)} KB`);
}
