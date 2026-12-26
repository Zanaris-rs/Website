/**
 * The stage's tabs, as a browser has them: each tab is one place, with its
 * own trail of the places it showed. Pure rules; `StageApp` draws them.
 *
 * - A link inside a tab moves that tab on (`moveOn`): a step on its trail.
 * - Ctrl-, ⌘- or middle-click opens a place in a new tab beside (`openTab`).
 * - A tab's own ◀ ▶ step its trail (`stepTrail`); the window's history entry
 *   is replaced, so they never jump to another tab.
 * - The browser's Back and Forward walk one line of history across every tab:
 *   each entry names its tab and step, and `popTo` goes there.
 */

export type Trail = { readonly stack: readonly string[]; readonly at: number };
/** `n` changes whenever the app (not a framed page) moves the tab, so a framed page is a new frame. */
export type PlaceTab = { readonly id: string; readonly trail: Trail; readonly n: number };
export type Tabs = { readonly tabs: readonly PlaceTab[]; readonly active: string; readonly next: number };

/** More than this and a new tab is refused, with a note. */
export const TAB_MAX = 20;
/** How many tabs stay drawn (hidden) besides the one shown, most recent first, so they keep their place. */
export const MOUNTED = 5;

export function placeOf(tab: PlaceTab): string {
  return tab.trail.stack[tab.trail.at];
}

export function activeOf(t: Tabs): PlaceTab {
  return t.tabs.find((x) => x.id === t.active) ?? t.tabs[0];
}

function tab(id: number, address: string): PlaceTab {
  return { id: `t${id}`, trail: { stack: [address], at: 0 }, n: 0 };
}

export function freshTabs(home: string, next = 1): Tabs {
  return { tabs: [tab(next, home)], active: `t${next}`, next: next + 1 };
}

function update(t: Tabs, id: string, change: (tab: PlaceTab) => PlaceTab): Tabs {
  let changed = false;
  const tabs = t.tabs.map((x) => {
    if (x.id !== id) return x;
    const next = change(x);
    changed = next !== x;
    return next;
  });
  return changed ? { ...t, tabs } : t;
}

/** A new tab showing `address`, just after tab `after` (the active one by default), made active. */
export function openTab(t: Tabs, address: string, after: string = t.active): Tabs {
  if (t.tabs.length >= TAB_MAX) return t;
  const added = tab(t.next, address);
  const at = t.tabs.findIndex((x) => x.id === after);
  const tabs = [...t.tabs];
  tabs.splice(at < 0 ? tabs.length : at + 1, 0, added);
  return { tabs, active: added.id, next: t.next + 1 };
}

/**
 * Tab `id` moves on to `address`: a step on its trail, dropping any steps
 * ahead. `bump` false when a framed page moved itself on: its frame stays.
 */
export function moveOn(t: Tabs, id: string, address: string, bump = true): Tabs {
  return update(t, id, (x) => {
    if (placeOf(x) === address) return x;
    const stack = [...x.trail.stack.slice(0, x.trail.at + 1), address];
    return { ...x, trail: { stack, at: stack.length - 1 }, n: bump ? x.n + 1 : x.n };
  });
}

/** Tab `id` shows `address` in place of its current step: a page that moved itself, a form that finished. */
export function replaceStep(t: Tabs, id: string, address: string, bump = false): Tabs {
  return update(t, id, (x) => {
    if (placeOf(x) === address && !bump) return x;
    const stack = x.trail.stack.map((a, i) => (i === x.trail.at ? address : a));
    return { ...x, trail: { stack, at: x.trail.at }, n: bump ? x.n + 1 : x.n };
  });
}

/** Tab `id`'s ◀ (-1) or ▶ (+1). Past either end, nothing. */
export function stepTrail(t: Tabs, id: string, delta: number): Tabs {
  return update(t, id, (x) => {
    const at = x.trail.at + delta;
    if (at < 0 || at >= x.trail.stack.length) return x;
    return { ...x, trail: { ...x.trail, at }, n: x.n + 1 };
  });
}

export function switchTab(t: Tabs, id: string): Tabs {
  return t.active === id || !t.tabs.some((x) => x.id === id) ? t : { ...t, active: id };
}

/**
 * Closes tab `id`. The active tab hands over to its right-hand neighbour, or
 * its left when it was last. The last tab closing leaves one on `home`.
 */
export function closeTab(t: Tabs, id: string, home: string): Tabs {
  const at = t.tabs.findIndex((x) => x.id === id);
  if (at < 0) return t;
  if (t.tabs.length === 1) return freshTabs(home, t.next);
  const tabs = t.tabs.filter((x) => x.id !== id);
  const active = t.active === id ? tabs[Math.min(at, tabs.length - 1)].id : t.active;
  return { ...t, tabs, active };
}

/** Tab `id` moved to `index` in the strip (clamped). */
export function reorderTab(t: Tabs, id: string, index: number): Tabs {
  const from = t.tabs.findIndex((x) => x.id === id);
  if (from < 0) return t;
  const to = Math.max(0, Math.min(index, t.tabs.length - 1));
  if (to === from) return t;
  const tabs = [...t.tabs];
  const [moved] = tabs.splice(from, 1);
  tabs.splice(to, 0, moved);
  return { ...t, tabs };
}

/** The tab showing exactly `address` (query included), if one does: the one shown, first. */
export function tabShowing(t: Tabs, address: string): string | null {
  if (placeOf(activeOf(t)) === address) return activeOf(t).id;
  return t.tabs.find((x) => placeOf(x) === address)?.id ?? null;
}

/**
 * The browser's Back or Forward landed on `entry` (ours: its tab and step),
 * at `address`. Goes there: that tab, at that step. An entry whose tab is
 * gone, or whose step the trail no longer has, opens its address in the
 * active tab (or its own); an entry that isn't ours goes by the address.
 */
export function popTo(t: Tabs, entry: { tab?: unknown; at?: unknown } | null, address: string): Tabs {
  const id = typeof entry?.tab === "string" ? entry.tab : null;
  const at = typeof entry?.at === "number" && Number.isInteger(entry.at) ? entry.at : null;
  const owner = id === null ? null : t.tabs.find((x) => x.id === id);
  if (owner && at !== null && at >= 0 && at < owner.trail.stack.length && owner.trail.stack[at] === address) {
    const moved = update(t, owner.id, (x) => (x.trail.at === at ? x : { ...x, trail: { ...x.trail, at }, n: x.n + 1 }));
    return switchTab(moved, owner.id);
  }
  const into = owner ?? activeOf(t);
  return switchTab(moveOn(t, into.id, address), into.id);
}

/** The order tabs were last shown in, `id` (the one shown) first, then the `MOUNTED` before it: these stay drawn. */
export function recentAfter(recent: readonly string[], id: string): string[] {
  return [id, ...recent.filter((x) => x !== id)].slice(0, MOUNTED + 1);
}

/** What is kept between visits: each tab's place and which one was shown. Trails are not kept. */
export function keepTabs(t: Tabs): { places: string[]; active: number } {
  return { places: t.tabs.map(placeOf), active: Math.max(0, t.tabs.findIndex((x) => x.id === t.active)) };
}

/** What was kept, read back strictly: places that don't read are dropped, never more than the cap, never none. */
export function readTabs(raw: unknown, home: string, normalise: (address: string) => string | null): Tabs {
  const v = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const list = Array.isArray(v.places) ? v.places : [];
  const kept: string[] = [];
  let at = 0;
  list.forEach((p, i) => {
    if (kept.length >= TAB_MAX || typeof p !== "string" || p.length > 512) return;
    const address = normalise(p);
    if (address === null) return;
    // The tab that was shown stays shown, wherever the dropped ones leave it.
    if (i === v.active) at = kept.length;
    kept.push(address);
  });
  if (kept.length === 0) return freshTabs(home);
  const tabs = kept.map((a, i) => tab(i + 1, a));
  return { tabs, active: tabs[at].id, next: tabs.length + 1 };
}
