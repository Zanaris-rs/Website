/**
 * Go to anything's names: the players and clans that hold what was typed, so
 * the list offers people and clans that are there, never a guess that opens
 * on "There is no Adventurer Log". Pure; `app/api/play/names` runs it.
 */

import { INVALID_NAME, toDisplayName, toSafeName } from "@/lib/base37";
import type { ClanListing } from "@/lib/clans/queries";
import { DEFAULT_PROFILE } from "@/lib/hiscores/params";
import type { Statement } from "@/lib/hiscores/queries";

/** At most this many of each. */
export const MAX_PLAYERS = 6;
export const MAX_CLANS = 3;

export type NamedPlayer = { readonly username: string; readonly name: string; readonly level: number };
export type NamedClan = { readonly slug: string; readonly name: string; readonly members: number };
export type Names = { readonly players: readonly NamedPlayer[]; readonly clans: readonly NamedClan[] };

export const NO_NAMES: Names = { players: [], clans: [] };

/** What was typed as a username fragment (`Fish e` → `fish_e`), or null for what no name holds. */
export function nameFragment(typed: string): string | null {
  const text = typed.trim();
  if (!/^[A-Za-z0-9 _-]{1,12}$/.test(text)) return null;
  const safe = toSafeName(text);
  return safe === INVALID_NAME || safe === "" ? null : safe;
}

/** `_` and `%` mean "any" to LIKE; a username has underscores for spaces. */
const literal = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * The players on the hiscores whose name holds `fragment`: those it starts a
 * word of first, then by total level. The overall view already leaves out
 * staff and banned accounts, as the hiscores do.
 */
export function playersStatement(fragment: string): Statement {
  const word = literal(fragment);
  return {
    text: `select username, level
    from hiscores.hiscore_large_public
    where profile = $1 and type = 0 and username like $2 escape '\\'
    order by (username like $3 escape '\\' or username like $4 escape '\\') desc, level desc, value desc
    limit ${MAX_PLAYERS}`,
    values: [DEFAULT_PROFILE, `%${word}%`, `${word}%`, `%\\_${word}%`],
  };
}

export function toPlayers(rows: readonly { username: string; level: number }[]): NamedPlayer[] {
  return rows.map((r) => ({ username: r.username, name: toDisplayName(r.username), level: Number(r.level) }));
}

/** The clans whose name holds what was typed, those it starts first, then the largest. */
export function matchClans(clans: readonly ClanListing[], typed: string): NamedClan[] {
  const q = typed.trim().toLowerCase();
  if (q === "") return [];
  const starts = (c: ClanListing) => (c.name.toLowerCase().startsWith(q) ? 0 : 1);
  return clans
    .filter((c) => c.name.toLowerCase().includes(q))
    .sort((a, b) => starts(a) - starts(b) || b.members - a.members)
    .slice(0, MAX_CLANS)
    .map((c) => ({ slug: c.slug, name: c.name, members: c.members }));
}
