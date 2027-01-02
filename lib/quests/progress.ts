/**
 * Which steps of a quest guide you have ticked off, remembered in this
 * browser. Stored per quest as a list of step numbers (1-based), so a guide
 * that gains a step keeps the ticks it had; a number past the guide's last
 * step is dropped when read.
 *
 * Pure: the component reads and writes `localStorage` through these.
 */

export const progressKey = (questId: string) => `zanaris.quest-steps.${questId}`;

/** The ticked steps, as 0-based indices, from what was stored. Anything unreadable is nothing ticked. */
export function readProgress(raw: string | null, stepCount: number): Set<number> {
  if (!raw) return new Set();
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return new Set();
    return new Set(list.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= stepCount).map((n) => n - 1));
  } catch {
    return new Set();
  }
}

/** What to store after ticking or unticking one step; null when nothing is left ticked. */
export function writeProgress(done: ReadonlySet<number>, index: number, ticked: boolean): string | null {
  return writeProgressAll(done, [index], ticked);
}

/** What to store after ticking (or unticking) several steps at once, such as every prep step. */
export function writeProgressAll(done: ReadonlySet<number>, indices: readonly number[], ticked: boolean): string | null {
  const next = new Set(done);
  for (const index of indices) {
    if (ticked) next.add(index);
    else next.delete(index);
  }
  return next.size ? JSON.stringify([...next].sort((x, y) => x - y).map((i) => i + 1)) : null;
}

/** The first step not yet ticked, or -1 when every step is. */
export function nextStep(done: ReadonlySet<number>, stepCount: number): number {
  for (let i = 0; i < stepCount; i++) if (!done.has(i)) return i;
  return -1;
}

/* --- the shopping list ----------------------------------------------------- */

/** Which of a quest's items you already carry, stored per quest as a list of item ids. */
export const itemsKey = (questId: string) => `zanaris.quest-items.${questId}`;

/** The items ticked as carried, from what was stored: only ids the guide still lists. */
export function readCarried(raw: string | null, ids: readonly number[]): Set<number> {
  if (!raw) return new Set();
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return new Set();
    const listed = new Set(ids);
    return new Set(list.filter((n): n is number => Number.isInteger(n) && listed.has(n)));
  } catch {
    return new Set();
  }
}

/** What to store after ticking or unticking one item; null when nothing is left ticked. */
export function writeCarried(carried: ReadonlySet<number>, id: number, ticked: boolean): string | null {
  const next = new Set(carried);
  if (ticked) next.add(id);
  else next.delete(id);
  return next.size ? JSON.stringify([...next].sort((x, y) => x - y)) : null;
}
