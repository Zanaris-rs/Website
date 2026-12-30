/**
 * Shoot a scene: a spot in the world drawn by the game client's own `World`,
 * `ClientBuild`, `Pix3D` and `Model`, from Client-TS under bun, at the
 * character card's 240x300.
 *
 * A spot's region is built exactly as `Client.mapBuild` builds the one
 * around the player (Client.ts:5143-5218): the mapsquares that cover the
 * 13x13 zones around it, their ground, then their locs, then `finishBuild`.
 * The camera is placed as the game places it (`camFollow`), and `renderAll`
 * draws the frame. What a browser can't have — the cache, the map, the
 * config decoding — stays here; the site gets a PNG and a camera.
 *
 * Six things differ from the game, the first five the throwaway spike's
 * fixes made permanent:
 *
 * - `client-shim.ts` stands in for `client/Client.ts`, whose one number
 *   (`loopCycle`) is all a scene reads from it;
 * - `far.ts` draws 40 tiles instead of 25, so the edge of the world is not a
 *   wall across an eye-level frame;
 * - `visBacking` gets tables for pitches below the game's 128, which the
 *   eye-level camera uses (see `openStudio`);
 * - `Math.random` is pinned (see `pinned`);
 * - a sky is painted behind (see `sky`), where the game leaves black;
 * - the world is drawn a column wider than the frame, and cut (see `DRAWN`),
 *   as the rasteriser leaves a picture's last column as it found it.
 *
 * And each spot proves the site can draw a figure into it, turned to each of
 * the sixteen facings, with the site's own function (`lib/scenes/draw.ts`):
 * see `shoot`. It also proves a clan photo there, a row of figures added in
 * one pass, against `lib/scenes/photo.ts`'s `drawPhoto`: see the end of
 * `shoot`.
 */

import "../chathead/browser-stub.ts";
import "./client-shim.ts";
// far.ts, imported below, registers its plugin as it is evaluated: before
// any Client-TS module, all of which are imported in openStudio.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import type { AnimTables } from "../../lib/chathead/anims.ts";
import { type BodyTables, buildBody, type Pose } from "../../lib/chathead/body.ts";
import { type Client, type ClientModel, prepare } from "../../lib/chathead/client.ts";
import { FACINGS, sceneYaw } from "../../lib/chathead/facing.ts";
import type { Look } from "../../lib/chathead/look.ts";
import { drawAtEye } from "../../lib/scenes/draw.ts";
import { drawPhoto, PHOTO_COUNTS, PHOTO_SPACING } from "../../lib/scenes/photo.ts";
import type { PhotoSlot, SceneSpot } from "../../lib/scenes/spots.ts";
import FileCache from "../game-icons/cache.ts";
import { GAME_FAR, TILES } from "./far.ts";
import { BULKY, figurePoses, LOOKS } from "./looks.ts";
import type { SpotInput } from "./spots.ts";

/** The card's scene frame (spec: "With a scene, the frame is 240x300"). */
export const WIDTH = 240;
export const HEIGHT = 300;

/**
 * How wide the world is drawn: a column more than the frame, which is cut
 * off. The rasteriser never fills a picture's last column (Pix3D ends each
 * span at `Pix2D.sizeX`, the width less one), which the game leaves black
 * at its viewport's edge and the sky would show as a stripe down the
 * frame's side. The projection is the frame's: `(241 / 2) | 0` is 120,
 * `setClipping`'s and `resetVisCalc`'s centre for 240 too.
 */
const DRAWN = WIDTH + 1;

// --- the slice of Client-TS this uses -------------------------------------

type Jag = { read(name: string): Uint8Array | null };

/** What `World` draws a sprite with: a built model, or a source that builds one as it is drawn. */
type Drawable = Pick<ClientModel, "worldRender">;

/** One model added to the world for a pass: where it stands (scene-local units) and its yaw. */
type Standing = { x: number; y: number; z: number; model: Drawable; yaw: number };

/**
 * `ModelSource`, which `World` draws every sprite through. A player is one
 * (`ClientPlayer`): it builds its body into the one scratch model the
 * moment it is drawn, and `minY` is that body's, for the occlusion test.
 */
type Sitter = Drawable & { minY: number; getTempModel(): ClientModel | null };
type ModelSourceClass = new () => Sitter;

type Scene = {
  fillBaseLevel(level: number): void;
  addDynamic(
    level: number,
    x: number,
    y: number,
    z: number,
    model: Drawable,
    typecode: number,
    yaw: number,
    padding: number,
    forwardPadding: boolean,
  ): boolean;
  renderAll(eyeX: number, eyeY: number, eyeZ: number, maxLevel: number, eyeYaw: number, eyePitch: number): void;
  removeSprites(): void;
};

type WorldClass = {
  new (groundh: Int32Array[][], maxTileZ: number, maxLevel: number, maxTileX: number): Scene;
  lowMem: boolean;
  resetVisCalc(pitchDistance: Int32Array, frustumStart: number, frustumEnd: number, width: number, height: number): void;
};

type Collision = object;

type Builder = {
  loadGround(src: Uint8Array, originX: number, originZ: number, xOffset: number, zOffset: number): void;
  fadeAdjacent(startZ: number, startX: number, endZ: number, endX: number): void;
  loadLocations(src: Uint8Array, xOffset: number, zOffset: number, world: Scene, collision: Collision[]): void;
  finishBuild(world: Scene, collision: Collision[]): void;
};

type ClientBuildClass = {
  new (maxTileX: number, maxTileZ: number, groundh: Int32Array[][], mapl: Uint8Array[][]): Builder;
  lowMem: boolean;
  minusedlevel: number;
  checkLocations(src: Uint8Array, xOffset: number, zOffset: number): boolean;
};

type PacketClass = new (src: Uint8Array) => { g1(): number; g2(): number };
type ConfigClass = { init(config: Jag): void };
type PixFontClass = {
  depack(
    archive: Jag,
    name: string,
    quill: boolean,
  ): { drawStringTag(text: string, x: number, y: number, rgb: number, shadowed: boolean): void };
};

// --- determinism ------------------------------------------------------------

/**
 * Run `fn` with `Math.random` pinned to the midpoint, as `prepare`
 * (lib/chathead/client.ts) does for the colour table's brightness. The
 * client rolls it wherever a scene is built: `ClientBuild`'s static
 * `hueOff`/`ligOff` when the class is first evaluated and their nudge in
 * every `finishBuild`, each floor's overlay colour as `FloType` decodes the
 * config, and each animated loc's starting frame (`ClientLocAnim`). At 0.5
 * the offsets come out 0 and the frames the middle one, so every build of a
 * spot is the same picture, whatever was built before it.
 */
async function pinned<T>(fn: () => T | Promise<T>): Promise<T> {
  const random = Math.random;
  Math.random = () => 0.5;
  try {
    return await fn();
  } finally {
    Math.random = random;
  }
}

/**
 * A picture's hash, as the site's golden tests take it: the first 16 hex
 * digits of the SHA-256 of its pixels' bytes.
 */
function hash(pixels: Int32Array): string {
  return createHash("sha256")
    .update(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength))
    .digest("hex")
    .slice(0, 16);
}

/** How many pixels two same-sized pictures differ in. */
function differingPixels(a: Int32Array, b: Int32Array): number {
  let differing = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) differing++;
  return differing;
}

// --- the studio ----------------------------------------------------------------

/** The build area: 13 zones of 8 tiles (`BuildArea.SIZE`). */
const SIZE = 104;

/** Where the figure lands in the frame, from the pixels it changed. */
export type Box = { left: number; top: number; right: number; bottom: number };

/** A look in a pose, at a facing, whose composite is not the game's picture. */
export type Failure = {
  look: string;
  /** "standing", or the emote and the frame: "dance frame 2305". */
  pose: string;
  /** Steps from the spot's own angle (`lib/chathead/facing.ts`). */
  facing: number;
  /** Pixels where the composite and the same pass differ. */
  differing: number;
  /** The game's picture of it, for the contact sheet. */
  samePass: Int32Array;
};

export type Shot = {
  /** Its `turns` are the facings proved, and its `photo`, when there is one, the clan photo's proved slots. */
  spot: SceneSpot;
  /** The scene with no one in it: the PNG. */
  backdrop: Int32Array;
  /** The default look standing facing the camera, drawn by `renderAll` in the same pass. */
  samePass: Int32Array;
  /** Where that figure lands. */
  figureBox: Box;
  /** How many look, pose and facing composites were compared. */
  proofs: number;
  /**
   * Every proved composite's hash, for `composite-golden.json`: the look,
   * the facing, and the emote and frame (null for standing). Only facings
   * in `spot.turns`.
   */
  hashes: { look: string; facing: number; emote: string | null; frame: number | null; hash: string }[];
  /** Facing the camera, every look and pose that differed: the spot fails. None is exact. */
  failures: Failure[];
  /** Each other facing left out of `spot.turns`, with the first composite that differed there. */
  dropped: Failure[];
  /**
   * The clan photo: the slots of the largest count (7, 5 or 3) whose proof
   * was clean, and the hash of `drawPhoto` with the bulky look in all of
   * them; null when none was.
   */
  photo: { slots: PhotoSlot[]; hash: string } | null;
  /** Why each larger count was refused, for the build's log. */
  photoTried: string[];
};

export type Studio = {
  /** The builds of the figure's tables and the emotes' the proofs drew with. */
  versions: { bodies: string; anims: string };
  shoot(input: SpotInput): Promise<Shot>;
  /** Lay frames out side by side with a label on each, for looking at. */
  sheet(frames: { pixels: Int32Array; label: string }[], columns: number): { pixels: Int32Array; width: number; height: number };
  /** A spot with no one in it, no proofs, and `props` set in it, over `skyRow`'s sky: for art, not a card. */
  view(input: SpotInput, props: readonly Prop[], skyRow?: (y: number) => number): Int32Array;
};

/**
 * A cache model set on the map for a `view`, lit as a loc with no lighting
 * of its own is (`LocType.getModel`): `x` and `z` are world tiles, which may
 * be fractional, and it stands on the ground there, or `lift` scene units
 * above it. `scale` is a loc's `resize`, 128 its own size.
 */
export type Prop = { x: number; z: number; model: number; yaw: number; scale?: number; lift?: number };

/**
 * Load the client and the cache once, for any number of shots. `clientDir`
 * is the Client-TS checkout, `engineDir` an engine whose `data/pack` is
 * built, `outDir` this repository (for the figure's `bodies.json`).
 */
export async function openStudio(clientDir: string, engineDir: string, outDir: string): Promise<Studio> {
  const client = async <T>(file: string): Promise<T> =>
    (await import(path.join(clientDir, "src", file))).default as T;

  // Pinned while the classes are first evaluated: ClientBuild rolls its
  // hue and lightness offsets as a static initialiser.
  const { JagFile, Packet, Model, Pix3D, Pix2D, AnimFrame, LocType, FloType, SeqType, World, ClientBuild, CollisionMap, PixFont, ModelSource } =
    await pinned(async () => ({
      JagFile: await client<new (src: Uint8Array) => Jag>("io/JagFile.ts"),
      Packet: await client<PacketClass>("io/Packet.ts"),
      Model: await client<Client["Model"]>("dash3d/Model.ts"),
      Pix3D: await client<Client["Pix3D"] & { lowMem: boolean; setClipping(width: number, height: number): void }>(
        "dash3d/Pix3D.ts",
      ),
      Pix2D: await client<Client["Pix2D"]>("graphics/Pix2D.ts"),
      AnimFrame: await client<Client["AnimFrame"] & { list: (object | undefined)[] }>("dash3d/AnimFrame.ts"),
      LocType: await client<ConfigClass>("config/LocType.ts"),
      FloType: await client<ConfigClass>("config/FloType.ts"),
      SeqType: await client<ConfigClass>("config/SeqType.ts"),
      World: await client<WorldClass>("dash3d/World.ts"),
      ClientBuild: await client<ClientBuildClass>("client/ClientBuild.ts"),
      CollisionMap: await client<new () => Collision>("dash3d/CollisionMap.ts"),
      PixFont: await client<PixFontClass>("graphics/PixFont.ts"),
      ModelSource: await client<ModelSourceClass>("dash3d/ModelSource.ts"),
    }));
  const source: Client = { Model, Pix3D, Pix2D, AnimFrame };

  // --- the cache, in the client's start-up order (Client.ts:1152-1160) ----

  const pack = path.join(engineDir, "data/pack");
  const jag = (name: string) => new JagFile(new Uint8Array(readFileSync(path.join(pack, "client", name))));
  const config = jag("config");
  const versionlist = jag("versionlist");
  const cache = new FileCache(pack, 5);

  World.lowMem = false;
  Pix3D.lowMem = false;
  ClientBuild.lowMem = false;

  await pinned(() => {
    Pix3D.unpackTextures(jag("textures"));
    prepare(source); // the colour table
    Pix3D.initPool(20);
    SeqType.init(config);
    LocType.init(config);
    FloType.init(config);
  });

  // Every model up front, so a region's locs and the figure are all ready
  // the first time they are asked for (the client waits on its downloads).
  const modelTotal = cache.count(1);
  Model.init(modelTotal, {
    requestModel(id: number) {
      throw new Error(`model ${id} is not in the cache (${modelTotal} models): repack the engine`);
    },
  });
  for (let id = 0; id < modelTotal; id++) Model.unpack(id, cache.readGzip(1, id));

  // Every anim frame: animated locs, and the figure's stance.
  const animIndex = versionlist.read("anim_index");
  if (!animIndex) throw new Error("client/versionlist has no anim_index: repack the engine");
  AnimFrame.init(animIndex.length / 2);
  for (let file = 0; file < cache.count(2); file++) {
    const data = cache.readGzip(2, file);
    if (data) AnimFrame.unpack(data);
  }

  // The mapsquares (OnDemand.ts:86-100): land and loc file for each.
  const mapIndex = versionlist.read("map_index");
  if (!mapIndex) throw new Error("client/versionlist has no map_index: repack the engine");
  const maps = new Map<number, { land: number; loc: number }>();
  const index = new Packet(mapIndex);
  for (let i = 0; i < mapIndex.length / 7; i++) {
    const square = index.g2();
    const land = index.g2();
    const loc = index.g2();
    index.g1(); // members
    maps.set(square, { land, loc });
  }

  const bodies = JSON.parse(
    readFileSync(path.join(outDir, "lib/chathead/bodies.json"), "utf8"),
  ) as BodyTables;
  for (const { name, look } of LOOKS) {
    for (const id of look.worn) {
      if (id !== -1 && !bodies.objs[id]) {
        throw new Error(`${name} wears object ${id}, which bodies.json lacks: change LOOKS in looks.ts`);
      }
    }
  }

  // Every pose the card can draw a figure in (looks.ts), each frame checked
  // against the cache's anims.
  const anims = JSON.parse(
    readFileSync(path.join(outDir, "lib/chathead/anims.json"), "utf8"),
  ) as AnimTables;
  const poses = figurePoses(anims.emotes);
  for (const { name, pose } of poses) {
    if (pose && !AnimFrame.list[pose.frame]) {
      throw new Error(`${name} is not in the cache's anims: re-run npm run chathead:update`);
    }
  }
  const title = jag("title");
  const font = PixFont.depack(title, "p12_full", false);

  // --- the view ---------------------------------------------------------------

  Pix3D.setClipping(DRAWN, HEIGHT);
  // The game's pitch distances (Client.ts:1227-1235).
  const distance = new Int32Array(9);
  for (let x = 0; x < 9; x++) {
    const angle = x * 32 + 128 + 15;
    distance[x] = ((angle * 3 + 600) * Pix3D.sinTable[angle]) >> 16;
  }
  World.resetVisCalc(distance, 500, 800, DRAWN, HEIGHT);

  // `resetVisCalc` works out which tiles can be seen only for the game's
  // pitches, 128 to 383, and `renderAll` looks the table up at
  // `visBacking[((pitch - 128) / 32) | 0]` (World.ts:974) — for the lower,
  // eye-level pitches a scene uses, 0 to 96, a negative index (-4 to -1),
  // which is no table at all. Those get one that calls every tile around
  // the camera visible: the renderer still skips what is behind or beside
  // the camera, face by face, so it only costs time. Its sides are far.ts's
  // distance. (97 to 127 truncate to 0, the game's table for 128, which
  // misses what a lower camera sees: `shoot` refuses them.)
  const visBacking = (World as unknown as { visBacking: boolean[][][][] }).visBacking;
  const side = 2 * TILES + 1;
  const everything = Array.from({ length: 32 }, () =>
    Array.from({ length: side }, () => new Array<boolean>(side).fill(true)),
  );
  for (let table = -4; table < 0; table++) visBacking[table] = everything;

  /**
   * The sky: a gradient, lighter toward the horizon. Every frame starts as
   * this instead of the game's clear colour, black (`Pix2D.cls`), so it
   * shows wherever the world leaves the clear colour — above the horizon
   * and past the draw distance.
   */
  function sky(row: (y: number) => number = daySky): Int32Array {
    const pixels = new Int32Array(DRAWN * HEIGHT);
    for (let y = 0; y < HEIGHT; y++) pixels.fill(row(y), y * DRAWN, (y + 1) * DRAWN);
    return pixels;
  }

  function daySky(y: number): number {
    const t = y / HEIGHT;
    return (((96 + 120 * t) | 0) << 16) | (((150 + 80 * t) | 0) << 8) | ((220 + 30 * t) | 0);
  }

  /** A `DRAWN`-wide picture cut to the frame. */
  function frame(drawn: Int32Array): Int32Array {
    const pixels = new Int32Array(WIDTH * HEIGHT);
    for (let y = 0; y < HEIGHT; y++) pixels.set(drawn.subarray(y * DRAWN, y * DRAWN + WIDTH), y * WIDTH);
    return pixels;
  }

  // --- a region ----------------------------------------------------------------

  /** `Client.mapBuild` for the build area around a tile, minus the network. */
  function buildRegion(input: SpotInput) {
    const zoneX = input.x >> 3;
    const zoneZ = input.z >> 3;
    const baseX = (zoneX - 6) * 8;
    const baseZ = (zoneZ - 6) * 8;

    const groundh = Array.from({ length: 4 }, () => Array.from({ length: SIZE + 1 }, () => new Int32Array(SIZE + 1)));
    const mapl = Array.from({ length: 4 }, () => Array.from({ length: SIZE }, () => new Uint8Array(SIZE)));
    const world = new World(groundh, SIZE, 4, SIZE);
    const collision = [0, 1, 2, 3].map(() => new CollisionMap());

    // The figure has to stand on the map. Off it, every square around is
    // missing too, and the build would draw an empty sky around a floating
    // figure — which composites exactly, so nothing else would catch it.
    const ownX = input.x >> 6;
    const ownZ = input.z >> 6;
    if (!maps.has((ownX << 8) | ownZ)) {
      throw new Error(
        `${input.key}: ${input.x},${input.z} is not on the map (no mapsquare ${ownX}_${ownZ} in map_index); ` +
          `check the tile in spots.ts`,
      );
    }

    // The mapsquares covering the 13x13 zones (Client.ts:6842-6872). One
    // map_index leaves out is not there (the sea past the edge of the map,
    // which fadeAdjacent fades into); one it lists must have both its files,
    // or the pack is half-built.
    const squares: { x: number; z: number; land: Uint8Array | null; loc: Uint8Array | null }[] = [];
    for (let mx = ((zoneX - 6) / 8) | 0; mx <= (((zoneX + 6) / 8) | 0); mx++) {
      for (let mz = ((zoneZ - 6) / 8) | 0; mz <= (((zoneZ + 6) / 8) | 0); mz++) {
        const files = maps.get((mx << 8) + mz);
        const land = files ? cache.readGzip(4, files.land) : null;
        const loc = files ? cache.readGzip(4, files.loc) : null;
        if (files && (!land || !loc)) {
          const missing = !land ? `land (file ${files.land})` : `locs (file ${files.loc})`;
          throw new Error(
            `${input.key}: map_index lists mapsquare ${mx}_${mz} but its ${missing} is not in the cache: repack the engine`,
          );
        }
        squares.push({ x: mx * 64 - baseX, z: mz * 64 - baseZ, land, loc });
      }
    }

    // `Client.checkScene`: every loc model must be ready before the build.
    // All of them were unpacked above, so the first check passes or a
    // model is missing from the cache.
    for (const square of squares) {
      if (square.loc && !ClientBuild.checkLocations(square.loc, square.x, square.z)) {
        throw new Error(`${input.key}: a loc model around ${input.x},${input.z} is not in the cache: repack the engine`);
      }
    }

    ClientBuild.minusedlevel = input.level;
    const build = new ClientBuild(SIZE, SIZE, groundh, mapl);
    world.fillBaseLevel(0);
    for (const s of squares) if (s.land) build.loadGround(s.land, baseX, baseZ, s.x, s.z);
    for (const s of squares) if (!s.land && zoneZ < 800) build.fadeAdjacent(s.z, s.x, 64, 64);
    for (const s of squares) if (s.loc) build.loadLocations(s.loc, s.x, s.z, world, collision);
    build.finishBuild(world, collision);
    return { world, groundh, mapl, baseX, baseZ };
  }

  /** `Client.getAvH`: the ground's height under a point, bridges included. */
  function groundHeight(groundh: Int32Array[][], mapl: Uint8Array[][], sceneX: number, sceneZ: number, level: number) {
    const tileX = sceneX >> 7;
    const tileZ = sceneZ >> 7;
    const real = level < 3 && (mapl[1][tileX][tileZ] & 0x2) !== 0 ? level + 1 : level; // MapFlag.LinkBelow
    const localX = sceneX & 0x7f;
    const localZ = sceneZ & 0x7f;
    const h = groundh[real];
    const y00 = (h[tileX][tileZ] * (128 - localX) + h[tileX + 1][tileZ] * localX) >> 7;
    const y11 = (h[tileX][tileZ + 1] * (128 - localX) + h[tileX + 1][tileZ + 1] * localX) >> 7;
    return (y00 * (128 - localZ) + y11 * localZ) >> 7;
  }

  /** `Client.camFollow` (Client.ts:4432-4465): where the eye is. */
  function camFollow(pitch: number, yaw: number, targetX: number, targetY: number, targetZ: number, dist: number) {
    const invPitch = (2048 - pitch) & 0x7ff;
    const invYaw = (2048 - yaw) & 0x7ff;
    let x = 0;
    let y = 0;
    let z = dist;
    if (invPitch !== 0) {
      const sin = Pix3D.sinTable[invPitch];
      const cos = Pix3D.cosTable[invPitch];
      const tmp = (y * cos - dist * sin) >> 16;
      z = (y * sin + dist * cos) >> 16;
      y = tmp;
    }
    if (invYaw !== 0) {
      const sin = Pix3D.sinTable[invYaw];
      const cos = Pix3D.cosTable[invYaw];
      const tmp = (z * sin + x * cos) >> 16;
      z = (z * cos - x * sin) >> 16;
      x = tmp;
    }
    return { x: targetX - x, y: targetY - y, z: targetZ - z };
  }

  /** A figure, freshly built: `buildBody` hands out the one scratch model. */
  function figure(look: Look, pose?: Pose): ClientModel {
    const body = buildBody(source, bodies, look, pose);
    if (!body) throw new Error("a reference look built no body: re-run npm run chathead:update");
    return body;
  }

  /**
   * A figure the world builds as it reaches it, the way it draws a player:
   * any number of these can stand in one pass, which the one scratch model
   * `figure` returns cannot. `minY` is set to the body's own, as a player's
   * is after its first frame, for `World`'s occlusion test
   * (`spriteOccluded2`).
   */
  function sitter(look: Look): Sitter {
    const sprite = new ModelSource();
    sprite.minY = (figure(look) as unknown as { minY: number }).minY;
    sprite.getTempModel = () => figure(look);
    return sprite;
  }

  // --- a shot ----------------------------------------------------------------

  /**
   * Draw a spot, and prove a figure can be drawn into it afterwards, at
   * every facing.
   *
   * The backdrop is the spot with no one in it. The site will draw the
   * player's figure over it with `worldRender`, from the same eye, as
   * `World` would have (World.ts:1476). That is only the picture the game
   * would draw if nothing the world draws after the figure — a wall, a
   * fence, a table, the ground rising in front — covers any of its pixels:
   * `World` paints back to front, and a composite puts the figure last.
   * Turned, a figure reaches other pixels: a sword held out to the side can
   * go behind a post the figure facing the camera clears.
   *
   * So at every facing a figure is drawn both ways — in the same pass, with
   * `addDynamic` at the turned yaw, and onto the finished backdrop by the
   * site's own `drawAtEye` at the same facing — and the pixels compared, for
   * every pose the card can show it in (standing, and every frame of every
   * emote) and for each of `LOOKS`: the default, a bulky one that reaches
   * further, a woman's outline, and a chainbody's see-through faces.
   *
   * Facing the camera (0) every look and pose must match: `build.ts`
   * refuses a spot where any differ, naming the look and pose. Any other
   * facing where one differs is left out of the spot's `turns` at the first
   * that does - the site never turns a figure there - and returned in
   * `dropped` for the build to print. The proved composites' hashes are
   * returned for the site's golden test.
   */
  async function shoot(input: SpotInput): Promise<Shot> {
    if (!((input.pitch >= 0 && input.pitch <= 96) || (input.pitch >= 128 && input.pitch <= 383))) {
      throw new Error(
        `${input.key}: pitch ${input.pitch} has no visibility table; use 0-96 (eye level) or the game's 128-383`,
      );
    }
    if (input.yaw < 0 || input.yaw > 2047) {
      throw new Error(`${input.key}: yaw ${input.yaw} is not an angle; use 0-2047`);
    }

    return pinned(() => {
      const region = buildRegion(input);
      const tileX = input.x - region.baseX;
      const tileZ = input.z - region.baseZ;

      // The figure stands in the middle of its tile, on the ground; at facing 0 it faces the camera.
      const fx = tileX * 128 + 64;
      const fz = tileZ * 128 + 64;
      const fy = groundHeight(region.groundh, region.mapl, fx, fz, input.level);
      const facingCamera = (2048 - input.yaw) & 2047;

      /** Whether a scene-local point is on the build area, where renderAll and groundHeight can reach. */
      const inBuildArea = (x: number, z: number) => x >= 0 && z >= 0 && x < SIZE * 128 && z < SIZE * 128;

      const eye = camFollow(input.pitch, input.yaw, fx, fy - input.lift, fz, input.dist);
      // renderAll clamps an eye outside the build area; the site's figure would not.
      if (!inBuildArea(eye.x, eye.z)) {
        throw new Error(`${input.key}: the camera is outside the build area; shorten dist`);
      }

      const sinPitch = Pix3D.sinTable[input.pitch];
      const cosPitch = Pix3D.cosTable[input.pitch];
      const sinYaw = Pix3D.sinTable[input.yaw];
      const cosYaw = Pix3D.cosTable[input.yaw];
      /**
       * How deep a scene-local point is from the eye, as worldRender works it
       * out: the site draws with the game's own far clip (`GAME_FAR`), which
       * far.ts does not reach.
       */
      const depthOf = (x: number, y: number, z: number) => {
        const zPrime = ((z - eye.z) * cosYaw - (x - eye.x) * sinYaw) >> 16;
        return ((y - eye.y) * sinPitch + zPrime * cosPitch) >> 16;
      };
      const depth = depthOf(fx, fy, fz);
      if (depth >= GAME_FAR) {
        throw new Error(`${input.key}: the figure is ${depth} deep, past the game's far clip of ${GAME_FAR}; shorten dist`);
      }

      /**
       * The spot in one pass, as the game draws it, with `standing` added to
       * the world in order (`addDynamic`); with no one, the backdrop.
       */
      const render = (standing: readonly Standing[]): Int32Array => {
        const drawn = sky();
        Pix2D.setPixels(drawn, DRAWN, HEIGHT);
        Pix3D.setClipping(DRAWN, HEIGHT);
        for (const { x, y, z, model, yaw } of standing) {
          region.world.addDynamic(input.level, x, y, z, model, 0, yaw, 60, false);
        }
        region.world.renderAll(eye.x, eye.y, eye.z, 3, input.yaw, input.pitch);
        region.world.removeSprites();
        return frame(drawn);
      };

      // Filled in below, facing by facing, as each is proved.
      const turns: number[] = [];
      const spot: SceneSpot = {
        key: input.key,
        name: input.name,
        width: WIDTH,
        height: HEIGHT,
        // World coordinates, so the tile is readable; worldRender only
        // ever uses figure minus eye.
        eye: {
          x: eye.x + region.baseX * 128,
          y: eye.y,
          z: eye.z + region.baseZ * 128,
          pitch: input.pitch,
          yaw: input.yaw,
        },
        figure: { x: input.x * 128 + 64, y: fy, z: input.z * 128 + 64, yaw: facingCamera },
        turns,
      };

      const backdrop = render([]);
      let reference: { samePass: Int32Array; composite: Int32Array } | null = null;
      const failures: Failure[] = [];
      const dropped: Failure[] = [];
      const hashes: Shot["hashes"] = [];
      let proofs = 0;
      for (let facing = 0; facing < FACINGS; facing++) {
        const yaw = sceneYaw(facingCamera, facing);
        const differ: Failure[] = [];
        const proved: Shot["hashes"] = [];
        for (const { name: look, look: worn } of LOOKS) {
          if (facing !== 0 && differ.length > 0) break;
          for (const { name: pose, emote, pose: frame } of poses) {
            const samePass = render([{ x: fx, y: fy, z: fz, model: figure(worn, frame), yaw }]);
            // What the site does (lib/scenes/draw.ts): the figure drawn onto
            // the backdrop, from the spot's eye, turned the same.
            const composite = drawAtEye(source, figure(worn, frame), spot, backdrop, facing);
            proofs++;

            const differing = differingPixels(composite, samePass);
            // The first proof is the default look standing facing the camera: the contact sheet's.
            if (facing === 0) reference ??= { samePass, composite };
            if (differing > 0) {
              differ.push({ look, pose, facing, differing, samePass });
              // Facing the camera, every failure is listed for the error; any
              // other facing is left out at its first.
              if (facing !== 0) break;
            }
            proved.push({ look, facing, emote, frame: frame?.frame ?? null, hash: hash(composite) });
          }
        }
        if (differ.length === 0) {
          turns.push(facing);
          hashes.push(...proved);
        } else if (facing === 0) {
          // The spot fails as a whole (build.ts): no other facing is worth proving.
          failures.push(...differ);
          break;
        } else {
          dropped.push(differ[0]);
        }
      }
      if (!reference) throw new Error("no looks or poses to prove a spot with");

      const box: Box = { left: WIDTH, top: HEIGHT, right: -1, bottom: -1 };
      for (let i = 0; i < backdrop.length; i++) {
        if (reference.composite[i] !== backdrop[i]) {
          const x = i % WIDTH;
          const y = (i / WIDTH) | 0;
          box.left = Math.min(box.left, x);
          box.right = Math.max(box.right, x);
          box.top = Math.min(box.top, y);
          box.bottom = Math.max(box.bottom, y);
        }
      }
      if (box.right < 0) {
        throw new Error(`${input.key}: the figure is not in the frame; aim the camera at it`);
      }

      // --- the clan photo --------------------------------------------------
      //
      // Slots for 7, then 5, then 3 in a row across the frame, centred on the
      // figure's spot, PHOTO_SPACING apart along the camera's right. Screen x
      // is `z * sin(yaw) + x * cos(yaw)` from the eye (Model.worldRender), so
      // the camera's right is (cos yaw, sin yaw). Each slot stands on the
      // ground and faces the way the figure does, toward the camera.
      //
      // A count is clean when the bulky look in every slot, added to the
      // world in one pass, is the site's `drawPhoto` over the backdrop pixel
      // for pixel, and no figure touches the frame's sides. The first clean
      // count is the spot's photo.
      //
      // A known limit, accepted as the single figure's reference looks are:
      // only that full row in the bulky look is proved. A clan with fewer
      // sitters stands on its centred run, and members wear their own
      // outfits; neither is proved as such.
      const photoTried: string[] = [];
      let photo: Shot["photo"] = null;
      for (const count of PHOTO_COUNTS) {
        const half = (count - 1) / 2;
        const offsets = Array.from({ length: count }, (_, i) => {
          const along = (i - half) * PHOTO_SPACING;
          return { dx: (along * cosYaw) >> 16, dz: (along * sinYaw) >> 16 };
        });
        // Before the ground is looked up: groundHeight cannot reach off the build area.
        if (offsets.some(({ dx, dz }) => !inBuildArea(fx + dx, fz + dz))) {
          photoTried.push(`${count}: off the build area`);
          continue;
        }
        const placed = offsets.map(({ dx, dz }) => {
          const x = fx + dx;
          const z = fz + dz;
          const y = groundHeight(region.groundh, region.mapl, x, z, input.level);
          const slot: PhotoSlot = { x: spot.figure.x + dx, y, z: spot.figure.z + dz, yaw: spot.figure.yaw };
          return { local: { x, y, z }, slot };
        });
        // As the figure's own depth check: the site draws with the game's far clip.
        if (placed.some(({ local }) => depthOf(local.x, local.y, local.z) >= GAME_FAR)) {
          photoTried.push(`${count}: past the game's far clip`);
          continue;
        }

        // The game's picture: every one of them in the world at once.
        const samePass = render(placed.map(({ local, slot }) => ({ ...local, model: sitter(BULKY), yaw: slot.yaw })));

        // The site's: drawPhoto, far to near over the backdrop.
        const candidate: SceneSpot = { ...spot, photo: placed.map(({ slot }) => slot) };
        const composite = drawPhoto(source, bodies, candidate, backdrop, placed.map(() => BULKY));

        const differing = differingPixels(composite, samePass);
        if (differing > 0) {
          photoTried.push(`${count}: ${differing} px differ`);
          continue;
        }
        let edge = 0;
        for (let y = 0; y < HEIGHT; y++) {
          for (const x of [0, WIDTH - 1]) if (composite[x + y * WIDTH] !== backdrop[x + y * WIDTH]) edge++;
        }
        if (edge > 0) {
          photoTried.push(`${count}: touches the frame's side (${edge} px)`);
          continue;
        }

        photo = { slots: candidate.photo ?? [], hash: hash(composite) };
        break;
      }

      return {
        spot: photo ? { ...spot, photo: photo.slots } : spot,
        backdrop,
        samePass: reference.samePass,
        figureBox: box,
        proofs,
        failures,
        dropped,
        hashes,
        photo,
        photoTried,
      };
    });
  }

  function sheet(frames: { pixels: Int32Array; label: string }[], columns: number) {
    const gap = 4;
    const rows = Math.ceil(frames.length / columns);
    const width = columns * (WIDTH + gap) + gap;
    const height = rows * (HEIGHT + gap) + gap;
    const pixels = new Int32Array(width * height).fill(0x202020);
    frames.forEach((frame, i) => {
      const left = gap + (i % columns) * (WIDTH + gap);
      const top = gap + ((i / columns) | 0) * (HEIGHT + gap);
      for (let y = 0; y < HEIGHT; y++) {
        pixels.set(frame.pixels.subarray(y * WIDTH, (y + 1) * WIDTH), (top + y) * width + left);
      }
    });
    Pix2D.setPixels(pixels, width, height);
    frames.forEach((frame, i) => {
      const left = gap + (i % columns) * (WIDTH + gap);
      const top = gap + ((i / columns) | 0) * (HEIGHT + gap);
      font.drawStringTag(frame.label, left + 4, top + 14, 0xffff00, true);
    });
    return { pixels, width, height };
  }

  type Loadable = {
    load(id: number):
      | (Drawable & {
          numPoints: number;
          pointX: Int32Array;
          pointY: Int32Array;
          pointZ: Int32Array;
          calculateNormals(...args: [number, number, number, number, number, boolean]): void;
        })
      | null;
  };

  function view(input: SpotInput, props: readonly Prop[], skyRow: (y: number) => number = daySky): Int32Array {
    return frame(
      pinnedSync(() => {
        const region = buildRegion(input);
        const fx = (input.x - region.baseX) * 128 + 64;
        const fz = (input.z - region.baseZ) * 128 + 64;
        const fy = groundHeight(region.groundh, region.mapl, fx, fz, input.level);
        const eye = camFollow(input.pitch, input.yaw, fx, fy - input.lift, fz, input.dist);
        const drawn = sky(skyRow);
        Pix2D.setPixels(drawn, DRAWN, HEIGHT);
        Pix3D.setClipping(DRAWN, HEIGHT);
        for (const prop of props) {
          const model = (Model as unknown as Loadable).load(prop.model);
          if (!model) throw new Error(`${input.key}: model ${prop.model} is not in the cache`);
          const scale = prop.scale ?? 128;
          for (let i = 0; i < model.numPoints; i++) {
            model.pointX[i] = ((model.pointX[i] * scale) / 128) | 0;
            model.pointY[i] = ((model.pointY[i] * scale) / 128) | 0;
            model.pointZ[i] = ((model.pointZ[i] * scale) / 128) | 0;
          }
          model.calculateNormals(64, 768, -50, -10, -50, true);
          const x = Math.round((prop.x - region.baseX) * 128 + 64);
          const z = Math.round((prop.z - region.baseZ) * 128 + 64);
          const y = groundHeight(region.groundh, region.mapl, x, z, input.level) - (prop.lift ?? 0);
          region.world.addDynamic(input.level, x, y, z, model, 0, prop.yaw, 60, false);
        }
        region.world.renderAll(eye.x, eye.y, eye.z, 3, input.yaw, input.pitch);
        region.world.removeSprites();
        return drawn;
      }),
    );
  }

  /** `pinned`, for a body that is not async. */
  function pinnedSync<T>(fn: () => T): T {
    const random = Math.random;
    Math.random = () => 0.5;
    try {
      return fn();
    } finally {
      Math.random = random;
    }
  }

  return { versions: { bodies: bodies.version, anims: anims.version }, shoot, sheet, view };
}
