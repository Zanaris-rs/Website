import { LINK, type Graph, type Needs, type Teleport, type Tile } from "./graph";

/**
 * The quickest way from one tile to another: Dijkstra over every tile in the
 * game, counted in half-ticks because a runner covers two tiles a tick.
 *
 * Exact, for what it counts: steps, doors, and the ticks each script takes.
 * It doesn't count run energy, a boat's queue, or what might attack on the way.
 */

export const TICK_MS = 600;

export type Options = {
  run: boolean;
  /** Members' areas, shortcuts and items. */
  members: boolean;
  spells: boolean;
  jewellery: boolean;
  /** Known levels; one that isn't given is taken as high enough. */
  levels: Readonly<Record<string, number>>;
  /** Requirements to do without, as `requirements` names them. */
  avoid: readonly string[];
};

export const DEFAULTS: Options = { run: true, members: true, spells: true, jewellery: true, levels: {}, avoid: [] };

export type Requirement = { key: string; label: string };

/** "3 air runes"; most other counted things read the same either way. */
const counted = (item: string, count: number) => `${count.toLocaleString("en-GB")} ${item.toLowerCase()}${/ rune$/i.test(item) ? "s" : ""}`;
const title = (s: string) => s[0].toUpperCase() + s.slice(1);

export function requirements(needs: Needs): Requirement[] {
  return [
    ...Object.entries(needs.stats ?? {}).map(([stat, level]) => ({ key: `${stat} ${level}`, label: `${level} ${title(stat)}` })),
    ...(needs.quests ?? []).map((quest) => ({ key: quest, label: quest })),
    ...(needs.items ?? []).map(([item, count]) => ({ key: item, label: count > 1 ? counted(item, count) : item })),
  ];
}

function allowed(needs: Needs, options: Options, avoid: ReadonlySet<string>): boolean {
  if (needs.members && !options.members) return false;
  for (const [stat, level] of Object.entries(needs.stats ?? {})) if ((options.levels[stat] ?? 99) < level) return false;
  return !requirements(needs).some((r) => avoid.has(r.key));
}

export type Leg =
  | { kind: "walk"; from: Tile; to: Tile; tiles: number; doors: number; ticks: number; path: Tile[] }
  | { kind: "link"; from: Tile; to: Tile; ticks: number; verb: string; thing: string; needs: Requirement[] }
  | { kind: "teleport"; from: Tile; to: Tile; ticks: number; name: string; spell: boolean; needs: Requirement[] };

export type Route = { ticks: number; tiles: number; from: Tile; to: Tile; legs: Leg[]; needs: Requirement[] };

/** What a jewel's requirement is called; spells have their runes and level. */
const jewel = (t: Teleport): Requirement[] => (t.spell ? [] : [{ key: t.name, label: t.name }]);

const STEP = -1;
const DOOR = -2;
/** Links are their index; teleports sit below the two above. */
const TELEPORT = -3;

export function findRoute(graph: Graph, from: Tile, to: Tile, options: Options = DEFAULTS): Route | null {
  const start = graph.nearest(from);
  const goal = graph.nearest(to);
  if (start < 0 || goal < 0) return null;

  const { links, needs, teleports, acts } = graph.file;
  const avoid = new Set(options.avoid);
  const ok = needs.map((n) => allowed(n, options, avoid));
  const open = (node: number) => options.members || graph.onFreeWorld(node);
  let casts = teleports.map((t, i) => ({ t, i })).filter(({ t }) => (t.spell ? options.spells : options.jewellery) && ok[t.needs] && !avoid.has(t.name) && open(t.to));

  const step = options.run ? 1 : 2;
  const cost = new Int32Array(graph.size).fill(0x7fffffff);
  const prev = new Int32Array(graph.size).fill(-1);
  const how = new Int32Array(graph.size);
  const buckets: number[][] = [[start]];
  const near = new Int32Array(8);
  cost[start] = 0;

  const relax = (node: number, d: number, at: number, by: number) => {
    if (d >= cost[node] || !open(node)) return;
    cost[node] = d;
    prev[node] = at;
    how[node] = by;
    (buckets[d] ??= []).push(node);
  };

  search: for (let d = 0; d < buckets.length; d++) {
    const bucket = buckets[d];
    if (!bucket) continue;
    for (let i = 0; i < bucket.length; i++) {
      const at = bucket[i];
      if (cost[at] !== d) continue;
      if (at === goal) break search;
      const n = graph.neighbours(at, near);
      for (let k = 0; k < n; k++) {
        const door = near[k] < 0;
        relax(door ? ~near[k] : near[k], d + step + (door ? 2 : 0), at, door ? DOOR : STEP);
      }
      const first = graph.linksFrom.get(at);
      if (first !== undefined) {
        for (let l = first; links[l] === at; l += LINK) if (ok[links[l + 4]]) relax(links[l + 1], d + links[l + 2] * 2, at, l);
      }
      if (casts.length > 0) {
        // Tiles are met in order of cost, so the first a teleport works from is the best.
        const wild = graph.wilderness(at);
        casts = casts.filter(({ t, i: index }) => {
          if (wild > t.wildMax) return true;
          relax(t.to, d + t.ticks * 2, at, TELEPORT - index);
          return false;
        });
      }
    }
    // Done with; let it go.
    buckets[d] = [];
  }
  if (cost[goal] === 0x7fffffff) return null;

  const chain: number[] = [];
  for (let n = goal; n >= 0; n = prev[n]) chain.push(n);
  chain.reverse();

  const legs: Leg[] = [];
  const used = new Map<string, Requirement>();
  let tiles = 0;
  for (let i = 1; i < chain.length; i++) {
    const [a, b] = [chain[i - 1], chain[i]];
    const by = how[b];
    const ticks = (cost[b] - cost[a]) / 2;
    if (by === STEP || by === DOOR) {
      let leg = legs[legs.length - 1];
      if (leg?.kind !== "walk") legs.push((leg = { kind: "walk", from: graph.tile(a), to: graph.tile(b), tiles: 0, doors: 0, ticks: 0, path: [graph.tile(a)] }));
      leg.to = graph.tile(b);
      leg.path.push(leg.to);
      leg.tiles++;
      leg.ticks += ticks;
      if (by === DOOR) leg.doors++;
      tiles++;
      continue;
    }
    const cast = by <= TELEPORT ? teleports[TELEPORT - by] : null;
    const list = cast ? [...jewel(cast), ...requirements(needs[cast.needs])] : requirements(needs[links[by + 4]]);
    for (const r of list) used.set(r.key, r);
    const ends = { from: graph.tile(a), to: graph.tile(b), ticks, needs: list };
    if (cast) legs.push({ kind: "teleport", name: cast.name, spell: cast.spell, ...ends });
    else {
      const [verb, thing] = acts[links[by + 3]];
      legs.push({ kind: "link", verb, thing, ...ends });
    }
  }
  return { ticks: Math.ceil(cost[goal] / 2), tiles, from: graph.tile(start), to: graph.tile(goal), legs, needs: [...used.values()] };
}
