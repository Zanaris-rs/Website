/**
 * Pages: a pane holds the places you open as tabs in its header, the way a
 * browser window holds tabs.
 *
 * There is no glance and no Keep. A quest opened beside the game stays open
 * when you follow its item to see where to buy it: the item opens as a page
 * beside the quest, in the same pane, and the quest is one tab to the left.
 * Nothing you open changes the layout unless you ask for a pane (Shift-click,
 * a menu, dragging a page tab out onto a pane's edge).
 *
 *   - A place opened from the sidebar, Go to or the address bar shows where it
 *     already is; else a page of its kind moves on to it (there is one quest
 *     page, not ten); else it is a new page in the reading pane: the place pane
 *     used last. A tab with no place pane opens one beside the game.
 *   - A link followed in a page does the same, with the page it was clicked in
 *     as the reading pane, so what it opens lands right beside it.
 *   - A pane keeps PAGES_MAX pages; one more lets go of its oldest hidden page,
 *     never one the caller says to keep (typing not saved).
 *
 * Pure, as `layout.ts` is; PlayApp draws the tabs and `pages.test.ts` holds
 * the rules.
 */

import { activeTab, isPlace, matchKind, openBeside, type Opened, type Size, type State } from "./layout";
import type { ToolId } from "./tools";
import { findLeaf, insertPane, leafHolding, leaves, pagesOf, setContent, setPages, type Leaf, type Node, type Side, type Zone } from "./tree";
import { addressOfTool } from "./views";

/** The most pages a pane holds. */
export const PAGES_MAX = 8;

/** When each pane was last used, higher being later: the reading pane is the latest. */
export type Used = Readonly<Record<string, number>>;

/**
 * What kind of place a page is, for one page of each kind: a native view's
 * kind (your own log apart from everyone else's), a framed page's path, or the
 * tool itself for the account, chat and the like.
 */
export function pageKind(tool: ToolId, you?: string | null): string {
  const address = addressOfTool(tool);
  if (address === null) return tool;
  return matchKind(address, you) ?? `page:${address.split(/[?#]/)[0]}`;
}

/**
 * The key a page's own back and forward are kept under: its pane and its
 * kind. A page moving on stays its kind (a link to another kind opens a page
 * of its own), so the key holds while the page lives.
 */
export function pageKey(leafId: string, tool: ToolId, you?: string | null): string {
  return `${leafId}:${pageKind(tool, you)}`;
}

export function withRoot(state: State, root: Node): State {
  const tab = activeTab(state);
  return root === tab.root ? state : { ...state, tabs: state.tabs.map((t) => (t.id === tab.id ? { ...t, root } : t)) };
}

/** The pane you are reading in: the place pane used last, else the biggest share of the window (the first, when none was used). */
export function readingPane(root: Node, used: Used = {}): Leaf | null {
  const places = leaves(root).filter((l) => isPlace(l.content));
  return places.sort((a, b) => (used[b.id] ?? 0) - (used[a.id] ?? 0))[0] ?? null;
}

/**
 * Where a page of `kind` is open in the tab: in `prefer` (the pane a link was
 * clicked in) first, else in the pane used last. Null when there is none.
 */
export function pageOfKind(root: Node, kind: string, opts: { prefer?: string; used?: Used; you?: string | null } = {}): { leaf: Leaf; page: ToolId } | null {
  const used = opts.used ?? {};
  const found = leaves(root)
    .filter((l) => isPlace(l.content))
    .flatMap((l) => pagesOf(l).flatMap((p) => (p !== "game" && p !== "empty" && isPlace(p) && pageKind(p, opts.you) === kind ? [{ leaf: l, page: p }] : [])))
    .sort((a, b) => (a.leaf.id === opts.prefer ? -1 : b.leaf.id === opts.prefer ? 1 : (used[b.leaf.id] ?? 0) - (used[a.leaf.id] ?? 0)));
  return found[0] ?? null;
}

/** The pane `leafId` with `page` swapped for `to`, which it then shows. */
function movePageOn(root: Node, l: Leaf, page: ToolId, to: ToolId): Node {
  if (!l.pages) return setContent(root, l.id, to);
  return setPages(
    root,
    l.id,
    to,
    l.pages.map((p) => (p === page ? to : p)),
  );
}

/**
 * The pane `l` with `tool` added as a page just after the one it shows, and
 * shown unless `behind`. Past PAGES_MAX, its oldest page not shown and not
 * kept (`keep`) lets go.
 */
function addPage(root: Node, l: Leaf, tool: ToolId, opts: { behind?: boolean; keep?: (page: ToolId) => boolean } = {}): Node {
  const pages = pagesOf(l).filter((p): p is ToolId => p !== "game" && p !== "empty");
  const at = pages.indexOf(l.content as ToolId);
  let next = [...pages.slice(0, at + 1), tool, ...pages.slice(at + 1)];
  const shown = opts.behind && isPlace(l.content) ? (l.content as ToolId) : tool;
  while (next.length > PAGES_MAX) {
    const drop = next.find((p) => p !== shown && p !== tool && !(opts.keep?.(p) ?? false));
    if (drop === undefined) break;
    next = next.filter((p) => p !== drop);
  }
  return setPages(root, l.id, shown, next);
}

/** What opening a page did. */
export type PageOpened = Opened & {
  /**
   * "shown": it was open, and now shows; "moved": a page of its kind moved on
   * to it; "added": a new page in a pane; "pane": it needed a pane of its own,
   * beside the others; "full": there was no room for one (open it in a new tab).
   */
  readonly how: "shown" | "moved" | "added" | "pane" | "full";
};

/**
 * Opens `tool` (a place) as a page in the active tab, by the rules at the top
 * of this file. `from` is the pane a link was clicked in; `used` says which
 * pane was used last; `keep` says which pages must not be let go.
 */
export function openPage(
  state: State,
  tool: ToolId,
  size: Size,
  opts: { from?: string; used?: Used; you?: string | null; behind?: boolean; keep?: (leafId: string, page: ToolId) => boolean } = {},
): PageOpened {
  const root = activeTab(state).root;
  const holder = leafHolding(root, tool);
  if (holder) {
    const next = opts.behind ? state : withRoot(state, setContent(root, holder.id, tool));
    return { state: next, placement: { kind: "already", leafId: holder.id }, leafId: holder.id, how: "shown" };
  }
  const kind = pageKind(tool, opts.you);
  const same = pageOfKind(root, kind, { prefer: opts.from, used: opts.used, you: opts.you });
  if (same) {
    let next = movePageOn(root, same.leaf, same.page, tool);
    // Behind: it moves on, but what the pane showed stays in front.
    if (opts.behind && same.leaf.content !== same.page) next = setContent(next, same.leaf.id, same.leaf.content);
    return { state: withRoot(state, next), placement: { kind: "fill", leafId: same.leaf.id, matched: true }, leafId: same.leaf.id, how: "moved" };
  }
  const from = opts.from ? findLeaf(root, opts.from) : null;
  const target = from && isPlace(from.content) ? from : readingPane(root, opts.used);
  if (target) {
    const next = addPage(root, target, tool, { behind: opts.behind, keep: (p) => opts.keep?.(target.id, p) ?? false });
    return { state: withRoot(state, next), placement: { kind: "fill", leafId: target.id }, leafId: target.id, how: "added" };
  }
  const empty = leafHolding(root, "empty");
  if (empty) return { state: withRoot(state, setContent(root, empty.id, tool)), placement: { kind: "fill", leafId: empty.id }, leafId: empty.id, how: "added" };
  const r = openBeside(state, tool, size);
  return { ...r, how: r.placement.kind === "full" ? "full" : "pane" };
}

/** Shows the page `tool` in the pane `leafId`. */
export function showPage(state: State, leafId: string, tool: ToolId): State {
  const root = activeTab(state).root;
  const l = findLeaf(root, leafId);
  if (!l || l.content === tool || !l.pages?.includes(tool)) return state;
  return withRoot(state, setContent(root, leafId, tool));
}

/**
 * Closes the page `tool` of the pane `leafId`. The page beside it (the next
 * one, else the one before) is shown when it was the page shown. Null when it
 * is the pane's only page: closing it is closing the pane.
 */
export function closePage(state: State, leafId: string, tool: ToolId): State | null {
  const root = activeTab(state).root;
  const l = findLeaf(root, leafId);
  if (!l || !l.pages?.includes(tool)) return null;
  const at = l.pages.indexOf(tool);
  const rest = l.pages.filter((p) => p !== tool);
  const shown = l.content === tool ? rest[Math.min(at, rest.length - 1)] : (l.content as ToolId);
  return withRoot(state, setPages(root, leafId, shown, rest));
}

/** Closes every page of the pane `leafId` but `tool`, which it then shows. */
export function closeOtherPages(state: State, leafId: string, tool: ToolId): State {
  const root = activeTab(state).root;
  const l = findLeaf(root, leafId);
  if (!l || !l.pages?.includes(tool)) return state;
  return withRoot(state, setPages(root, leafId, tool, [tool]));
}

/** Moves the page `tool` one place along its pane's tabs (-1 left, +1 right). */
export function nudgePage(state: State, leafId: string, tool: ToolId, delta: -1 | 1): State {
  const root = activeTab(state).root;
  const l = findLeaf(root, leafId);
  if (!l?.pages) return state;
  const at = l.pages.indexOf(tool);
  const to = at + delta;
  if (at < 0 || to < 0 || to >= l.pages.length) return state;
  const pages = [...l.pages];
  [pages[at], pages[to]] = [pages[to], pages[at]];
  return withRoot(state, setPages(root, leafId, l.content, pages));
}

/**
 * Takes the page `tool` out of the pane `leafId` and puts it in a pane of its
 * own on `zone` of the pane `to`, or among `to`'s pages for its middle. A
 * pane's only page moves as the pane does, so the caller moves the pane
 * instead (null). `ids` are the new pane's and split's.
 */
export function movePage(
  state: State,
  leafId: string,
  tool: ToolId,
  to: string,
  zone: Zone,
  ids: { leafId: string; splitId: string },
  keep?: (page: ToolId) => boolean,
): { state: State; leafId: string } | null {
  const root = activeTab(state).root;
  const from = findLeaf(root, leafId);
  const target = findLeaf(root, to);
  if (!from?.pages?.includes(tool) || !target) return null;
  if (to === leafId && zone === "centre") return null;
  const closed = closePage(state, leafId, tool);
  if (!closed) return null;
  const rest = activeTab(closed).root;
  if (zone === "centre") {
    const into = findLeaf(rest, to);
    // Only a place pane takes pages: the game, chat, the timers and the worlds never do.
    if (!into || (into.content !== "empty" && !isPlace(into.content))) return null;
    const next = into.content === "empty" ? setContent(rest, to, tool) : addPage(rest, into, tool, { keep });
    return { state: withRoot(closed, next), leafId: to };
  }
  return { state: withRoot(closed, insertPane(rest, to, zone as Side, ids, tool)), leafId: ids.leafId };
}

/**
 * Takes the page `tool` out of the pane `leafId` and into a pane of its own
 * beside the others, as Shift-click opens one. Null for a pane's only page.
 */
export function pageToPane(state: State, leafId: string, tool: ToolId, size: Size): Opened | null {
  const closed = closePage(state, leafId, tool);
  if (!closed) return null;
  const r = openBeside(closed, tool, size, { near: leafId });
  return r.placement.kind === "full" ? null : r;
}

/** A page no longer in any pane of the tab (closed with its pane, or let go): its trail can be dropped. */
export function hasPage(root: Node, leafId: string, tool: ToolId): boolean {
  const l = findLeaf(root, leafId);
  return l !== null && pagesOf(l).includes(tool);
}
