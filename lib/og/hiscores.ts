import { categoryName } from "@/lib/hiscores/categories";
import { displayName } from "@/lib/hiscores/format";
import { DEFAULT_PROFILE, type TableParams } from "@/lib/hiscores/params";

/**
 * A shared hiscores address and its card. `/hiscores` is one page for every
 * table, told apart by its query, and a metadata image file gets no query,
 * so the page names its card's address itself (`generateMetadata` in
 * `app/hiscores/page.tsx`) and `app/api/og/hiscores` draws it.
 *
 * Pure: the page and the route both use it.
 */

export const HISCORES_CARD_PATH = "/api/og/hiscores";

/**
 * The card's address for a table: the same query, in one spelling, so every
 * link to one table shares one cached picture. The default profile is left
 * out, as `tableHref` leaves it out.
 */
export function hiscoresCardHref(params: TableParams): string {
  const search = new URLSearchParams();
  if (params.profile !== DEFAULT_PROFILE) search.set("profile", params.profile);
  search.set("category", String(params.category));
  if (params.selection.kind === "name") search.set("name", params.selection.username);
  if (params.selection.kind === "rank") search.set("rank", String(params.selection.rank));
  return `${HISCORES_CARD_PATH}?${search.toString()}`;
}

/** The page's title for a table: "Woodcutting Hiscores", or "Zezima · Woodcutting Hiscores". */
export function hiscoresTitle(params: TableParams): string {
  const table = `${categoryName(params.category) ?? "Overall"} Hiscores`;
  if (params.selection.kind === "name") return `${displayName(params.selection.username)} · ${table}`;
  if (params.selection.kind === "rank") return `${table} · Rank ${params.selection.rank}`;
  return table;
}
