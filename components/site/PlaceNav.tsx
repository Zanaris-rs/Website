"use client";

import { createContext, useContext } from "react";

/**
 * What a form asks of the place it is drawn in, once it has saved.
 *
 * On a site page a form reloads the page or sends the browser on, and that
 * is still what happens. In the app the same form sits in a pane beside the
 * game, and the window must never move: there `reload` reads the pane's
 * place again and `go` opens a place in the app. A form asks with
 * `usePlaceNav()`, which is null on a site page.
 */
export type PlaceNav = {
  /** Read this place again: what it shows has changed. */
  reload(): void;
  /** Go to another address on the site. */
  go(href: string): void;
};

const Context = createContext<PlaceNav | null>(null);

export function PlaceNavProvider({ value, children }: { value: PlaceNav; children: React.ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** The place a form is drawn in, or null on a site page. */
export function usePlaceNav(): PlaceNav | null {
  return useContext(Context);
}
