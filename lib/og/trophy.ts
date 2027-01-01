import { itemByName } from "@/lib/adventurer-log/events";
import { MONSTERS } from "@/lib/drops/drops";
import { itemCost } from "@/lib/items/objects";

import { CASKET } from "./trophy-items";

export { CASKET, LOGGED_DROPS, TROPHY_ITEMS } from "./trophy-items";

/**
 * A player's rarest trophy, for the link-preview cards: the best thing their
 * public log shows they have found.
 *
 * Only two kinds of adventure are trophies, because they are the only lines
 * the game writes about loot:
 *
 * - a rare drop, "Defeated a <npc> and received a <item>!" (category 4).
 *   Content writes it in one place, the mega-rare table
 *   (`scripts/drop tables/scripts/shared_droptables.rs2`, `megararetable`),
 *   so the objects are the three in `LOGGED_DROPS`;
 * - a finished clue scroll, "Completed a Hard Clue Scroll[ and received
 *   <n> Rare Reward(s)]!" (category 5).
 *
 * Any rare drop outranks any clue. Among drops, rarer is a smaller chance per
 * kill at the easiest monster to get it from, as `/drops` works it out
 * (`drops.json`); an object that table never lists cannot be farmed anywhere
 * it knows of, so it counts as rarer than every one it does, and value
 * settles a tie. Among clues, harder wins, then more rare rewards.
 *
 * Pure: the caller fetches the lines.
 */

export type Trophy = {
  /** What the card says: "Dragon spear", "Hard clue scroll", "Hard clue, 2 rare rewards". */
  readonly label: string;
  /** The object to picture. */
  readonly item: number;
};

export type TrophyLine = { readonly category: number; readonly body: string };

const TIERS = ["easy", "medium", "hard"] as const;

type Ranked = { trophy: Trophy; key: readonly number[] };

/** Larger keys rank higher, compared element by element. */
function outranks(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

let bestChances: Map<number, number> | null = null;

/**
 * An object's chance per kill at the monster that drops it most often,
 * across every kind of every monster: its `any` where the table has one,
 * else its rows added up (rows of one object rule each other out).
 */
export function bestChance(item: number): number | null {
  if (!bestChances) {
    bestChances = new Map();
    for (const monster of MONSTERS) {
      for (const kind of monster.kinds) {
        const totals = new Map<number, number>();
        for (const drop of kind.drops) {
          if (typeof drop.item !== "number") continue;
          totals.set(drop.item, (totals.get(drop.item) ?? 0) + drop.n / drop.d);
        }
        for (const [id, total] of totals) {
          const any = kind.any[String(id)];
          const chance = any ? any[0] / any[1] : total;
          if (chance > (bestChances.get(id) ?? 0)) bestChances.set(id, chance);
        }
      }
    }
  }
  return bestChances.get(item) ?? null;
}

function rank(line: TrophyLine): Ranked | null {
  if (line.category === 4) {
    const match = /^Defeated an? .+ and received an? (.+)!$/.exec(line.body);
    if (!match) return null;
    const item = itemByName(match[1]);
    if (item === null) return null;
    const chance = bestChance(item);
    // A smaller chance is rarer, so it is negated; none known is rarest.
    return {
      trophy: { label: match[1], item },
      key: [2, chance === null ? 1 : -chance, itemCost(item) ?? 0],
    };
  }
  if (line.category === 5) {
    const match = /^Completed an? (Easy|Medium|Hard) Clue Scroll(?: and received (\d+) Rare Reward\(s\))?/.exec(line.body);
    if (!match) return null;
    const tier = match[1].toLowerCase() as (typeof TIERS)[number];
    const rares = match[2] ? Number(match[2]) : 0;
    const label = rares > 0 ? `${match[1]} clue, ${rares} rare reward${rares === 1 ? "" : "s"}` : `${match[1]} clue scroll`;
    return { trophy: { label, item: CASKET }, key: [1, TIERS.indexOf(tier), rares] };
  }
  return null;
}

/** The rarest trophy among a log's lines, or null if none of them is one. The newest wins a tie. */
export function rarestTrophy(lines: Iterable<TrophyLine>): Trophy | null {
  let best: Ranked | null = null;
  for (const line of lines) {
    const ranked = rank(line);
    if (ranked && (!best || outranks(ranked.key, best.key))) best = ranked;
  }
  return best?.trophy ?? null;
}
