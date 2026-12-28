/** Levels and XP, as the engine counts them (`Player.ts`), in whole XP. */

export const MAX_LEVEL = 99;
/** The most XP a skill holds. */
export const MAX_XP = 200_000_000;

const TABLE: number[] = [0, 0];
for (let level = 1, sum = 0; level < MAX_LEVEL; level++) {
  sum += Math.floor(level + Math.pow(2, level / 7) * 300);
  TABLE.push(Math.floor(sum / 4));
}

export function xpForLevel(level: number): number {
  return TABLE[Math.min(MAX_LEVEL, Math.max(1, Math.floor(level)))];
}

export function levelForXp(xp: number): number {
  let level = 1;
  while (level < MAX_LEVEL && xp >= TABLE[level + 1]) level++;
  return level;
}

export const COMBAT_STATS = ["attack", "strength", "defence", "hitpoints", "ranged", "prayer", "magic"] as const;
export type CombatStat = (typeof COMBAT_STATS)[number];
export type Stats = Record<CombatStat, number>;

function combatSum(s: Stats): number {
  const base = 0.25 * (s.defence + s.hitpoints + Math.floor(s.prayer / 2));
  const melee = 0.325 * (s.attack + s.strength);
  const ranged = 0.325 * (Math.floor(s.ranged / 2) + s.ranged);
  const magic = 0.325 * (Math.floor(s.magic / 2) + s.magic);
  return base + Math.max(melee, ranged, magic);
}

/** The engine's `getCombatLevel`. */
export function combatLevel(s: Stats): number {
  return Math.floor(combatSum(s));
}

/** For each stat, how many levels of it alone reach the next combat level; null when 99 isn't enough. */
export function toNextCombat(s: Stats): Record<CombatStat, number | null> {
  const next = combatLevel(s) + 1;
  const out = {} as Record<CombatStat, number | null>;
  for (const stat of COMBAT_STATS) {
    out[stat] = null;
    for (let level = s[stat] + 1; level <= MAX_LEVEL; level++) {
      if (combatLevel({ ...s, [stat]: level }) >= next) {
        out[stat] = level - s[stat];
        break;
      }
    }
  }
  return out;
}
