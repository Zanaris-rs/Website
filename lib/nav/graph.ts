/**
 * The game as a graph: every tile a player can stand on, the steps between
 * them, and the ladders, ships, shortcuts and teleports that join the rest.
 *
 * `scripts/update-worldnav.sh` writes the two files this reads and says where
 * they come from. Pure, so the worker and the tests share it.
 */

export type Needs = {
  stats?: Record<string, number>;
  /** Names and how many. */
  items?: [string, number][];
  quests?: string[];
  members?: boolean;
};

export type Teleport = { name: string; spell: boolean; to: number; ticks: number; wildMax: number; needs: number };

export type LinksFile = {
  source: { content: string; engine: string };
  /** [level, map square x, map square z]; a slot is 64×64 tiles of one level. */
  slots: number[][];
  /** Per slot, sixteen hex digits: which 8×8 zones a free world has. */
  free: string[];
  wild: number[][];
  acts: [verb: string, thing: string][];
  needs: Needs[];
  /** from, to, ticks, act, needs; five to a link, sorted by `from`. */
  links: number[];
  teleports: Teleport[];
};

export type Tile = { x: number; z: number; level: number };

export const LINK = 5;
/** East, north, north-east, south-east. The other four are these from the far end. */
const DX = [1, 0, 1, 1];
const DZ = [0, 1, 1, -1];

export class Graph {
  readonly size: number;
  private readonly slotAt = new Map<number, number>();
  /** Per slot, the slots around it: index (dx + 1) * 3 + dz + 1, or -1. */
  private readonly around: Int32Array;
  /** First link leaving each node that has any. */
  readonly linksFrom = new Map<number, number>();

  constructor(
    readonly steps: Uint8Array,
    readonly file: LinksFile,
  ) {
    this.size = file.slots.length * 4096;
    if (steps.length !== this.size) throw new Error(`steps.bin has ${steps.length} tiles, links.json expects ${this.size}`);
    file.slots.forEach(([level, mx, mz], slot) => this.slotAt.set(slotKey(level, mx, mz), slot));
    this.around = new Int32Array(file.slots.length * 9).fill(-1);
    file.slots.forEach(([level, mx, mz], slot) => {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) this.around[slot * 9 + (dx + 1) * 3 + dz + 1] = this.slotAt.get(slotKey(level, mx + dx, mz + dz)) ?? -1;
      }
    });
    for (let i = file.links.length - LINK; i >= 0; i -= LINK) this.linksFrom.set(file.links[i], i);
  }

  node({ x, z, level }: Tile): number {
    const slot = this.slotAt.get(slotKey(level, x >> 6, z >> 6));
    return slot === undefined ? -1 : slot * 4096 + (x & 63) * 64 + (z & 63);
  }

  tile(node: number): Tile {
    const [level, mx, mz] = this.file.slots[node >> 12];
    return { level, x: mx * 64 + ((node >> 6) & 63), z: mz * 64 + (node & 63) };
  }

  private beside(node: number, dx: number, dz: number): number {
    const lx = ((node >> 6) & 63) + dx;
    const lz = (node & 63) + dz;
    if (lx >= 0 && lx < 64 && lz >= 0 && lz < 64) return node + dx * 64 + dz;
    const slot = this.around[(node >> 12) * 9 + ((lx >> 6) + 1) * 3 + (lz >> 6) + 1];
    return slot < 0 ? -1 : slot * 4096 + (lx & 63) * 64 + (lz & 63);
  }

  /** Fills `out` with the tiles one step away, doors as negatives (`~node`). Returns how many. */
  neighbours(node: number, out: Int32Array): number {
    let n = 0;
    const here = this.steps[node];
    for (let bit = 0; bit < 4; bit++) {
      if (here & (0x11 << bit)) {
        const to = this.beside(node, DX[bit], DZ[bit]);
        out[n++] = here & (1 << bit) ? to : ~to;
      }
      const back = this.beside(node, -DX[bit], -DZ[bit]);
      if (back >= 0) {
        const there = this.steps[back];
        if (there & (0x11 << bit)) out[n++] = there & (1 << bit) ? back : ~back;
      }
    }
    return n;
  }

  private readonly scratch = new Int32Array(8);
  canStand(node: number): boolean {
    return node >= 0 && this.neighbours(node, this.scratch) > 0;
  }

  /** The tile itself, or the nearest within `reach` that can be stood on: a click lands on a wall as often as beside it. */
  nearest(tile: Tile, reach = 6): number {
    const here = this.node(tile);
    if (this.canStand(here)) return here;
    let best = -1;
    let bestD = Infinity;
    for (let dx = -reach; dx <= reach; dx++) {
      for (let dz = -reach; dz <= reach; dz++) {
        const d = dx * dx + dz * dz;
        if (d >= bestD) continue;
        const near = this.node({ x: tile.x + dx, z: tile.z + dz, level: tile.level });
        if (this.canStand(near)) { best = near; bestD = d; }
      }
    }
    return best;
  }

  /** `[proc,wilderness_level]`: one more for every eight tiles north. */
  wilderness(node: number): number {
    const { x, z, level } = this.tile(node);
    for (const [l0, x0, z0, l1, x1, z1] of this.file.wild) {
      if (level >= l0 && level <= l1 && x >= x0 && x <= x1 && z >= z0 && z <= z1) return ((z - z0) >> 3) + 1;
    }
    return 0;
  }

  onFreeWorld(node: number): boolean {
    const row = parseInt(this.file.free[node >> 12].slice(((node >> 9) & 7) * 2, ((node >> 9) & 7) * 2 + 2), 16);
    return ((row >> ((node >> 3) & 7)) & 1) === 1;
  }
}

const slotKey = (level: number, mx: number, mz: number) => level * 65536 + mx * 256 + mz;

export async function loadGraph(base = "/worldnav"): Promise<Graph> {
  const [links, steps] = await Promise.all([fetch(`${base}/links.json`), fetch(`${base}/steps.bin`)]);
  if (!links.ok || !steps.ok || !steps.body) throw new Error("the route data did not load");
  const unzipped = steps.body.pipeThrough(new DecompressionStream("gzip"));
  return new Graph(new Uint8Array(await new Response(unzipped).arrayBuffer()), (await links.json()) as LinksFile);
}
