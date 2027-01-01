/** What each refusal from the market API means to a player, for the site and the app alike. */
export const MARKET_MESSAGES: Record<string, string> = {
  bad_request: "Something went wrong sending that. Try again.",
  bad_side: "Choose whether you are buying or selling.",
  bad_item: "Choose an item you can trade.",
  bad_quantity: "Give a quantity of at least 1.",
  bad_price: "Give a price of at least 1 gp each.",
  bad_note: "A note is at most 80 characters, on one line.",
  bad_reason: "Give a reason of 1 to 200 characters.",
  muted: "You are muted, so you can't write a note. You can still post without one.",
  banned: "Your account is banned.",
  limit: "You already have 20 live offers. Take one down or let one expire first.",
  removed: "Staff removed your offer for this item. You can post it again when the seven days are up.",
  not_found: "That offer isn't yours, or it's gone.",
  forbidden: "Only staff can do that.",
  session_expired: "You are signed out. Log in again.",
  no_cookie: "You are signed out. Log in again.",
  origin: "That request did not come from this site. Reload the page.",
  unavailable: "The market is unavailable right now. Try again shortly.",
};

export function marketMessage(code: string): string {
  return MARKET_MESSAGES[code] ?? "That didn't work. Try again.";
}
