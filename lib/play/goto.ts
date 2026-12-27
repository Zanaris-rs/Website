/**
 * Go to anything (Ctrl+K): what it offers for what was typed. Pure;
 * `components/play/GoTo.tsx` draws it.
 */

import type { SidebarEntry, SidebarSection } from "./sidebar";
import type { ToolId } from "./tools";

export type GoItem = {
  readonly key: string;
  readonly label: string;
  /** Where it comes from: a sidebar section, "a player", "a clan". */
  readonly hint: string;
  /** Its picture, by tool; "game" for the game's own. */
  readonly icon: ToolId | "game";
  /** One of the sidebar's entries, opened as the sidebar would. */
  readonly entry?: SidebarEntry;
  /** Or an address: a player's log, a clan. */
  readonly address?: string;
};

/** What a player's name can be: 12 letters, digits, spaces, dashes or underscores. */
const NAME = /^[A-Za-z0-9 _-]{1,12}$/;

/** The sidebar's entries whose label holds what was typed, then a player and a clan by that name. */
export function goItems(sections: readonly SidebarSection[], typed: string): GoItem[] {
  const q = typed.trim().toLowerCase();
  const entries = sections.flatMap((s) =>
    s.entries
      .filter((e) => q === "" || e.label.toLowerCase().includes(q))
      .map((e): GoItem => ({ key: e.id, label: e.label, hint: s.title, icon: e.helper === "game" ? "game" : e.tool, entry: e })),
  );
  if (!NAME.test(typed.trim())) return entries;
  const name = typed.trim();
  return [
    ...entries,
    { key: `log:${q}`, label: `${name}’s log`, hint: "a player", icon: "logs", address: `/adventurer/${q.replace(/[ -]+/g, "_")}` },
    { key: `clan:${q}`, label: `The clan “${name}”`, hint: "a clan", icon: "clans", address: `/clan/${q.replace(/[ _]+/g, "-")}` },
  ];
}
