/**
 * Go to anything (Ctrl+K): what it offers for what was typed. Pure;
 * `components/play/GoTo.tsx` draws it.
 */

import { findPlaces, labelHref } from "@/lib/map/labels";

import { nameFragment, type Names, NO_NAMES } from "./names";
import type { SidebarEntry, SidebarSection } from "./sidebar";
import type { ToolId } from "./tools";

export type GoItem = {
  readonly key: string;
  readonly label: string;
  /** Where it comes from: a sidebar section, "a player", "a clan", "on the map". */
  readonly hint: string;
  /** Its picture, by tool; "game" for the game's own. */
  readonly icon: ToolId | "game";
  /** One of the sidebar's entries, opened as the sidebar would. */
  readonly entry?: SidebarEntry;
  /** Or an address: a place on the map, a player's log, a clan, a search of the logs. */
  readonly address?: string;
};

const plural = (n: number, one: string) => `${n.toLocaleString("en-GB")} ${one}${n === 1 ? "" : "s"}`;

/**
 * The sidebar's entries whose label holds what was typed; then the places on
 * the map called that, each opening the map on it; then the players and clans
 * `names` found for it (`/api/play/names`), so every one opens on something
 * that is there; then, unless a player found is that very name, a search of
 * the logs for it, which opens the log if there is one and says so if there
 * isn't.
 */
export function goItems(sections: readonly SidebarSection[], typed: string, names: Names = NO_NAMES): GoItem[] {
  const q = typed.trim().toLowerCase();
  const entries = sections.flatMap((s) =>
    s.entries
      .filter((e) => q === "" || e.label.toLowerCase().includes(q))
      .map((e): GoItem => ({ key: e.id, label: e.label, hint: s.title, icon: e.helper === "game" ? "game" : e.tool, entry: e })),
  );
  const places = findPlaces(typed).map(
    (l): GoItem => ({ key: `place:${l.name}:${l.x}:${l.z}`, label: l.name, hint: l.near ? `on the map · ${l.near}` : "on the map", icon: "map", address: labelHref(l) }),
  );
  const fragment = nameFragment(typed);
  if (fragment === null) return [...entries, ...places];
  const players = names.players.map(
    (p): GoItem => ({ key: `log:${p.username}`, label: p.name, hint: `a player · total ${p.level}`, icon: "logs", address: `/adventurer/${p.username}` }),
  );
  const clans = names.clans.map(
    (c): GoItem => ({ key: `clan:${c.slug}`, label: c.name, hint: `a clan · ${plural(c.members, "member")}`, icon: "clans", address: `/clan/${c.slug}` }),
  );
  const exact = names.players.some((p) => p.username === fragment);
  const search: GoItem[] = exact
    ? []
    : [{ key: `find:${fragment}`, label: `Find “${typed.trim()}” in the logs`, hint: "a player", icon: "logs", address: `/adventurers?name=${encodeURIComponent(typed.trim())}` }];
  return [...entries, ...places, ...players, ...clans, ...search];
}
