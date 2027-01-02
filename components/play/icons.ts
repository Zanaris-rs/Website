import { pagePath, type ToolId } from "@/lib/play/tools";

/** Each tool's sprite: game items, as Zanaris Kit's own tool strip uses them. */
const ICONS: Record<string, string> = {
  community: "1038", // a party hat: everyone together
  records: "26", // a trophy
  logs: "1493", // an old journal
  chat: "1917", // a beer: the pub
  hiscores: "sideicons-1", // the stats tab
  worlds: "563", // a law rune: teleporting
  timers: "2575", // a watch
  map: "2795", // a world map
  grounditems: "526", // bones: what lies on the ground
  shops: "617", // a pile of coins
  market: "1004", // a tall stack of coins: players' money, not a shop's
  drops: "2366", // a shield left half: the drop everyone hopes for
  quests: "sideicons-2", // the quest tab
  items: "1931", // a pot: something to fetch
  clues: "405", // the casket at a trail's end
  xpcalc: "2528", // the lamp that grants experience
  combatcalc: "1333", // a rune scimitar
  news: "755", // a parchment
  clans: "2677", // a scroll
  you: "3844", // a book of your own
  settings: "2574", // a sextant
  game: "appicon",
};

export function iconFor(tool: ToolId | "game"): string {
  const path = pagePath(tool as ToolId);
  if (path !== null) {
    if (path.startsWith("/messages")) return "/play/img/755.png";
    if (path.startsWith("/account/invites") || path.startsWith("/join")) return "/play/img/2528.png";
    if (path.startsWith("/adventurer")) return "/play/img/1493.png";
    if (path.startsWith("/community")) return "/play/img/1038.png";
    if (path.startsWith("/hiscores/records") || path.startsWith("/account/records")) return "/play/img/26.png";
    if (path.startsWith("/clan")) return "/play/img/2677.png";
    if (path.startsWith("/worldmap")) return "/play/img/2795.png";
    if (path.startsWith("/grounditems")) return "/play/img/526.png";
    if (path.startsWith("/shops")) return "/play/img/617.png";
    if (path.startsWith("/market")) return "/play/img/1004.png";
    if (path.startsWith("/drops")) return "/play/img/2366.png";
    if (path.startsWith("/quests")) return "/play/img/sideicons-2.png";
    if (path.startsWith("/items")) return "/play/img/1931.png";
    if (path.startsWith("/clues")) return "/play/img/405.png";
    if (path.startsWith("/calculators/xp")) return "/play/img/2528.png";
    if (path.startsWith("/calculators/combat")) return "/play/img/1333.png";
    if (path.startsWith("/hiscores")) return "/play/img/sideicons-1.png";
    if (path.startsWith("/news")) return "/play/img/755.png";
    return "/play/img/405.png";
  }
  return `/play/img/${ICONS[tool] ?? "405"}.png`;
}
