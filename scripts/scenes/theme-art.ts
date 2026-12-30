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

/** A frame and the sky it was drawn over, to tell what the world drew from what it left. */
function canvas(pixels: Int32Array, skyRow: (y: number) => number) {
  const sky = (x: number, y: number) => pixels[y * WIDTH + x] === skyRow(y);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT;
  return {
    pixels,
    sky,
    /** Paint one pixel: only on the sky, unless `anywhere`. */
    put(x: number, y: number, c: number, anywhere = false) {
      if (inside(x, y) && (anywhere || sky(x, y))) pixels[y * WIDTH + x] = c;
    },
    /** Raise a sky pixel's every channel by `lift`. */
    glow(x: number, y: number, lift: number) {
      if (!inside(x, y) || !sky(x, y)) return;
      const [r, g, b] = channels(pixels[y * WIDTH + x]);
      pixels[y * WIDTH + x] = rgb(Math.min(255, r + lift), Math.min(255, g + lift), Math.min(255, b + lift * 1.3));
    },
  };
}
type Canvas = ReturnType<typeof canvas>;

/** A night sky in bands of 10 rows, as the client's own gradients band: `top` at the top, `bottom` at the frame's foot. */
function banded(top: readonly [number, number, number], bottom: readonly [number, number, number]) {
  return (y: number) => {
    const t = Math.floor(y / 10) / Math.floor(HEIGHT / 10);
    return rgb(top[0] + (bottom[0] - top[0]) * t, top[1] + (bottom[1] - top[1]) * t, top[2] + (bottom[2] - top[2]) * t);
  };
}

/** Stars: single pixels in three brightnesses, thinning toward the horizon, and a few bright ones with a cross. */
function stars(c: Canvas, seed: number, count: number, tints: readonly number[]) {
  const random = seeded(seed);
  for (let n = 0; n < count; n++) {
    const x = (random() * WIDTH) | 0;
    const y = (random() ** 1.6 * HEIGHT * 0.75) | 0;
    const roll = random();
    if (roll > 0.9) {
      c.put(x, y, 0xffffff);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) c.put(x + dx, y + dy, tints[1]);
    } else {
      c.put(x, y, tints[roll > 0.5 ? 0 : roll > 0.2 ? 1 : 2]);
    }
  }
}

/** A sparkle, as the game's spell sparkles: a white heart and four arms in `arm`, the long ones on the bigger sparkles. */
function sparkle(c: Canvas, x: number, y: number, arm: number, big: boolean) {
  c.put(x, y, 0xffffff, true);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    c.put(x + dx, y + dy, arm, true);
    if (big) c.put(x + 2 * dx, y + 2 * dy, arm, true);
  }
}

/** Where `with` differs from `without`: the box a prop drew. */
function boxOf(withIt: Int32Array, without: Int32Array) {
  let left = WIDTH;
  let top = HEIGHT;
  let right = -1;
  let bottom = -1;
  for (let i = 0; i < withIt.length; i++) {
    if (withIt[i] === without[i]) continue;
    const x = i % WIDTH;
    const y = (i / WIDTH) | 0;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (right < 0) throw new Error("the prop drew nothing: it is out of the frame or behind something");
  return { left, top, right, bottom };
}

// --- Zanaris: the shed at night --------------------------------------------

const nightSky = banded([4, 5, 20], [38, 46, 86]);
// From the swamp's south-east, through its dead trees, the shed beyond them and the moon over its roof.
const shed: SpotInput = { key: "lumbridge", name: "the shed in the swamp", x: 3199, z: 3167, level: 0, pitch: 20, yaw: 1664, dist: 2200, lift: 300 };
const night = canvas(studio.view(shed, [], nightSky), nightSky);

// Moonlight: what the world drew keeps its own shading, laid over a cold blue
// scale from the shadows to the moon's cream, so the swamp reads by its shapes.
for (let y = 0; y < HEIGHT; y++) {
  for (let x = 0; x < WIDTH; x++) {
    if (night.sky(x, y)) continue;
    const [r, g, b] = channels(night.pixels[y * WIDTH + x]);
    const l = Math.min(1, ((0.3 * r + 0.59 * g + 0.11 * b) / 255) * 1.35);
    const cold = [10 + 150 * l, 14 + 162 * l, 34 + 178 * l];
    night.pixels[y * WIDTH + x] = rgb(cold[0] * 0.7 + r * 0.18, cold[1] * 0.7 + g * 0.18, cold[2] * 0.7 + b * 0.22);
  }
}

stars(night, 274, 110, [0xc8d0ff, 0x8890c0, 0x5860a0]);

// The moon: the welcome's creams in bands, lit from the upper left, with its seas, and three rings of glow round it.
const MX = 150;
const MY = 96;
const MR = 22;
for (let y = -MR - 9; y <= MR + 9; y++) {
  for (let x = -MR - 9; x <= MR + 9; x++) {
    const d = Math.hypot(x + 0.5, y + 0.5);
    if (d > MR) {
      if (d <= MR + 2) night.glow(MX + x, MY + y, 34);
      else if (d <= MR + 5) night.glow(MX + x, MY + y, 18);
      else if (d <= MR + 9) night.glow(MX + x, MY + y, 8);
      continue;
    }
    const lit = Math.hypot(x + MR * 0.35, y + MR * 0.35) / (MR * 1.6);
    let c = lit < 0.38 ? 0xfffbe8 : lit < 0.66 ? 0xeee5c2 : lit < 0.9 ? 0xc9bd93 : 0x9d916a;
    const sea = (cx: number, cy: number, r: number) => Math.hypot(x - cx, y - cy) < r;
    if (sea(6, 4, 6) || sea(-6, 9, 4.5) || sea(4, -10, 4) || sea(-9, -4, 3) || sea(12, -2, 2.5)) {
      c = lit < 0.38 ? 0xeee5c2 : lit < 0.66 ? 0xc9bd93 : 0x9d916a;
    }
    if (d > MR - 1 && lit > 0.66) c = 0x7d7356; // the dark limb, one pixel
    night.put(MX + x, MY + y, c);
  }
}

// --- Nexus: a fairy ring at the edge of Zanaris ----------------------------

/** Past Zanaris's rim, the void where the realities meet: near-black overhead, violet toward the rim. */
const voidSky = banded([6, 3, 14], [58, 28, 92]);

const RING_X = 3255;
const RING_Z = 9554;
const ring: Prop[] = Array.from({ length: 12 }, (_, i) => {
  const angle = (2 * Math.PI * i) / 12;
  return { x: RING_X + 1.5 * Math.cos(angle), z: RING_Z + 1.5 * Math.sin(angle), model: 1579, yaw: (i * 347) % 2048, scale: 100 };
});
// The eye stands to the ring's west, low, looking east across it to the torches on Zanaris's rim and the void past them.
const YAW = 1472;
const zanaris: SpotInput = { key: "lumbridge", name: "Zanaris", x: RING_X, z: RING_Z, level: 0, pitch: 34, yaw: YAW, dist: 1350, lift: 165 };
// The Fairy Queen (`fairy_queen`, model_2858_npc) hangs in the ring's middle, facing the eye, and a fairy (`fairy`) flies at its far side.
const facing = (2048 - YAW) & 2047;
const queen: Prop = { x: RING_X, z: RING_Z, model: 2858, yaw: facing, lift: 20 };
const fairy: Prop = { x: RING_X + 1.2, z: RING_Z + 1.6, model: 2857, yaw: (facing + 300) & 2047, lift: 110 };
const nexus = canvas(studio.view(zanaris, [...ring, queen, fairy], voidSky), voidSky);
const seen = boxOf(nexus.pixels, studio.view(zanaris, [...ring, fairy], voidSky));

// Zanaris under the void's light: what the world drew dims a step and leans violet.
for (let i = 0; i < nexus.pixels.length; i++) {
  const x = i % WIDTH;
  const y = (i / WIDTH) | 0;
  if (nexus.sky(x, y)) continue;
  const [r, g, b] = channels(nexus.pixels[i]);
  nexus.pixels[i] = rgb(r * 0.84 + 8, g * 0.8 + 2, Math.min(255, b * 0.86 + 18));
}

stars(nexus, 289, 120, [0xe8d0ff, 0xa080d0, 0x6a4c98]);
// Sparkles round the queen, as the game's own sparkle: some white and violet, some white and the ring's gold.
const random = seeded(2005);
for (let n = 0; n < 9; n++) {
  const x = Math.round(seen.left - 14 + random() * (seen.right - seen.left + 28));
  const y = Math.round(seen.top - 10 + random() * (seen.bottom - seen.top + 34));
  sparkle(nexus, x, y, n % 3 === 0 ? 0xffe139 : 0xc8a8ff, n % 4 === 0);
}

for (const [name, { pixels }] of [
  ["moonrise", night],
  ["nexus", nexus],
] as const) {
  // encodePng writes 0 as transparent; nothing here is meant to be.
  for (let i = 0; i < pixels.length; i++) if (pixels[i] === 0) pixels[i] = 0x010101;
  const png = encodePng(pixels, WIDTH, HEIGHT);
  writeFileSync(path.join("public/play/img", `${name}.png`), png);
  console.log(`art      public/play/img/${name}.png ${WIDTH}x${HEIGHT}, ${(png.length / 1024).toFixed(1)} KB`);
}
