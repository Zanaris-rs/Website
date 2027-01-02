/**
 * Tabs, and the rule that keeps the game safe.
 *
 * `/play` is Zanaris Kit's window drawn in a browser. A **tab** is one
 * arrangement of panes: a pane tree (`tree.ts`), the kit's model, so panes are
 * dragged, dropped and resized the same way in both.
 *
 * **The game is a pane, and there is only ever one.** It lives in at most one
 * tab's tree. Nothing here removes it or makes a second one except the
 * functions named for it, each a thing a person asked for: `closeGame`,
 * `closeTab` on the tab holding it (after the caller confirmed), `startGame`,
 * and `moveGameHere`. Moving it, within a tab or between tabs, keeps its leaf
 * id, and the page draws one game frame for its whole life over wherever that
 * leaf is, so a move never reloads it. `layout.test.ts` holds every other
 * operation to leaving the game where it is.
 *
 * Opening never replaces anything unless asked. A place (the Square, a log,
 * a page) opens in a pane of its own (`openBeside`): it halves the biggest
 * place pane, to the right when two readable panes fit across, else below,
 * and never the game or chat; with no room, the caller opens it in a new
 * tab. A link moves its own pane on only when asked (`openAddress`'s `into`).
 * The game's helpers (chat, timers, worlds) go where `whereWouldOpen` says:
 *
 *   1. if it is already open in this tab, there (it is shown, not opened twice);
 *   2. an empty pane in this tab, if there is one;
 *   3. under the last pane of the column on the tab's right, while that column
 *      has fewer than `STACK_MAX` panes, fits another, and isn't the game's;
 *   4. a new column on the right, if one fits;
 *   5. under the tallest pane that can still be halved.
 *
 * Only when the window cannot fit another pane at all is the answer "full".
 */

import { nameFrom } from "@/lib/adventurer-log/name";

import { BAR_TOOLS, isToolId, toolName, type ToolId } from "./tools";
import { addressOfTool, nameOfView, toolForAddress, viewOf } from "./views";
import {
  GAME_FIT,
  GAME_MIN,
  PANE_HEADER,
  insertNear,
  parentOf,
  rectsOf,
  type Rect,
  type Content,
  type Leaf,
  type Node,
  type Side,
  type Zone,
  PANE_MIN,
  SEAM,
  appendColumn,
  closePane,
  evenOut,
  findLeaf,
  insertPane,
  leaf,
  leafHolding,
  leaves,
  minimumOf,
  movePane,
  nodeIds,
  prependColumn,
  readNode,
  setContent,
  setPages,
  setFraction,
  split,
  stackBelow,
  swapPanes,
} from "./tree";

export { BAR_TOOLS, toolName, type ToolId };

/**
 * A tab. Its name follows what it holds (`tabTitle`) until somebody names it
 * (`named`), and from then on is theirs.
 */
export type Tab = { readonly id: string; readonly name: string; readonly root: Node; readonly named?: true };

export type State = {
  readonly tabs: readonly Tab[];
  readonly active: string;
  /** The next number for a tab, pane or split id. */
  readonly nextId: number;
};

/** The px a tab's panes are laid out in. Placement needs it to know what fits. */
export type Size = { readonly width: number; readonly height: number };

/** The most panes stacked in the right-hand column before a new column starts. */
export const STACK_MAX = 4;

// --- layouts ------------------------------------------------------------------

/** A pane of pages written down: its pages in order, and the one it shows. */
export type PagesSpec = { readonly pages: readonly ToolId[]; readonly shown: ToolId };

/** A layout, written compactly: a content, a pane of pages, or a split of [spec, share] pairs. */
export type Spec = Content | PagesSpec | { readonly axis: "x" | "y"; readonly children: readonly (readonly [Spec, number])[] };

/** A spec that is one pane: its content, or the page it shows. */
export function specContent(spec: Spec): Content | null {
  if (typeof spec === "string") return spec;
  return "pages" in spec ? spec.shown : null;
}

export type Layout = { readonly id: string; readonly name: string; readonly holds: string; readonly spec: Spec };

const col = (...children: [Spec, number][]): Spec => ({ axis: "y", children });
const row = (...children: [Spec, number][]): Spec => ({ axis: "x", children });

export const LAYOUTS: readonly Layout[] = [
  { id: "play", name: "Play", holds: "game, chat, the Square", spec: row([col(["game", 0.72], ["chat", 0.28]), 0.6], ["community", 0.4]) },
  { id: "skilling", name: "Skilling", holds: "game, timers, hiscores", spec: row(["game", 0.7], [col(["timers", 0.5], ["hiscores", 0.5]), 0.3]) },
  { id: "exploring", name: "Exploring", holds: "game, chat, map", spec: row([col(["game", 0.75], ["chat", 0.25]), 0.62], ["map", 0.38]) },
  // The Square already shows the top of the hiscores, the records, recent
  // logs and clans, each with a link to the whole list: beside it go the two
  // things it doesn't show.
  { id: "community", name: "Community", holds: "the Square, chat, news", spec: row(["community", 0.55], [col(["chat", 0.6], ["news", 0.4]), 0.45]) },
  { id: "empty", name: "Empty", holds: "nothing yet", spec: "empty" },
];

export function layoutById(id: string): Layout | null {
  return LAYOUTS.find((l) => l.id === id) ?? null;
}

function build(spec: Spec, ids: { next: number }): Node {
  if (typeof spec === "string") return leaf(`p${ids.next++}`, spec);
  if ("pages" in spec) return leaf(`p${ids.next++}`, spec.shown, spec.pages);
  const id = `s${ids.next++}`;
  return split(
    id,
    spec.axis,
    spec.children.map(([c]) => build(c, ids)),
    spec.children.map(([, f]) => f),
  );
}

/** A tab's shape written down as a layout, with the game kept as a place. */
export function specOf(node: Node): Spec {
  if (node.kind === "leaf") return node.pages && isPlace(node.content) ? { pages: node.pages, shown: node.content as ToolId } : node.content;
  return { axis: node.axis, children: node.children.map((c, i) => [specOf(c), node.fractions[i]] as const) };
}

// --- the starting state ---------------------------------------------------------------

/** A first visit: one Play tab with the game in it. */
export function initialState(): State {
  const ids = { next: 2 };
  const root = build(LAYOUTS[0].spec, ids);
  return { tabs: [{ id: "t1", name: "Play", root }], active: "t1", nextId: ids.next };
}

export function activeTab(state: State): Tab {
  return state.tabs.find((t) => t.id === state.active) ?? state.tabs[0];
}

export function tabById(state: State, id: string): Tab | null {
  return state.tabs.find((t) => t.id === id) ?? null;
}

/** The tab the game is in, or null when it is closed. */
export function gameTab(state: State): Tab | null {
  return state.tabs.find((t) => leafHolding(t.root, "game") !== null) ?? null;
}

/** The game's pane, wherever it is. Its id never changes while it runs. */
export function gameLeaf(state: State): Leaf | null {
  for (const t of state.tabs) {
    const found = leafHolding(t.root, "game");
    if (found) return found;
  }
  return null;
}

function replaceRoot(state: State, tabId: string, root: Node): State {
  return { ...state, tabs: state.tabs.map((t) => (t.id === tabId ? { ...t, root } : t)) };
}

function take(state: State, count: number): { ids: number[]; state: State } {
  const ids = Array.from({ length: count }, (_, i) => state.nextId + i);
  return { ids, state: { ...state, nextId: state.nextId + count } };
}

/**
 * Takes a leaf out of a tab that it is leaving for another. A tab never ends up
 * with nothing, so when it was the tab's only pane an empty one is left, under
 * a new id: the leaf keeps its own id where it goes.
 */
function lift(state: State, root: Node, id: string): { root: Node; state: State } {
  if (root.kind === "leaf" && root.id === id) {
    const { ids, state: next } = take(state, 1);
    return { root: leaf(`p${ids[0]}`, "empty"), state: next };
  }
  return { root: closePane(root, id), state };
}

function replaceLeaf(node: Node, id: string, by: Leaf): Node {
  if (node.kind === "leaf") return node.id === id ? by : node;
  return { ...node, children: node.children.map((c) => replaceLeaf(c, id, by)) };
}

// --- opening a tool ---------------------------------------------------------------

export type Placement =
  | { readonly kind: "already"; readonly leafId: string }
  /** `matched`: a link went to another pane of its kind (`openAddress`'s `match`), not the one it was clicked in. */
  | { readonly kind: "fill"; readonly leafId: string; readonly matched?: true }
  | { readonly kind: "split"; readonly leafId: string; readonly side: "right" | "bottom" }
  | { readonly kind: "below"; readonly leafId: string }
  | { readonly kind: "column" }
  | { readonly kind: "full" };

/** The right-hand column and its last pane, when the tab ends in a column that isn't the game's. */
function rightColumn(root: Node): { column: Node; last: Leaf } | null {
  if (root.kind !== "split" || root.axis !== "x") return null;
  const column = root.children[root.children.length - 1];
  if (leafHolding(column, "game")) return null;
  if (column.kind === "leaf") return { column, last: column };
  if (column.axis !== "y") return null;
  const last = column.children[column.children.length - 1];
  return last.kind === "leaf" ? { column, last } : null;
}

/** The px height the leaf `id` is drawn at, in a tree `height` px tall. -1 when it isn't there. */
function heightOf(node: Node, id: string, height: number): number {
  if (node.kind === "leaf") return node.id === id ? height : -1;
  const gross = node.axis === "y" ? height - SEAM * (node.children.length - 1) : height;
  for (let i = 0; i < node.children.length; i++) {
    const h = heightOf(node.children[i], id, node.axis === "y" ? gross * node.fractions[i] : height);
    if (h >= 0) return h;
  }
  return -1;
}

/**
 * Where `tool` would go in the active tab, without changing anything (the
 * list at the top of this file). `size` is the px the tab is drawn in.
 */
export function whereWouldOpen(state: State, tool: ToolId, size: Size): Placement {
  const root = activeTab(state).root;
  const open = leafHolding(root, tool);
  if (open) return { kind: "already", leafId: open.id };
  const empty = leafHolding(root, "empty");
  if (empty) return { kind: "fill", leafId: empty.id };

  const right = rightColumn(root);
  if (right) {
    const stacked = right.column.kind === "leaf" ? 1 : right.column.children.length;
    if (stacked < STACK_MAX && minimumOf(right.column, "y") + SEAM + PANE_MIN.y <= size.height) {
      return { kind: "below", leafId: right.last.id };
    }
  }
  if (minimumOf(root, "x") + SEAM + PANE_MIN.x <= size.width && gameFits(root, appendColumn(root, tool, size.width, { leafId: "p0", splitId: "s0" }), size)) {
    return { kind: "column" };
  }

  const tallest = leaves(root)
    .filter((l) => l.content !== "game")
    .map((l) => ({ l, h: heightOf(root, l.id, size.height) }))
    .filter(({ h }) => h >= PANE_MIN.y * 2 + SEAM)
    .sort((a, b) => b.h - a.h)[0];
  return tallest ? { kind: "below", leafId: tallest.l.id } : { kind: "full" };
}

export type Opened = { readonly state: State; readonly placement: Placement; readonly leafId: string | null };

/**
 * A tool this tab already holds, shown: it may be one of a pane's pages,
 * open behind another, and "already open" means the player should see it.
 */
function showHeld(state: State, leafId: string, tool: ToolId): State {
  const tab = activeTab(state);
  const held = findLeaf(tab.root, leafId);
  if (!held || held.content === tool) return state;
  return replaceRoot(state, tab.id, setContent(tab.root, leafId, tool));
}

/** Opens `tool` in the active tab where `whereWouldOpen` says. Never replaces anything. */
export function openTool(state: State, tool: ToolId, size: Size): Opened {
  const placement = whereWouldOpen(state, tool, size);
  const tab = activeTab(state);
  switch (placement.kind) {
    case "already":
      return { state: showHeld(state, placement.leafId, tool), placement, leafId: placement.leafId };
    case "fill":
      return { state: replaceRoot(state, tab.id, setContent(tab.root, placement.leafId, tool)), placement, leafId: placement.leafId };
    case "below": {
      const { ids, state: next } = take(state, 2);
      const leafId = `p${ids[0]}`;
      const root = stackBelow(tab.root, placement.leafId, { leafId, splitId: `s${ids[1]}` }, tool);
      return { state: replaceRoot(next, tab.id, root), placement, leafId };
    }
    case "column": {
      const { ids, state: next } = take(state, 2);
      const leafId = `p${ids[0]}`;
      const root = appendColumn(tab.root, tool, size.width, { leafId, splitId: `s${ids[1]}` });
      return { state: replaceRoot(next, tab.id, root), placement, leafId };
    }
    case "split":
    case "full":
      return { state, placement, leafId: null };
  }
}

/** The least a place pane is drawn at when it shares its room with a new one: still readable. */
export const READ_MIN = { x: 320, y: 200 } as const;

/** The game's helpers: they open where `whereWouldOpen` says, beside the game, not in a place's room. */
const HELPERS: ReadonlySet<Content> = new Set(["game", "chat", "timers", "worlds"]);

/** A pane that shows a place (the Square, a log, a page), as opposed to the game, its helpers, or nothing. */
export function isPlace(content: Content): boolean {
  return content !== "empty" && !HELPERS.has(content);
}

/**
 * Opens `tool` in a pane of its own (B: a click in the sidebar, Open in new
 * pane). Shown, not opened twice, when the tab already has it; an empty pane
 * takes it. Otherwise it halves a place pane, never the game or chat: the
 * one `near` names, else the biggest. It goes to the right when that pane is
 * wide enough for two readable panes, else below; `side` asks for one.
 * "full" when it would leave a pane unreadable, so the caller opens it in a
 * new tab. A tab with no place pane opens it as `openTool` would.
 */
export function openBeside(state: State, tool: ToolId, size: Size, opts: { side?: "right" | "bottom"; near?: string } = {}): Opened {
  const tab = activeTab(state);
  const open = leafHolding(tab.root, tool);
  if (open) return { state: showHeld(state, open.id, tool), placement: { kind: "already", leafId: open.id }, leafId: open.id };
  const empty = leafHolding(tab.root, "empty");
  if (empty && !opts.side) return { state: replaceRoot(state, tab.id, setContent(tab.root, empty.id, tool)), placement: { kind: "fill", leafId: empty.id }, leafId: empty.id };

  const rects = rectsOf(tab.root, { x: 0, y: 0, width: size.width, height: size.height });
  const area = (l: Leaf) => {
    const r = rects.get(l.id);
    return r ? r.width * r.height : 0;
  };
  const fits = (l: Leaf, side: "right" | "bottom") => {
    const r = rects.get(l.id);
    if (!r) return false;
    return side === "right" ? r.width >= READ_MIN.x * 2 + SEAM : r.height >= READ_MIN.y * 2 + SEAM;
  };
  const sideFor = (l: Leaf) => (opts.side ? (fits(l, opts.side) ? opts.side : null) : fits(l, "right") ? "right" : fits(l, "bottom") ? "bottom" : null);

  const near = opts.near ? findLeaf(tab.root, opts.near) : null;
  const places = leaves(tab.root).filter((l) => isPlace(l.content)).sort((a, b) => area(b) - area(a));
  if (!near && places.length === 0) return openTool(state, tool, size);
  const candidates = near && near.content !== "game" ? [near, ...places.filter((l) => l.id !== near.id)] : places;
  for (const target of candidates) {
    const side = sideFor(target);
    if (!side) continue;
    const { ids, state: next } = take(state, 2);
    const leafId = `p${ids[0]}`;
    const root = insertPane(tab.root, target.id, side, { leafId, splitId: `s${ids[1]}` }, tool);
    return { state: replaceRoot(next, tab.id, root), placement: { kind: "split", leafId: target.id, side }, leafId };
  }
  return { state, placement: { kind: "full" }, leafId: null };
}

/**
 * A link clicked in the pane `from`, to go to the pane that shows its kind of
 * place (`openAddress`'s `match`). `used` says when each pane was last used,
 * higher being later; `you` is the signed-in name, whose own log is a kind of
 * its own.
 */
export type Match = { readonly from: string; readonly used?: Readonly<Record<string, number>>; readonly you?: string | null };

/**
 * The kind of place an address is, for finding the pane it belongs in: a
 * native view's kind, with your own log apart from everyone else's, so a
 * stranger's log never replaces yours. Null for anything else.
 */
export function matchKind(address: string, you?: string | null): string | null {
  const view = viewOf(address);
  if (!view) return null;
  if (view.kind === "log" && you && view.key === nameFrom(you)) return "your-log";
  return view.kind;
}

/**
 * Where a link to `address`, clicked in `match.from`, goes:
 *
 *   1. that pane itself, when it already shows this kind of place;
 *   2. else the pane of this kind used last in the tab;
 *   3. else that pane itself, as a link always went (never the game or a helper).
 *
 * Null when none of these is a place pane, so the caller opens it beside.
 */
export function matchingPane(root: Node, address: string, match: Match): Leaf | null {
  const kind = matchKind(address, match.you);
  const from = findLeaf(root, match.from);
  const kindOf = (l: Leaf) => {
    if (!isPlace(l.content)) return null;
    const at = addressOfTool(l.content as ToolId);
    return at === null ? null : matchKind(at, match.you);
  };
  if (kind !== null) {
    if (from && kindOf(from) === kind) return from;
    const used = match.used ?? {};
    const same = leaves(root)
      .filter((l) => l.id !== match.from && kindOf(l) === kind)
      .sort((a, b) => (used[b.id] ?? 0) - (used[a.id] ?? 0));
    if (same[0]) return same[0];
  }
  return from && isPlace(from.content) ? from : null;
}

/**
 * A pane kept in the tab that shows the kind of place `address` is, other
 * than `match.from`: the one used last. Where a link to that kind goes instead
 * of the Look (`linkGoes` "kept"). Null when the tab keeps none.
 */
export function keptOfKind(root: Node, address: string, match: Match): Leaf | null {
  const kind = matchKind(address, match.you);
  if (kind === null) return null;
  const used = match.used ?? {};
  const same = leaves(root)
    .filter((l) => {
      if (l.id === match.from || !isPlace(l.content)) return false;
      const at = addressOfTool(l.content as ToolId);
      return at !== null && matchKind(at, match.you) === kind;
    })
    .sort((a, b) => (used[b.id] ?? 0) - (used[a.id] ?? 0));
  return same[0] ?? null;
}

/**
 * Opens an address in the active tab. Already open: shown. `into`, the pane
 * a link was clicked in, moves on to it (its back arrow returns). The same
 * place on another page (Records on another length) moves on in its own
 * pane. Anything else opens as `openBeside`, in a pane of its own.
 */
export function openAddress(state: State, address: string, size: Size, opts: { into?: string; match?: Match; side?: "right" | "bottom"; near?: string } = {}): Opened {
  const tool = toolForAddress(address);
  const tab = activeTab(state);
  const open = leafHolding(tab.root, tool);
  if (open) return { state: showHeld(state, open.id, tool), placement: { kind: "already", leafId: open.id }, leafId: open.id };
  const fill = (l: Leaf): Opened => ({ state: replaceRoot(state, tab.id, setContent(tab.root, l.id, tool)), placement: { kind: "fill", leafId: l.id }, leafId: l.id });
  const into = opts.into ? findLeaf(tab.root, opts.into) : null;
  if (into && into.content !== "game") return fill(into);
  if (opts.match) {
    const target = matchingPane(tab.root, address, opts.match);
    if (target) {
      const r = fill(target);
      return target.id === opts.match.from ? r : { ...r, placement: { kind: "fill", leafId: target.id, matched: true } };
    }
  }
  const view = viewOf(address);
  if (view && !opts.side && !opts.near) {
    const same = leaves(tab.root).find((l) => {
      const at = l.content === "game" || l.content === "empty" ? null : addressOfTool(l.content);
      const shown = at === null ? null : viewOf(at);
      return shown !== null && shown.kind === view.kind && shown.key === view.key;
    });
    if (same) return fill(same);
  }
  return openBeside(state, tool, size, { side: opts.side, near: opts.near });
}

/**
 * Opens with `run` as though the pane holding `standIn` were empty: the
 * signed-out Welcome is there only until you open a place, which takes its
 * room instead of halving it. Kept only when the place really lands in that
 * pane; anything else (already open elsewhere, a link moving its own pane on)
 * runs against the tab as it was, Welcome and all. Helpers never take it.
 */
export function openOverStandIn(state: State, standIn: ToolId | null, tool: ToolId, run: (state: State) => Opened): Opened {
  const tab = activeTab(state);
  const held = standIn && tool !== standIn && isPlace(tool) ? leafHolding(tab.root, standIn) : null;
  if (!held || leafHolding(tab.root, tool)) return run(state);
  const r = run(replaceRoot(state, tab.id, setContent(tab.root, held.id, "empty")));
  return r.placement.kind === "fill" && r.leafId === held.id ? r : run(state);
}

/**
 * Where clicking `tool` in the sidebar puts it (`openFromList`): what the
 * dashed box and the hints say, so they never disagree with the click.
 */
export function whereOpens(state: State, tool: ToolId, size: Size): Placement {
  return openFromList(state, tool, size).placement;
}

/**
 * Opens what a click in the sidebar (or a bar's button) names: a helper of
 * the game beside it, a place in a pane of its own.
 */
export function openFromList(state: State, tool: ToolId, size: Size): Opened {
  if (HELPERS.has(tool)) return openTool(state, tool, size);
  const address = addressOfTool(tool);
  if (address !== null && viewOf(address) !== null) return openAddress(state, address, size);
  return openBeside(state, tool, size);
}


/**
 * Shows another tool in a pane that already holds one: a pane's back and
 * forward, and a view that moves itself on. Refused (the state as it was)
 * when the tool is open in another pane of the tab, which the caller points at.
 */
export function replaceContent(state: State, leafId: string, tool: ToolId): State {
  const tab = activeTab(state);
  const target = findLeaf(tab.root, leafId);
  if (!target || target.content === "game") return state;
  const open = leafHolding(tab.root, tool);
  if (open && open.id !== leafId) return state;
  return replaceRoot(state, tab.id, setContent(tab.root, leafId, tool));
}

/** Puts a tool in an empty pane; if it is already open elsewhere in the tab, that pane moves here. */
export function fillPane(state: State, leafId: string, tool: ToolId): State {
  const tab = activeTab(state);
  const target = findLeaf(tab.root, leafId);
  if (!target || target.content !== "empty") return state;
  const open = leafHolding(tab.root, tool);
  if (open) return showHeld(replaceRoot(state, tab.id, closePane(swapPanes(tab.root, open.id, leafId), leafId)), open.id, tool);
  return replaceRoot(state, tab.id, setContent(tab.root, leafId, tool));
}

// --- closing, moving, resizing panes ---------------------------------------------------

/** Closes a pane in the active tab. The game's pane goes only through `closeGame`. */
export function closeLeaf(state: State, leafId: string): State {
  const tab = activeTab(state);
  const target = findLeaf(tab.root, leafId);
  if (!target || target.content === "game") return state;
  return replaceRoot(state, tab.id, closePane(tab.root, leafId));
}

/** A closed pane, remembered so the close can be undone after other changes: what it held and what it sat beside. */
export type Closed = { readonly tabId: string; readonly content: ToolId | "empty"; /** Its pages, when it held several. */ readonly pages?: readonly ToolId[]; readonly beside: string; readonly side: Side; /** Its share of what it and its neighbour held together. */ readonly share: number };

export function closedFrom(state: State, leafId: string): Closed | null {
  const tab = activeTab(state);
  const target = findLeaf(tab.root, leafId);
  const parent = parentOf(tab.root, leafId);
  if (!target || !parent || target.content === "game") return null;
  const at = parent.children.findIndex((c) => c.id === leafId);
  const before = at > 0;
  const beside = parent.children[before ? at - 1 : at + 1].id;
  const side: Side = parent.axis === "x" ? (before ? "right" : "left") : before ? "bottom" : "top";
  const pair = parent.fractions[at] + parent.fractions[before ? at - 1 : at + 1];
  const pages = target.pages && target.pages.length > 1 ? target.pages : undefined;
  return { tabId: tab.id, content: target.content, ...(pages ? { pages } : {}), beside, side, share: parent.fractions[at] / pair };
}

/**
 * Puts a closed pane back, keeping everything done since: beside what it sat
 * next to if that is still there, else where the bar would open it. Shows its tab.
 */
export function reopen(state: State, closed: Closed, size: Size): { state: State; leafId: string | null } {
  const tab = tabById(state, closed.tabId) ?? activeTab(state);
  const shown = switchTab(state, tab.id);
  if (closed.content !== "empty") {
    const open = leafHolding(tab.root, closed.content);
    if (open) return { state: shown, leafId: open.id };
  }
  if (nodeIds(tab.root).includes(closed.beside)) {
    const { ids, state: next } = take(shown, 2);
    const leafId = `p${ids[0]}`;
    let root = insertNear(tab.root, closed.beside, closed.side, { leafId, splitId: `s${ids[1]}` }, closed.content, closed.share);
    // Its other pages too, those this tab hasn't opened since.
    if (closed.pages && closed.content !== "empty") {
      const back = closed.pages.filter((p) => p === closed.content || !leafHolding(tab.root, p));
      root = setPages(root, leafId, closed.content, back);
    }
    return { state: replaceRoot(next, tab.id, root), leafId };
  }
  if (closed.content === "empty") return { state: shown, leafId: null };
  const r = openTool(shown, closed.content, size);
  return r.placement.kind === "full" ? { state, leafId: null } : { state: r.state, leafId: r.leafId };
}

/**
 * Gives the game the room its client draws in (765x503 and its controls), from
 * the panes beside it, as far as their minimums allow. For a fresh layout in a
 * small window; once someone has sized things, their sizes stand.
 */
export function fitGame(state: State, size: Size, header = PANE_HEADER): State {
  return sizeGame(state, size, header, false);
}

/**
 * Sizes the game's pane to exactly the room its client draws in, bigger or
 * smaller, so the client shows whole with no scrollbars and no black around
 * it: a first visit, Reset, and the game pane's "Fit to the game". As far as
 * the panes beside it allow.
 */
export function fitGameExactly(state: State, size: Size, header = PANE_HEADER): State {
  return sizeGame(state, size, header, true);
}

/** Whether the game's pane, in a tab laid out at `size`, is the room `fitGameExactly` gives it, to the pixel. */
export function gameIsFitted(state: State, size: Size, header = PANE_HEADER): boolean {
  const tab = gameTab(state);
  const game = gameLeaf(state);
  if (!tab || !game) return false;
  const have = rectsOf(tab.root, { x: 0, y: 0, width: size.width, height: size.height }).get(game.id);
  return !!have && Math.abs(have.width - GAME_FIT.x) < 1 && Math.abs(have.height - GAME_FIT.y - header) < 1;
}

function sizeGame(state: State, size: Size, header: number, exact: boolean): State {
  const tab = gameTab(state);
  const game = gameLeaf(state);
  if (!tab || !game || tab.id !== state.active) return state;
  let root = tab.root;
  for (const [axis, need] of [["y", GAME_FIT.y + header], ["x", GAME_FIT.x]] as const) {
    const box = { x: 0, y: 0, width: size.width, height: size.height };
    const have = rectsOf(root, box).get(game.id);
    if (!have) continue;
    const short = need - (axis === "y" ? have.height : have.width);
    if (exact ? Math.abs(short) < 0.5 : short <= 0) continue;
    // The nearest split along this axis that holds the game.
    let child: string = game.id;
    let parent = parentOf(root, child);
    while (parent && parent.axis !== axis) {
      child = parent.id;
      parent = parentOf(root, child);
    }
    if (!parent) continue;
    const at = parent.children.findIndex((c) => c.id === child);
    const parentRect = boundsOf(root, parent.id, box);
    if (!parentRect) continue;
    const gross = (axis === "y" ? parentRect.height : parentRect.width) - SEAM * (parent.children.length - 1);
    const want = Math.max(0, Math.min(0.92, parent.fractions[at] + short / gross));
    if (at + 1 < parent.children.length) root = setFraction(root, parent.id, at, want, gross);
    else root = setFraction(root, parent.id, at - 1, parent.fractions[at - 1] + parent.fractions[at] - want, gross);
  }
  return root === tab.root ? state : replaceRoot(state, tab.id, root);
}

function boundsOf(root: Node, id: string, box: Rect): Rect | null {
  const rects = rectsOf(root, box);
  const inside = leaves(findNode(root, id) ?? root).map((l) => rects.get(l.id)!).filter(Boolean);
  if (!inside.length) return null;
  const x = Math.min(...inside.map((r) => r.x));
  const y = Math.min(...inside.map((r) => r.y));
  return { x, y, width: Math.max(...inside.map((r) => r.x + r.width)) - x, height: Math.max(...inside.map((r) => r.y + r.height)) - y };
}

function findNode(node: Node, id: string): Node | null {
  if (node.id === id) return node;
  if (node.kind === "leaf") return null;
  for (const c of node.children) {
    const f = findNode(c, id);
    if (f) return f;
  }
  return null;
}

/** What a drag is carrying: a pane of this tab, or a tool from the bar. */
export type DragSource = { readonly leafId: string } | { readonly tool: ToolId };

function sourceLeaf(root: Node, source: DragSource): string | null {
  return "leafId" in source ? (findLeaf(root, source.leafId) ? source.leafId : null) : (leafHolding(root, source.tool)?.id ?? null);
}

/**
 * Whether dropping `source` on `zone` of the leaf `to` would do anything. The
 * middle of a pane swaps two panes, or puts a new tool in an empty one; it
 * never puts a tool over something.
 */
export function canDrop(state: State, source: DragSource, to: string, zone: Zone, size?: Size): boolean {
  if (!canDropAnywhere(state, source, to, zone)) return false;
  return size ? gameFitsAfter(state, dropOn(state, source, to, zone).state, size) : true;
}

/**
 * Whether the game, if this tab has it, is still at least `GAME_MIN` after a
 * change. A drop never leaves it a sliver; one that would is refused, and the
 * page says why. (Unless it was already smaller: then it mustn't shrink.)
 */
export function gameFitsAfter(before: State, after: State, size: Size): boolean {
  return gameFits(activeTab(before).root, activeTab(after).root, size);
}

function gameFits(before: Node, after: Node, size: Size): boolean {
  const game = leafHolding(after, "game");
  if (!game) return true;
  const box = { x: 0, y: 0, width: size.width, height: size.height };
  const now = rectsOf(after, box).get(game.id);
  if (!now) return true;
  if (now.width >= GAME_MIN.x && now.height >= GAME_MIN.y) return true;
  const was = rectsOf(before, box).get(game.id);
  return was !== undefined && now.width >= was.width - 0.5 && now.height >= was.height - 0.5;
}

function canDropAnywhere(state: State, source: DragSource, to: string, zone: Zone): boolean {
  const root = activeTab(state).root;
  const target = findLeaf(root, to);
  if (!target) return false;
  const fromId = sourceLeaf(root, source);
  if (fromId) {
    if (fromId === to) return false;
    if (zone === "centre") return true;
    return movePane(root, fromId, to, zone, "s0") !== root;
  }
  if ("leafId" in source) return false;
  return zone === "centre" ? target.content === "empty" : true;
}

/** Drops `source` on `zone` of the leaf `to`. The game is moved like any pane, never replaced. */
export function dropOn(state: State, source: DragSource, to: string, zone: Zone): { state: State; leafId: string | null } {
  if (!canDropAnywhere(state, source, to, zone)) return { state, leafId: null };
  const tab = activeTab(state);
  const fromId = sourceLeaf(tab.root, source);
  if (fromId) {
    // A tool from the bar that a pane holds as a page brings that pane, showing it.
    const shown = (s: State) => ("tool" in source ? showHeld(s, fromId, source.tool) : s);
    if (zone === "centre") return { state: shown(replaceRoot(state, tab.id, swapPanes(tab.root, fromId, to))), leafId: fromId };
    const { ids, state: next } = take(state, 1);
    return { state: shown(replaceRoot(next, tab.id, movePane(tab.root, fromId, to, zone, `s${ids[0]}`))), leafId: fromId };
  }
  const tool = (source as { tool: ToolId }).tool;
  if (zone === "centre") return { state: replaceRoot(state, tab.id, setContent(tab.root, to, tool)), leafId: to };
  const { ids, state: next } = take(state, 2);
  const leafId = `p${ids[0]}`;
  const root = insertPane(tab.root, to, zone as Side, { leafId, splitId: `s${ids[1]}` }, tool);
  return { state: replaceRoot(next, tab.id, root), leafId };
}

/** An empty pane on `side` of the leaf `leafId`, as the kit's Split Right and Split Down make. */
export function splitPane(state: State, leafId: string, side: Side): { state: State; leafId: string | null } {
  const tab = activeTab(state);
  if (!findLeaf(tab.root, leafId)) return { state, leafId: null };
  const { ids, state: next } = take(state, 2);
  const id = `p${ids[0]}`;
  return { state: replaceRoot(next, tab.id, insertPane(tab.root, leafId, side, { leafId: id, splitId: `s${ids[1]}` }, "empty")), leafId: id };
}

/** Opens a tool as a new tab of its own. */
export function toolInNewTab(state: State, tool: ToolId): State {
  return newTab(state, { name: toolName(tool), spec: tool });
}

/** Trades two panes of the active tab, for those who'd rather not drag. */
export function swapLeaves(state: State, a: string, b: string): State {
  const tab = activeTab(state);
  const root = swapPanes(tab.root, a, b);
  return root === tab.root ? state : replaceRoot(state, tab.id, root);
}

/** Drags a seam. `gross` is the px the split divides, seams taken off. */
export function resize(state: State, splitId: string, index: number, fraction: number, gross: number): State {
  const tab = activeTab(state);
  const root = setFraction(tab.root, splitId, index, fraction, gross);
  return root === tab.root ? state : replaceRoot(state, tab.id, root);
}

export function evenSplit(state: State, splitId: string): State {
  const tab = activeTab(state);
  return replaceRoot(state, tab.id, evenOut(tab.root, splitId));
}

/** Every split of the active tab given even shares: Reset sizes. */
export function evenAll(state: State): State {
  const tab = activeTab(state);
  const even = (n: Node): Node => (n.kind === "leaf" ? n : { ...n, fractions: n.children.map(() => 1 / n.children.length), children: n.children.map(even) });
  return replaceRoot(state, tab.id, even(tab.root));
}

/** A copy of tab `id`, opened beside the others. The game stays where it is: its place in the copy is an empty pane. */
export function duplicateTab(state: State, id: string): State {
  const tab = tabById(state, id);
  return tab ? newTab(state, { name: tab.name, spec: specOf(tab.root) }) : state;
}

/**
 * Closes every tab but `id` (or only those right of it). The game's tab is
 * kept, never closed from here: `keptGame` says so, for the caller to tell.
 */
export function closeOthers(state: State, id: string, rightOnly = false): { state: State; keptGame: boolean } {
  const at = state.tabs.findIndex((t) => t.id === id);
  if (at < 0) return { state, keptGame: false };
  const holder = gameTab(state)?.id;
  let keptGame = false;
  const tabs = state.tabs.filter((t, i) => {
    if (t.id === id || (rightOnly && i < at)) return true;
    if (t.id === holder) {
      keptGame = true;
      return true;
    }
    return false;
  });
  const active = tabs.some((t) => t.id === state.active) ? state.active : id;
  return { state: { ...state, tabs, active }, keptGame };
}

/** Moves a pane of the active tab into a new tab of its own. Not the game, which has its own move. */
export function paneToNewTab(state: State, leafId: string): State {
  const tab = activeTab(state);
  const target = findLeaf(tab.root, leafId);
  if (!target || target.content === "game" || target.content === "empty") return state;
  const lifted = lift(state, tab.root, leafId);
  const { ids, state: next } = take(lifted.state, 1);
  const id = `t${ids[0]}`;
  const without = replaceRoot(next, tab.id, lifted.root);
  return { ...without, tabs: [...without.tabs, { id, name: toolName(target.content), root: target }], active: id };
}

// --- tabs ------------------------------------------------------------------------------

export function switchTab(state: State, id: string): State {
  return state.tabs.some((t) => t.id === id) ? { ...state, active: id } : state;
}

/**
 * Opens a layout as a new tab and makes it active. Where the layout has the
 * game, the game starts there if it isn't running; if it is, that place is an
 * empty pane, which offers to move the game in without restarting it.
 */
export function newTab(state: State, layout: { name: string; spec: Spec }): State {
  const ids = { next: state.nextId + 1 };
  let root = build(layout.spec, ids);
  if (gameLeaf(state)) {
    const place = leafHolding(root, "game");
    if (place) root = setContent(root, place.id, "empty");
  }
  const id = `t${state.nextId}`;
  return { tabs: [...state.tabs, { id, name: layout.name.slice(0, 24), root }], active: id, nextId: ids.next };
}

export function renameTab(state: State, id: string, name: string): State {
  const clean = name.trim().slice(0, 24);
  if (!clean) return state;
  return { ...state, tabs: state.tabs.map((t) => (t.id === id ? { ...t, name: clean, named: true } : t)) };
}

/** Whether closing tab `id` would close the game, so the caller must ask first. */
export function closingTabStopsGame(state: State, id: string): boolean {
  return gameTab(state)?.id === id;
}

export function canCloseTab(state: State, id: string): boolean {
  return state.tabs.length > 1 && state.tabs.some((t) => t.id === id);
}

/** Closes a tab, the game with it if it was there: the caller has asked. */
export function closeTab(state: State, id: string): State {
  if (!canCloseTab(state, id)) return state;
  const at = state.tabs.findIndex((t) => t.id === id);
  const tabs = state.tabs.filter((t) => t.id !== id);
  const active = state.active === id ? tabs[Math.max(0, at - 1)].id : state.active;
  return { ...state, tabs, active };
}

// --- the game ------------------------------------------------------------------------

/**
 * Puts the game's leaf into the active tab: into the empty pane `into` when
 * that is one, else the first empty pane, else as the biggest column, on the left.
 */
function placeGame(state: State, game: Leaf, into?: string): State {
  const tab = activeTab(state);
  const chosen = into ? findLeaf(tab.root, into) : null;
  const empty = chosen?.content === "empty" ? chosen : leafHolding(tab.root, "empty");
  if (empty) return replaceRoot(state, tab.id, replaceLeaf(tab.root, empty.id, game));
  const { ids, state: next } = take(state, 1);
  return replaceRoot(next, tab.id, prependColumn(tab.root, game, 0.64, `s${ids[0]}`));
}

/** Starts the game in the active tab. Only when it isn't running anywhere. */
export function startGame(state: State, into?: string): State {
  if (gameLeaf(state)) return state;
  const { ids, state: next } = take(state, 1);
  return placeGame(next, leaf(`p${ids[0]}`, "game"), into);
}

/** Moves the running game into the active tab. Same leaf, so the same frame: it keeps running. */
export function moveGameHere(state: State, into?: string): State {
  const game = gameLeaf(state);
  const from = gameTab(state);
  if (!game || !from || from.id === state.active) return state;
  const lifted = lift(state, from.root, game.id);
  return placeGame(replaceRoot(lifted.state, from.id, lifted.root), game, into);
}

/** Closes the game (the caller has asked). Its pane stays, empty, offering to start it again. */
export function closeGame(state: State): State {
  const game = gameLeaf(state);
  const from = gameTab(state);
  if (!game || !from) return state;
  return replaceRoot(state, from.id, setContent(from.root, game.id, "empty"));
}

// --- saved layouts ---------------------------------------------------------------------

export type SavedLayout = { readonly name: string; readonly spec: Spec };

export function saveLayout(tab: Tab, name = tab.name): SavedLayout {
  return { name: name.trim().slice(0, 24) || tab.name, spec: specOf(tab.root) };
}

/** What a layout holds, for the + menu. */
export function describeLayout(layout: { spec: Spec }): string {
  const parts: string[] = [];
  const walk = (s: Spec) => {
    if (typeof s === "string") {
      if (s === "game") parts.push("game");
      else if (s === "community") parts.push("the Square");
      else if (s !== "empty") parts.push(toolName(s).toLowerCase());
    } else if ("pages" in s) s.pages.forEach(walk);
    else s.children.forEach(([c]) => walk(c));
  };
  walk(layout.spec);
  return parts.length ? parts.join(", ") : "nothing yet";
}

// --- storing it in the browser -------------------------------------------------------------

export type Stored = { readonly state: State; readonly saved: readonly SavedLayout[] };

/** v2 is the pane tree. What v1 (fixed regions) stored is not read: that browser starts fresh. */
export const STORAGE_KEY = "zanaris.play.v2";

function readContent(raw: unknown): Content {
  if (raw === "game" || raw === "empty") return raw;
  return isToolId(raw) ? raw : "empty";
}

/** One game at most across every tab, and each tool once per tab: later ones become empty panes. */
function deduplicate(tabs: Tab[]): Tab[] {
  let gameSeen = false;
  return tabs.map((tab) => {
    const seen = new Set<string>();
    const fix = (node: Node): Node => {
      if (node.kind === "split") return { ...node, children: node.children.map(fix) };
      if (node.content === "empty") return node;
      if (node.pages) {
        // Each page once per tab too: a page already seen lets go, and a pane left with none is empty.
        const keyOf = (p: ToolId) => {
          const address = addressOfTool(p);
          return address === null ? p : toolForAddress(address);
        };
        const kept = node.pages.filter((p) => {
          const key = keyOf(p);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        if (kept.length === 0) return leaf(node.id, "empty");
        return leaf(node.id, kept.includes(node.content as ToolId) ? node.content : kept[0], kept);
      }
      // A bar tool and the page id of its address are one tool (`logs`, `page:/adventurers`).
      const address = node.content === "game" ? null : addressOfTool(node.content);
      const key = address === null ? node.content : toolForAddress(address);
      const duplicate = node.content === "game" ? gameSeen : seen.has(key);
      if (node.content === "game") gameSeen = true;
      seen.add(key);
      return duplicate ? leaf(node.id, "empty") : node;
    };
    return { ...tab, root: fix(tab.root) };
  });
}

function readSpec(value: unknown, depth = 0): Spec | null {
  if (depth > 8) return null;
  if (typeof value === "string") return value === "game" || value === "empty" || isToolId(value) ? (value as Content) : null;
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (Array.isArray(v.pages)) {
    const pages = [...new Set(v.pages.slice(0, 16))].filter(isToolId);
    return isToolId(v.shown) && pages.includes(v.shown) ? { pages, shown: v.shown } : null;
  }
  if ((v.axis !== "x" && v.axis !== "y") || !Array.isArray(v.children) || v.children.length < 2 || v.children.length > 10) return null;
  const children: [Spec, number][] = [];
  for (const c of v.children) {
    if (!Array.isArray(c) || c.length !== 2 || typeof c[1] !== "number" || !(c[1] > 0)) return null;
    const child = readSpec(c[0], depth + 1);
    if (!child) return null;
    children.push([child, c[1]]);
  }
  return { axis: v.axis, children };
}

/**
 * What the browser stored, checked node by node, or a first visit. A reload
 * restarts the page and the game with it, at its login screen, in the pane
 * it was in. A game the person had closed stays closed.
 */
export function restore(raw: string | null): Stored {
  const fresh = { state: initialState(), saved: [] };
  if (!raw) return fresh;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fresh;
  }
  if (typeof parsed !== "object" || parsed === null) return fresh;
  const p = parsed as Record<string, unknown>;
  const s = p.state as Record<string, unknown> | undefined;
  if (!s || !Array.isArray(s.tabs) || s.tabs.length === 0 || s.tabs.length > 30) return fresh;
  const seen = new Set<string>();
  const tabs: Tab[] = [];
  for (const value of s.tabs) {
    if (typeof value !== "object" || value === null) return fresh;
    const t = value as Record<string, unknown>;
    if (typeof t.id !== "string" || !/^t\d{1,6}$/.test(t.id) || seen.has(t.id)) return fresh;
    if (typeof t.name !== "string" || t.name.trim() === "") return fresh;
    seen.add(t.id);
    const root = readNode(t.root, readContent, seen);
    if (!root) return fresh;
    tabs.push(t.named === true ? { id: t.id, name: t.name.slice(0, 24), root, named: true } : { id: t.id, name: t.name.slice(0, 24), root });
  }
  const clean = deduplicate(tabs);
  const active = typeof s.active === "string" && clean.some((t) => t.id === s.active) ? s.active : clean[0].id;
  const maxId = Math.max(...[...seen].map((id) => Number(id.slice(1))));
  const nextId = typeof s.nextId === "number" && Number.isInteger(s.nextId) && s.nextId > maxId ? s.nextId : maxId + 1;
  const saved: SavedLayout[] = [];
  if (Array.isArray(p.saved)) {
    for (const l of p.saved.slice(0, 12)) {
      if (typeof l !== "object" || l === null) continue;
      const v = l as Record<string, unknown>;
      const spec = readSpec(v.spec);
      if (typeof v.name === "string" && v.name.trim() && spec) saved.push({ name: v.name.slice(0, 24), spec });
    }
  }
  return { state: { tabs: clean, active, nextId }, saved };
}

export function store(stored: Stored): string {
  return JSON.stringify({ state: stored.state, saved: stored.saved });
}

/** Every id in a state: tabs, panes and splits. */
export function allIds(state: State): string[] {
  return state.tabs.flatMap((t) => [t.id, ...nodeIds(t.root)]);
}

// --- a phone: one pane at a time -----------------------------------------------

/**
 * A tab's panes as a phone lists them: in reading order, left to right and
 * top to bottom. Read only; a phone draws the tree, it never changes it.
 */
export function phonePanes(tab: Tab): Leaf[] {
  return leaves(tab.root);
}

/**
 * The one pane a phone shows: the latest of `asked` (newest first) still in
 * the tab, else the game, else the first pane.
 */
export function phoneShown(tab: Tab, asked: readonly string[]): Leaf | null {
  const panes = phonePanes(tab);
  for (const id of asked) {
    const found = panes.find((l) => l.id === id);
    if (found) return found;
  }
  return panes.find((l) => l.content === "game") ?? panes[0] ?? null;
}

// --- a tab's name ---------------------------------------------------------------

/**
 * What a tab is called: the name somebody gave it, else Game where the game
 * is, else its first pane's name, else Empty.
 */
export function tabTitle(tab: Tab): string {
  if (tab.named) return tab.name;
  const panes = leaves(tab.root);
  if (panes.some((l) => l.content === "game")) return "Game";
  const first = panes.find((l) => l.content !== "empty");
  if (!first || first.content === "game" || first.content === "empty") return "Empty";
  const address = addressOfTool(first.content);
  return address !== null && viewOf(address) ? nameOfView(address) : toolName(first.content);
}

/** Every tab's name brought up to date with what it holds. Same object when nothing changed. */
export function withTitles(state: State): State {
  let changed = false;
  const tabs = state.tabs.map((t) => {
    const name = tabTitle(t);
    if (name === t.name) return t;
    changed = true;
    return { ...t, name };
  });
  return changed ? { ...state, tabs } : state;
}
