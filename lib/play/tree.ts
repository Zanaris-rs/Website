/**
 * The pane tree: how one tab is arranged.
 *
 * The same model as Zanaris Kit's (`src/main/paneTree.ts` there), so the
 * browser window and the desktop one behave alike: a tab is a tree of
 * leaves (panes) and splits. A split runs along one axis and shares it between
 * its children by fractions. Every gesture is an operation here:
 *
 * - dragging a seam moves the two panes either side of it (`setFraction`);
 * - dropping a pane on another's edge moves it beside that one (`movePane`),
 *   and in its middle swaps the two (`swapPanes`);
 * - opening something puts a new pane beside one (`insertPane`) or adds a
 *   column (`appendColumn`);
 * - closing gives the pane's share to its neighbours (`closePane`).
 *
 * Pure, so every rule can be tested without a DOM. Two properties are kept
 * after every change, as in the kit: a split with one child is that child
 * (`collapse`), and a split never sits directly inside one running the same
 * way (`absorb`), so a seam always moves exactly the two panes beside it.
 */

import type { ToolId } from "./tools";

/** What a pane holds. The game is a pane like any other, with one rule: there is only ever one. */
export type Content = "game" | "empty" | ToolId;

export type Axis = "x" | "y";

/**
 * A pane. `reader` marks a tab's reading pane: the one places opened from the
 * other panes show in. It travels with the leaf, through drags and reloads.
 */
export type Leaf = { readonly kind: "leaf"; readonly id: string; readonly content: Content; readonly reader?: true };
export type Split = {
  readonly kind: "split";
  readonly id: string;
  readonly axis: Axis;
  readonly children: readonly Node[];
  readonly fractions: readonly number[];
};
export type Node = Leaf | Split;

/** A pane's edge, or its middle. */
export type Side = "left" | "right" | "top" | "bottom";
export type Zone = Side | "centre";

/** The px a pane keeps at least, on each axis. The game asks for more so its canvas stays usable. */
export const PANE_MIN = { x: 160, y: 96 } as const;
export const GAME_MIN = { x: 400, y: 300 } as const;
/** What the game's client draws at, with its controls under it: the size a fresh layout tries to give it. */
export const GAME_FIT = { x: 765, y: 503 + 28 } as const;
/** What a column keeps when a new one takes room beside it, so its panes stay readable. */
export const COLUMN_KEEP = 280;
/** The gap between two panes, which is also the handle that resizes them. */
export const SEAM = 6;
/** How far in from an edge, as a share of the pane, a drop still lands on that edge. */
export const DROP_EDGE_BAND = 0.25;

export function leaf(id: string, content: Content, reader = false): Leaf {
  return reader ? { kind: "leaf", id, content, reader: true } : { kind: "leaf", id, content };
}

/** Marks leaf `id` as its tab's reading pane, and no other. */
export function markReader(node: Node, id: string): Node {
  if (node.kind === "leaf") {
    if (node.id === id) return node.reader ? node : leaf(node.id, node.content, true);
    return node.reader ? leaf(node.id, node.content) : node;
  }
  return { ...node, children: node.children.map((c) => markReader(c, id)) };
}

/** The tab's reading pane, if it has one. */
export function readerOf(node: Node): Leaf | null {
  return leaves(node).find((l) => l.reader) ?? null;
}

export function split(id: string, axis: Axis, children: Node[], fractions: number[]): Split {
  return { kind: "split", id, axis, children, fractions };
}

// --- reading ---------------------------------------------------------------------

export function leaves(node: Node): Leaf[] {
  return node.kind === "leaf" ? [node] : node.children.flatMap(leaves);
}

export function findLeaf(node: Node, id: string): Leaf | null {
  return leaves(node).find((l) => l.id === id) ?? null;
}

export function leafHolding(node: Node, content: Content): Leaf | null {
  return leaves(node).find((l) => l.content === content) ?? null;
}

export function nodeIds(node: Node): string[] {
  return node.kind === "leaf" ? [node.id] : [node.id, ...node.children.flatMap(nodeIds)];
}

/** The smallest a node can be drawn along `axis`, seams included. */
export function minimumOf(node: Node, axis: Axis): number {
  if (node.kind === "leaf") return node.content === "game" ? GAME_MIN[axis] : PANE_MIN[axis];
  const mins = node.children.map((c) => minimumOf(c, axis));
  if (node.axis === axis) return mins.reduce((a, b) => a + b, 0) + SEAM * (node.children.length - 1);
  return Math.max(...mins);
}

/** The split a leaf sits in directly, or null when the leaf is the whole tree. */
export function parentOf(node: Node, id: string): Split | null {
  if (node.kind === "leaf") return null;
  if (node.children.some((c) => c.id === id)) return node;
  for (const child of node.children) {
    const found = parentOf(child, id);
    if (found) return found;
  }
  return null;
}

/** Which zone of a rect a point is over: the nearest edge within the band, the middle otherwise. */
export function zoneAt(rect: { x: number; y: number; width: number; height: number }, x: number, y: number): Zone {
  if (rect.width <= 0 || rect.height <= 0) return "centre";
  const across = (x - rect.x) / rect.width;
  const down = (y - rect.y) / rect.height;
  const edges: [Zone, number][] = [
    ["left", across],
    ["right", 1 - across],
    ["top", down],
    ["bottom", 1 - down],
  ];
  const [zone, distance] = edges.reduce((best, edge) => (edge[1] < best[1] ? edge : best));
  return distance < DROP_EDGE_BAND ? zone : "centre";
}

export type Rect = { x: number; y: number; width: number; height: number };

/**
 * Where every leaf is drawn when the tree fills `box`: the same arithmetic as
 * the page's flex rows and columns (seams taken off, then shared by fraction).
 * It lets a preview show where something will end up before anything moves.
 */
export function rectsOf(node: Node, box: Rect, out = new Map<string, Rect>()): Map<string, Rect> {
  if (node.kind === "leaf") {
    out.set(node.id, box);
    return out;
  }
  const across = node.axis === "x";
  const gross = (across ? box.width : box.height) - SEAM * (node.children.length - 1);
  let at = across ? box.x : box.y;
  node.children.forEach((child, i) => {
    const length = gross * node.fractions[i];
    rectsOf(child, across ? { x: at, y: box.y, width: length, height: box.height } : { x: box.x, y: at, width: box.width, height: length }, out);
    at += length + SEAM;
  });
  return out;
}

// --- changing -----------------------------------------------------------------------

function along(side: Side): { axis: Axis; after: boolean } {
  return { axis: side === "left" || side === "right" ? "x" : "y", after: side === "right" || side === "bottom" };
}

/**
 * Puts `added` beside the leaf `id`. Along the grain of the leaf's split it
 * becomes a sibling taking half the leaf's share, so the tree stays flat;
 * across it, the leaf and `added` nest in a new split named `splitId`.
 */
function insertBeside(node: Node, id: string, axis: Axis, after: boolean, added: Node, splitId: string): Node {
  if (node.kind === "leaf") {
    if (node.id !== id) return node;
    return split(splitId, axis, after ? [node, added] : [added, node], [0.5, 0.5]);
  }
  if (node.axis === axis) {
    const at = node.children.findIndex((c) => c.kind === "leaf" && c.id === id);
    if (at >= 0) {
      const half = node.fractions[at] / 2;
      const cut = after ? at + 1 : at;
      return {
        ...node,
        children: [...node.children.slice(0, cut), added, ...node.children.slice(cut)],
        fractions: [...node.fractions.slice(0, at), half, half, ...node.fractions.slice(at + 1)],
      };
    }
  }
  return { ...node, children: node.children.map((c) => insertBeside(c, id, axis, after, added, splitId)) };
}

/** A new pane holding `content` on `side` of the leaf `to`. The tree itself when `to` is not in it. */
export function insertPane(node: Node, to: string, side: Side, ids: { leafId: string; splitId: string }, content: Content): Node {
  if (!findLeaf(node, to)) return node;
  const { axis, after } = along(side);
  return insertBeside(node, to, axis, after, leaf(ids.leafId, content), ids.splitId);
}

/**
 * A new pane on `side` of any node, a leaf or a whole split: how a closed pane
 * goes back beside what it sat next to, even after that was rearranged.
 */
export function insertNear(node: Node, to: string, side: Side, ids: { leafId: string; splitId: string }, content: Content, share = 0.5): Node {
  if (!nodeIds(node).includes(to)) return node;
  const { axis, after } = along(side);
  const added = leaf(ids.leafId, content);
  const go = (n: Node): Node => {
    if (n.id === to) return split(ids.splitId, axis, after ? [n, added] : [added, n], after ? [1 - share, share] : [share, 1 - share]);
    if (n.kind === "leaf") return n;
    if (n.axis === axis) {
      const at = n.children.findIndex((c) => c.id === to);
      if (at >= 0) {
        const mine = n.fractions[at] * share;
        const theirs = n.fractions[at] - mine;
        const cut = after ? at + 1 : at;
        const pair = after ? [theirs, mine] : [mine, theirs];
        return { ...n, children: [...n.children.slice(0, cut), added, ...n.children.slice(cut)], fractions: [...n.fractions.slice(0, at), ...pair, ...n.fractions.slice(at + 1)] };
      }
    }
    return absorb({ ...n, children: n.children.map(go) });
  };
  return absorb(go(node));
}

function besideAlready(node: Node, from: string, to: string, axis: Axis, after: boolean): boolean {
  if (node.kind === "leaf") return false;
  if (node.axis === axis) {
    const at = node.children.findIndex((c) => c.kind === "leaf" && c.id === to);
    if (at >= 0) {
      const neighbour = node.children[after ? at + 1 : at - 1];
      return neighbour?.kind === "leaf" && neighbour.id === from;
    }
  }
  return node.children.some((c) => besideAlready(c, from, to, axis, after));
}

/**
 * Moves the leaf `from` to `side` of the leaf `to`, keeping its id (a page pane
 * keeps its place in its own history; the game keeps its frame). The tree
 * itself when there is nothing to do.
 */
export function movePane(node: Node, from: string, to: string, side: Side, splitId: string): Node {
  const moving = findLeaf(node, from);
  if (from === to || !moving || !findLeaf(node, to)) return node;
  const { axis, after } = along(side);
  if (besideAlready(node, from, to, axis, after)) return node;
  return insertBeside(removeLeaf(node, from), to, axis, after, moving, splitId);
}

/** Trades the places of two leaves; everything else stays where it is. */
export function swapPanes(node: Node, a: string, b: string): Node {
  if (a === b) return node;
  const left = findLeaf(node, a);
  const right = findLeaf(node, b);
  if (!left || !right) return node;
  const traded = (n: Node): Node => {
    if (n.kind === "split") return { ...n, children: n.children.map(traded) };
    if (n.id === a) return right;
    if (n.id === b) return left;
    return n;
  };
  return traded(node);
}

/** Puts something else in a leaf, keeping its place and id. */
export function setContent(node: Node, id: string, content: Content): Node {
  if (node.kind === "leaf") return node.id === id ? leaf(id, content, node.reader === true) : node;
  return { ...node, children: node.children.map((c) => setContent(c, id, content)) };
}

/**
 * A new column down the tree's right edge, asking for `preferred` px of
 * `width` but never more than an even share. The room comes out of the other
 * columns first, down to their minimum, and only the rest out of the game's:
 * opening something never squeezes the game more than it has to.
 */
export function appendColumn(node: Node, content: Content, width: number, ids: { leafId: string; splitId: string }, preferred = 340, cap?: number): Node {
  const row = node.kind === "split" && node.axis === "x" ? node : null;
  const columns = row ? row.children.length : 1;
  const gross = width - SEAM * columns;
  const even = 1 / (columns + 1);
  const share = gross > 0 ? Math.min(preferred / gross, cap ?? even) : even;
  const added = leaf(ids.leafId, content);
  if (!row) return split(ids.splitId, "x", [node, added], [1 - share, share]);
  const spared = row.children.map((c) => leafHolding(c, "game") === null);
  const spare = row.fractions.reduce((sum, f, i) => (spared[i] ? sum + f : sum), 0);
  // A column keeps room for its panes to be read, not just their minimum.
  const floor = row.children.reduce((sum, c, i) => (spared[i] ? sum + Math.max(minimumOf(c, "x"), COLUMN_KEEP) : sum), 0) / Math.max(gross, 1);
  const fromSpare = Math.min(share, Math.max(0, spare - floor));
  const rest = 1 - spare;
  const fromRest = share - fromSpare;
  const fractions = row.fractions.map((f, i) =>
    spared[i] ? (spare > 0 ? (f * (spare - fromSpare)) / spare : f) : rest > 0 ? (f * (rest - fromRest)) / rest : f,
  );
  return { ...row, children: [...row.children, added], fractions: [...fractions, share] };
}

/**
 * A new pane under the leaf `under` in the column it sits in, taking an even
 * share of that column (the others give up room in proportion) rather than
 * half of one pane, so a column filled from the bar stays even. Where the leaf
 * is in no column, it and the new pane split its room.
 */
export function stackBelow(node: Node, under: string, ids: { leafId: string; splitId: string }, content: Content, wanted?: number): Node {
  const column = parentOf(node, under);
  if (!column || column.axis !== "y") return wanted === undefined ? insertPane(node, under, "bottom", ids, content) : insertNear(node, under, "bottom", ids, content, wanted);
  const at = column.children.findIndex((c) => c.id === under);
  const share = Math.max(1 / (column.children.length + 1), wanted ?? 0);
  const replaced: Split = {
    ...column,
    children: [...column.children.slice(0, at + 1), leaf(ids.leafId, content), ...column.children.slice(at + 1)],
    fractions: [...column.fractions.slice(0, at + 1).map((f) => f * (1 - share)), share, ...column.fractions.slice(at + 1).map((f) => f * (1 - share))],
  };
  const swap = (n: Node): Node => (n.kind === "leaf" ? n : n.id === column.id ? replaced : { ...n, children: n.children.map(swap) });
  return swap(node);
}

/** A new column down the tree's left edge, `share` of it: where the game goes when it joins a tab. */
export function prependColumn(node: Node, added: Leaf, share: number, splitId: string): Node {
  if (node.kind === "split" && node.axis === "x") {
    return { ...node, children: [added, ...node.children], fractions: [share, ...node.fractions.map((f) => f * (1 - share))] };
  }
  return split(splitId, "x", [added, node], [share, 1 - share]);
}

function collapse(node: Node): Node {
  if (node.kind === "leaf" || node.children.length !== 1) return node;
  return node.children[0];
}

function absorb(node: Node): Node {
  if (node.kind === "leaf" || !node.children.some((c) => c.kind === "split" && c.axis === node.axis)) return node;
  const children: Node[] = [];
  const fractions: number[] = [];
  node.children.forEach((child, i) => {
    const share = node.fractions[i];
    if (child.kind === "split" && child.axis === node.axis) {
      children.push(...child.children);
      fractions.push(...child.fractions.map((f) => f * share));
    } else {
      children.push(child);
      fractions.push(share);
    }
  });
  return { ...node, children, fractions };
}

/** Takes a leaf out and gives its share to its siblings. The last leaf of a tree becomes an empty one. */
function removeLeaf(node: Node, id: string): Node {
  if (node.kind === "leaf") return node.id === id ? leaf(node.id, "empty") : node;
  const at = node.children.findIndex((c) => c.kind === "leaf" && c.id === id);
  if (at < 0) return collapse(absorb({ ...node, children: node.children.map((c) => removeLeaf(c, id)) }));
  const children = node.children.filter((_, i) => i !== at);
  const kept = node.fractions.filter((_, i) => i !== at);
  const total = kept.reduce((a, b) => a + b, 0);
  return collapse(absorb({ ...node, children, fractions: kept.map((f) => f / total) }));
}

/** Closes a pane: its neighbours share its room. Closing the only pane leaves an empty one. */
export function closePane(node: Node, id: string): Node {
  return removeLeaf(node, id);
}

/**
 * Moves one seam: child `index` of the split takes `fraction` of it and child
 * `index + 1` takes the difference, each kept at its minimum. `gross` is the px
 * the split divides, seams taken off, which is what turns minimums into
 * fractions.
 */
export function setFraction(node: Node, splitId: string, index: number, fraction: number, gross: number): Node {
  if (node.kind === "leaf") return node;
  if (node.id !== splitId) return { ...node, children: node.children.map((c) => setFraction(c, splitId, index, fraction, gross)) };
  const here = node.children[index];
  const next = node.children[index + 1];
  if (!here || !next || gross <= 0) return node;
  const pair = node.fractions[index] + node.fractions[index + 1];
  const lower = minimumOf(here, node.axis) / gross;
  const upper = pair - minimumOf(next, node.axis) / gross;
  if (lower > upper) return node;
  const settled = Math.min(Math.max(fraction, lower), upper);
  const fractions = [...node.fractions];
  fractions[index] = settled;
  fractions[index + 1] = pair - settled;
  return { ...node, fractions };
}

/** Gives every child of a split the same share. */
export function evenOut(node: Node, splitId: string): Node {
  if (node.kind === "leaf") return node;
  if (node.id === splitId) return { ...node, fractions: node.children.map(() => 1 / node.children.length) };
  return { ...node, children: node.children.map((c) => evenOut(c, splitId)) };
}

// --- reading back what was stored ----------------------------------------------------

/**
 * A stored tree, checked node by node, or null. `content` decides each leaf's
 * content (it may turn one into "empty"); ids must be unique and well formed.
 */
export function readNode(value: unknown, content: (raw: unknown) => Content, seen = new Set<string>(), depth = 0): Node | null {
  if (depth > 8 || typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== "string" || !/^[ps]\d{1,6}$/.test(v.id) || seen.has(v.id)) return null;
  seen.add(v.id);
  if (v.kind === "leaf") return v.id.startsWith("p") ? leaf(v.id, content(v.content), v.reader === true) : null;
  if (v.kind !== "split" || !v.id.startsWith("s") || (v.axis !== "x" && v.axis !== "y")) return null;
  if (!Array.isArray(v.children) || !Array.isArray(v.fractions) || v.children.length < 2 || v.children.length > 10) return null;
  if (v.fractions.length !== v.children.length) return null;
  const fractions = v.fractions.map((f) => (typeof f === "number" && Number.isFinite(f) && f > 0 ? f : NaN));
  if (fractions.some(Number.isNaN)) return null;
  const children: Node[] = [];
  for (const c of v.children) {
    const child = readNode(c, content, seen, depth + 1);
    if (!child) return null;
    children.push(child);
  }
  const total = fractions.reduce((a, b) => a + b, 0);
  return absorb(split(v.id, v.axis, children, fractions.map((f) => f / total)));
}
