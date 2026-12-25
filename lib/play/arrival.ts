/**
 * The first time a browser opens the app: the disclaimer, then the welcome,
 * then the app. Remembered in this browser (`localStorage`), so a returning
 * player goes straight in.
 */

export type ArrivalStep = "disclaimer" | "welcome";

export const ARRIVAL_KEY = "zanaris.arrival.v1";

/** The step to show, given what this browser has stored; null for none. */
export function arrivalStep(stored: string | null): ArrivalStep | null {
  if (stored === "welcome") return null;
  if (stored === "disclaimer") return "welcome";
  return "disclaimer";
}

/** What to store once `step` has been read. */
export function arrivalAfter(step: ArrivalStep): string {
  return step;
}
