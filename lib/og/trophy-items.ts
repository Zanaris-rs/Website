/**
 * The objects a trophy (`trophy.ts`) can picture, apart from the ranking so
 * `next.config.ts` can list their icons without loading the drop table.
 */

/**
 * The objects the mega-rare table names in its log line: rune spear,
 * shield left half, dragon spear. Listed so `next.config.ts` can ship their
 * icons with the functions that draw request-time cards; a line naming
 * anything else still counts, it just has no picture.
 */
export const LOGGED_DROPS: readonly number[] = [1247, 2366, 1249];

/** Casket: what a finished clue scroll hands over (as `events.ts` pictures it). */
export const CASKET = 405;

/** The objects a trophy can picture. */
export const TROPHY_ITEMS: readonly number[] = [...LOGGED_DROPS, CASKET];
