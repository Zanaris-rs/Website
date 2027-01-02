/**
 * The quickest way to get an item, as a quest guide says it beside each item
 * it lists. `lib/items/ways.ts` chooses it on the server and
 * `scripts/quests.ts` stamps it into quests.json; this module is only its
 * shape and its words, light enough for the browser.
 */

/**
 * One way to get an item, the quickest for a player setting out on a quest,
 * small enough to ship beside every item a guide lists. `members` marks a
 * way only members' worlds offer, named for a free quest when there is no other.
 */
export type BestWay =
  | { readonly how: "shop"; readonly gp: number; readonly shop: string; readonly area: string; readonly href: string; readonly members?: true }
  | { readonly how: "ground"; readonly area: string; readonly href: string; readonly members?: true }
  | { readonly how: "drop"; readonly monster: string; readonly rate: string; readonly href: string };

/** The way in words, as a guide says it beside the item: "3 gp · Rising Sun Inn, Falador". */
export function bestWayText(way: BestWay): string {
  switch (way.how) {
    case "shop":
      return `${way.gp.toLocaleString("en-GB")} gp · ${way.shop}, ${way.area}${way.members ? " (members)" : ""}`;
    case "ground":
      return `On the ground · ${way.area}${way.members ? " (members)" : ""}`;
    case "drop":
      return `${way.monster} drops it · ${way.rate}`;
  }
}
