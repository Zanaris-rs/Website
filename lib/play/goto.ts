/**
 * Go to anything (Ctrl+K): what it offers for what was typed. Pure;
 * `components/play/GoTo.tsx` draws it.
 */

import { findPlaces, labelHref } from "@/lib/map/labels";

import { normal, wordTier } from "./match";
import { nameFragment, type Names, NO_NAMES } from "./names";
import type { SidebarEntry, SidebarSection } from "./sidebar";
import type { ToolId } from "./tools";

/** The headed runs of Go to's list, in the order they fall when none answers better than another. */
export type GoGroup = "app" | "map" | "monsters" | "items" | "quests" | "clues" | "shops" | "people";

export const GROUP_TITLES: Readonly<Record<GoGroup, string>> = {
  app: "Places",
  map: "On the map",
  monsters: "Monsters",
  items: "Items",
  quests: "Quests",
  clues: "Clue scrolls",
  shops: "Shops",
  people: "Players and clans",
};

const GROUP_ORDER: readonly GoGroup[] = ["app", "map", "monsters", "items", "quests", "clues", "shops", "people"];

/**
 * One thing `/api/play/find` found: a monster's drop table, an item, a quest
 * guide, a clue scroll, a shop. `tier` is how well its name answered
 * (`wordTier`; 3 for a shop found by its place or keeper, and for a clue,
 * found by the words on it).
 */
export type FoundRow = {
  readonly key: string;
  readonly label: string;
  readonly hint: string;
  readonly address: string;
  readonly tier: number;
  /** An item's own picture, by URL. */
  readonly sprite?: string;
};

/** What `/api/play/find?q=` answers: a few of each, best first. */
export type Found = {
  readonly monsters: readonly FoundRow[];
  readonly items: readonly FoundRow[];
  readonly quests: readonly FoundRow[];
  readonly clues: readonly FoundRow[];
  readonly shops: readonly FoundRow[];
};

export const NOTHING_FOUND: Found = { monsters: [], items: [], quests: [], clues: [], shops: [] };

/** The groups of `found`, with the tool each group's rows are pictured by. */
const FOUND_GROUPS: readonly (readonly [keyof Found & GoGroup, ToolId])[] = [
  ["monsters", "drops"],
  ["items", "market"],
  ["quests", "quests"],
  ["clues", "clues"],
  ["shops", "shops"],
];

/** Numbers match without their leading zeros, as on a coordinate clue: "05" and "5". */
const unzero = (w: string) => (/^\d+$/.test(w) ? String(Number(w)) : w);

/** Every word of `typed` starts a word of `text`: how a clue found by its words is kept. */
function wordsAnswer(text: string, typed: string): boolean {
  const words = normal(text).split(" ").map(unzero);
  const q = normal(typed).split(" ").filter(Boolean).map(unzero);
  return q.length > 0 && q.every((w) => words.some((x) => x.startsWith(w)));
}

/**
 * The rows of `found` that still answer `typed`, for showing an answer to
 * something shorter while the answer to this arrives: "gob"'s goblins stay
 * under "gobl", but "rune"'s rune 2h sword is gone under "rune sc", so Enter
 * never opens what the box no longer says.
 */
export function stillFound(found: Found, typed: string): Found {
  const q = normal(typed);
  const keep = (rows: readonly FoundRow[]) =>
    rows.flatMap((r) => {
      const tier = wordTier(normal(r.label), q);
      return tier === null ? [] : [{ ...r, tier }];
    });
  // A clue is found by the words on it, so it stays while they still start its words.
  const clues = found.clues.filter((r) => wordsAnswer(r.label, typed));
  return { monsters: keep(found.monsters), items: keep(found.items), quests: keep(found.quests), clues, shops: keep(found.shops) };
}

export type GoItem = {
  readonly key: string;
  readonly label: string;
  /** The run it is listed in, under that run's heading. */
  readonly group?: GoGroup;
  /** A picture of its own (an item's sprite), over its tool's. */
  readonly sprite?: string;
  /** Where it comes from: a sidebar section, "a player", "a clan", "on the map". */
  readonly hint: string;
  /** Its picture, by tool; "game" for the game's own. */
  readonly icon: ToolId | "game";
  /** One of the sidebar's entries, opened as the sidebar would. */
  readonly entry?: SidebarEntry;
  /**
   * Or an address: a place on the map, a monster's drop table, an item, a
   * quest guide, a shop, a player's log, a clan, a search of the logs.
   */
  readonly address?: string;
};

const plural = (n: number, one: string) => `${n.toLocaleString("en-GB")} ${one}${n === 1 ? "" : "s"}`;

/**
 * The sidebar's entries whose label holds what was typed; the places on the
 * map called that, each opening the map on it; the monsters, items, quests
 * and shops `found` for it (`/api/play/find`); then the players and clans
 * `names` found for it (`/api/play/names`), so every one opens on something
 * that is there; then, unless a player found is that very name, a search of
 * the logs for it, which opens the log if there is one and says so if there
 * isn't.
 *
 * Each run keeps its own order, but the runs go best answer first: "goblin"
 * puts the Goblin's drop table above Goblin Village, "lumbridge" the map
 * first, and a player's exact name the player first.
 */
export function goItems(sections: readonly SidebarSection[], typed: string, names: Names = NO_NAMES, found: Found = NOTHING_FOUND): GoItem[] {
  const q = typed.trim().toLowerCase();
  const nq = normal(typed);
  const runs: { group: GoGroup; best: number; items: GoItem[] }[] = [];
  const run = (group: GoGroup, items: GoItem[], best: number) => {
    if (items.length) runs.push({ group, best, items });
  };

  const entries = sections.flatMap((s) =>
    s.entries
      .filter((e) => q === "" || e.label.toLowerCase().includes(q))
      .map((e): GoItem => ({ key: e.id, label: e.label, hint: s.title, icon: e.helper === "game" ? "game" : e.tool, entry: e, group: "app" })),
  );
  run("app", entries, Math.min(...entries.map((e) => wordTier(normal(e.label), nq) ?? 2)));

  const labels = findPlaces(typed);
  const places = labels.map(
    (l): GoItem => ({ key: `place:${l.name}:${l.x}:${l.z}`, label: l.name, hint: l.near ? `on the map · ${l.near}` : "on the map", icon: "map", address: labelHref(l), group: "map" }),
  );
  run("map", places, Math.min(...labels.map((l) => wordTier(normal(l.name), nq) ?? 2)));

  for (const [group, icon] of FOUND_GROUPS) {
    const rows = found[group];
    run(
      group,
      rows.map((r): GoItem => ({ key: `${group}:${r.key}`, label: r.label, hint: r.hint, icon, address: r.address, group, sprite: r.sprite })),
      Math.min(...rows.map((r) => r.tier)),
    );
  }

  const fragment = nameFragment(typed);
  if (fragment !== null) {
    const players = names.players.map(
      (p): GoItem => ({ key: `log:${p.username}`, label: p.name, hint: `a player · total ${p.level}`, icon: "logs", address: `/adventurer/${p.username}`, group: "people" }),
    );
    const clans = names.clans.map(
      (c): GoItem => ({ key: `clan:${c.slug}`, label: c.name, hint: `a clan · ${plural(c.members, "member")}`, icon: "clans", address: `/clan/${c.slug}`, group: "people" }),
    );
    const exact = names.players.some((p) => p.username === fragment);
    const search: GoItem[] = exact
      ? []
      : [
          {
            key: `find:${fragment}`,
            label: `Find “${typed.trim()}” in the logs`,
            hint: "a player",
            icon: "logs",
            address: `/adventurers?name=${encodeURIComponent(typed.trim())}`,
            group: "people",
          },
        ];
    // Someone's very name outranks everything; a guess at one, nothing.
    run("people", [...players, ...clans, ...search], exact ? 0 : 4);
  }

  return runs
    .sort((a, b) => a.best - b.best || GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group))
    .flatMap((r) => r.items);
}
