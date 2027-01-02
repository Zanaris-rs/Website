import type { BestWay } from "@/lib/items/best";
import { mapHref, pinHref, questMapHref } from "@/lib/map/areas";
import { MAP_LABELS } from "@/lib/map/labels";
import { SKILLS } from "@/lib/skills/icons";

import table from "./quests.json";

/**
 * The quest guides, behind `/quests` and the Quests tool.
 *
 * `quests.json` is written by `npm run quests:update` (`scripts/quests.ts`)
 * from the hand-written guides in `content/quests/<id>.json`. The name,
 * quest points, members flag and order come from the game's own quest tab
 * and `count_questpoints`; every place a guide names was checked against the
 * map, and every item against the item list, when the file was written.
 *
 * Pure: no database, no React.
 */

export type Spot = readonly [number, number, number];

export type Step = {
  readonly title: string;
  readonly text: string;
  /**
   * Done before the quest asks for it: fetching what a later step needs, so no walk is made twice.
   * Prep steps lead the walkthrough.
   */
  readonly prep?: boolean;
  /** What doing a prep step first saves: "a walk back to the mine". */
  readonly saves?: string;
  /** Who the step is for, in a quest with sides: "Black Arm Gang players". */
  readonly only?: string;
  /** What must not be done (or must be done first) or the step goes wrong: shown in red. */
  readonly warn?: string;
  /** What to pick in the conversation, in order. */
  readonly options?: readonly string[];
  /** A short line after the picks: what happens. */
  readonly after?: string;
  /** How many chat boxes the step's full dialogue has, in `public/quest-text/<id>.json`. */
  readonly talk?: number;
  readonly list?: readonly string[];
  /** Where it happens, when it happens in one place. */
  readonly at?: Spot;
  /** Who stands there, when it is a person. */
  readonly who?: string;
  /** Their debugname, for the map (`lib/npcs`). */
  readonly npc?: string;
  /** The quest's varp while this is the next thing to do. */
  readonly stage?: string;
  /** A picture from the game, under `/img/quests/`. */
  readonly shot?: string;
  readonly shotAlt?: string;
  /** Where each thing the step needs is found, when that is several places. */
  readonly places?: readonly { readonly label: string; readonly at: Spot }[];
  /** Done from the pack, wherever you stand. */
  readonly anywhere?: boolean;
};

/** An item a guide says to bring: its place in the app (`/items/<slug>`) and the quickest way to get it, when there is one. */
export type QuestItem = {
  readonly id: number;
  readonly name: string;
  readonly slug?: string;
  readonly count: number;
  readonly note?: string;
  readonly get?: BestWay;
};

export type Quest = {
  /** The quest tab's component: `cook`, `fortress`. */
  readonly id: string;
  readonly name: string;
  readonly members: boolean;
  readonly points: number;
  readonly varp: string;
  readonly done: number;
  /** Everything below is missing for a quest with no guide yet. */
  readonly summary?: string;
  readonly start?: {
    readonly text: string;
    readonly at: Spot | null;
    /** Who starts it, by debugname (`lib/npcs`), when it is a person. */
    readonly npc?: string;
    /** A picture of the place, under `/img/quests/`. */
    readonly shot?: string;
  };
  readonly skills?: readonly { readonly skill: string; readonly level: number; readonly note?: string }[];
  readonly quests?: readonly string[];
  readonly other?: readonly string[];
  readonly items?: readonly QuestItem[];
  readonly recommended?: readonly string[];
  readonly enemies?: readonly { readonly name: string; readonly level: number; readonly calc?: string; readonly note?: string }[];
  readonly steps?: readonly Step[];
  /** Why nothing is worth fetching ahead, when no step is prep. */
  readonly noPrep?: string;
  /** The quest told as a story, in `public/quest-text/<id>.json`. */
  readonly story?: { readonly chapters: number; readonly words: number };
  readonly rewards?: readonly string[];
  readonly notes?: readonly string[];
  readonly sources?: readonly string[];
};

type Raw = { content: string; quests: Quest[] };
const RAW = table as unknown as Raw;

/** The content commit the guides were checked against. */
export const CONTENT_SHA: string = RAW.content;

/** In the quest tab's order: the free quests, then the members'. */
export const QUESTS: readonly Quest[] = RAW.quests;

const BY_ID = new Map(QUESTS.map((q) => [q.id, q]));

export const TOTAL_POINTS = QUESTS.reduce((sum, q) => sum + q.points, 0);

export function questById(id: string): Quest | null {
  return BY_ID.get(id) ?? null;
}

export function questHref(q: Pick<Quest, "id">): string {
  return `/quests/${q.id}`;
}

/** One chat box of a step's dialogue: `by` is who speaks, `you` for the player, none for a message box. */
export type Line = { readonly by?: string; readonly say: string };

/** What `public/quest-text/<id>.json` holds: each step's dialogue (or null), and the story. */
export type QuestText = {
  readonly steps: readonly (readonly Line[] | null)[];
  readonly story: { readonly title: string; readonly words: number; readonly chapters: readonly { readonly title: string; readonly html: string }[] } | null;
};

export function questTextUrl(id: string): string {
  return `/quest-text/${id}.json`;
}

export function storyHref(q: Pick<Quest, "id">): string {
  return `/quests/${q.id}/story`;
}

/** "About 12 minutes", at 230 words a minute. */
export function readingTime(words: number): string {
  const minutes = Math.max(1, Math.round(words / 230));
  return minutes === 1 ? "about a minute" : `about ${minutes} minutes`;
}

/** The quests that need this one done first. */
export function unlocks(id: string): Quest[] {
  return QUESTS.filter((q) => q.quests?.includes(id));
}

/** Every quest that must be done before this one, the ones those need included, nearest first. */
export function chainOf(id: string): Quest[] {
  const seen = new Set<string>();
  const out: Quest[] = [];
  const visit = (from: string) => {
    for (const need of questById(from)?.quests ?? []) {
      if (seen.has(need)) continue;
      seen.add(need);
      const q = questById(need);
      if (q) out.push(q);
      visit(need);
    }
  };
  visit(id);
  return out;
}

/** "Crafting", from the guide's "crafting". */
export function skillName(skill: string): string {
  return SKILLS.find((s) => s.name.toLowerCase() === skill)?.name ?? skill;
}

/** The stat id the icons go by. */
export function skillStat(skill: string): number | null {
  return SKILLS.find((s) => s.name.toLowerCase() === skill)?.id ?? null;
}

/** The map at a spot, with a pin in it. */
export function spotHref([x, z, level]: Spot): string {
  return pinHref(x, z, level);
}

/** The map showing the quest's steps, at one of them: 0 is the start, 1 on the guide's numbers. */
export function stepMapHref(q: Pick<Quest, "id">, n: number, at: Spot): string {
  return questMapHref(q.id, n, at);
}

/** The map with every step of the quest on it, from its start. */
export function questMapLink(q: Pick<Quest, "id" | "start">): string {
  return q.start?.at ? questMapHref(q.id, 0, q.start.at, 4) : mapHref({ quest: q.id });
}

const FLOORS = ["", "first floor", "second floor", "top floor"];

/** The nearest small place name, as the drop tables find one (not imported, to keep their table out of this bundle). */
function placeNear(x: number, z: number): string | null {
  const under = z >= 6400;
  const surface = under ? z - 6400 : z;
  let best: { name: string; d: number } | null = null;
  for (const label of MAP_LABELS) {
    if (label.size > 1) continue;
    const d = Math.max(Math.abs(label.x - x), Math.abs(label.z - surface));
    if (!best || d < best.d) best = { name: label.name, d };
  }
  if (!best || best.d > 120) return null;
  return `${under ? "under" : "near"} ${best.name}`;
}

/** "near Lumbridge", "near Varrock, first floor", or the numbers when nothing is named near. */
export function spotText([x, z, level]: Spot): string {
  const place = placeNear(x, z) ?? `at ${x}, ${z}`;
  return level > 0 ? `${place}, ${FLOORS[level]}` : place;
}

/** The script on GitHub at the checked commit; a `path:40` source links to line 40. */
export function scriptLink(src: string): string {
  const [, file, line] = /^(.*?)(?::(\d+))?$/.exec(src)!;
  return `https://github.com/Zanaris-rs/Content/blob/${CONTENT_SHA}/${encodeURI(file)}${line ? `#L${line}` : ""}`;
}

/** A short line of what a quest asks for before it starts. */
export function needsText(q: Quest): string {
  const parts: string[] = [];
  for (const s of q.skills ?? []) parts.push(`${s.level} ${skillName(s.skill)}`);
  const quests = q.quests?.length ?? 0;
  if (quests) parts.push(quests === 1 ? `${questById(q.quests![0])?.name ?? q.quests![0]}` : `${quests} quests`);
  return parts.join(", ");
}

/* --- the list ------------------------------------------------------------- */

export type QuestFilter = {
  readonly query: string;
  /** "free", "members" or "" for both. */
  readonly show: "" | "free" | "members";
};

export function parseQuestFilter(params: Record<string, string | string[] | undefined>): QuestFilter {
  const one = (key: string) => {
    const v = params[key];
    return (Array.isArray(v) ? v[0] : v) ?? "";
  };
  const show = one("show");
  return { query: one("q").trim().slice(0, 64), show: show === "free" || show === "members" ? show : "" };
}

export function questsHref(f: Partial<QuestFilter>): string {
  const params = new URLSearchParams();
  if (f.query) params.set("q", f.query);
  if (f.show) params.set("show", f.show);
  const text = params.toString();
  return text ? `/quests?${text}` : "/quests";
}

const fold = (text: string) => text.toLowerCase().replace(/[’']/g, "").replace(/&/g, "and");

/** Quests whose name, start or summary has every word typed; a skill name finds the quests that need it. */
export function searchQuests(f: QuestFilter): Quest[] {
  const words = fold(f.query).split(/\s+/).filter(Boolean);
  return QUESTS.filter((q) => {
    if (f.show === "free" && q.members) return false;
    if (f.show === "members" && !q.members) return false;
    if (words.length === 0) return true;
    const hay = fold([q.name, q.start?.text ?? "", q.summary ?? "", ...(q.skills ?? []).map((s) => s.skill)].join(" "));
    return words.every((w) => hay.includes(w));
  });
}
