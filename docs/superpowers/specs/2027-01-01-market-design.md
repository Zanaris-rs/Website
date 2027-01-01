# Market: find buyers and sellers

2027-01-01. Status: design, awaiting the owner's approval.

## Intent

A player who wants to buy or sell something needs to find someone on the
other side of the trade. The Market is where they find each other. The
trade itself still happens in the game, face to face, through the trade
window.

## What the owner decided

- The Market is for **finding buyers and sellers**. It is not a price guide.
- A listing is a **structured offer**: an item, a quantity, a price each, a
  side (buying or selling) and a short note.

## Goals

- Anyone can see who is selling or buying a given item, at what price, and
  whether that player is in the game right now and on which world.
- A signed-in player can post, bump, edit and take down their own offers
  in a few clicks, from the site or from a `/play` pane.
- The board stays fresh. Offers nobody touches expire, so what is listed is
  mostly still true.

## Non-goals

- An in-game exchange (a Grand Exchange or an offer interface). The
  zanaris.rs worlds stay Lost City; anything in game is plugin work for
  Zanaris Kit and never ships to the fleet.
- Player-to-player messaging on the site. The site's messages go from
  staff to a player only. Players reach each other in game: add a friend,
  send a PM, meet up.
- A price guide worked out from real trades. The engine can log every
  trade (`session_wealth`), but the fleet runs with the logger off, so
  there is no data.
- Escrow, reputation scores, or any claim that the site stands behind a
  trade.
- Price history charts.

## Anti-goals (a failure even if it works)

- Notifications, feeds, "someone matched your offer" pings or anything
  else shaped like a social loop. The owner has rejected these as generic.
- A modern marketplace look. The page uses the 2004 website idiom the rest
  of the site uses (as `/shops` does), not the kit's interface look, and
  never a mix of the two.
- Any change to the game server or content on `289-hosting` or `289`.

## Constraints

- **Data.** Everything lives in the shared Postgres, behind `SECURITY
  DEFINER` functions in the `accounts` schema that are granted to the
  `website` role, like every other site write. The username always comes
  from the verified session (`requireLiveSession`), never from the request.
- **Migration.** This is `020_market` in
  `Engine-TS/prisma/postgres/migrations/`, applied by hand. The game server
  reads none of it, so there is no fleet deploy. Each newly granted
  function signature is added by hand to `scripts/db-check.mts`, which
  cannot find a grant nobody listed.
- **Tests.** Vitest only runs `lib/**/*.test.ts`. All logic (validation,
  SQL text, sorting, expiry maths, formatting) goes in pure `lib/market/`
  modules with tests. Routes stay thin.
- **Presence.** "Online · World N" comes from `account_login.logged_in`
  (the world number, 0 when offline), as the `/play` header already reads
  it. "Last seen" comes from `logout_time`.

## Approaches considered

1. **Site and database only (chosen).** New tables and functions, a
   `/market` section and a Market pane. Nothing in the engine changes. It
   ships on the site's normal deploy plus one hand-applied migration.
2. **An in-game noticeboard or trader NPC as well.** Closest to the game,
   but it needs content and engine changes. The Lost City direction rules
   it out for the fleet. It could be a 04SecondAge plugin later.
3. **Close offers automatically from the trade log.** Neat, but it needs
   the fleet's logger turned on, which is its own decision with its own
   cost. Deferred. Keeping listings tied to item ids keeps this possible.

## The design

### A listing

| Field | Rule |
|---|---|
| side | `buy` or `sell` |
| item | an object id. A bank note is folded to the item it notes (`baseIdOf`), so "noted lobsters" and "lobsters" are one market. Only items players can trade can be listed. |
| quantity | 1 to 2,147,483,647 |
| price each | 1 to 2,147,483,647 gp, coins only. Item-for-item swaps go in the note. |
| note | 0 to 80 characters, optional ("will meet at Draynor bank") |
| posted / bumped | timestamps. A listing expires 7 days after its last bump. |

- A player has at most **one listing per item per side**. Posting again for
  the same item and side updates and bumps it instead of adding a second.
- A player has at most **20 live listings**.
- The owner can **bump** (reset the 7 days), **edit** or **take down** a
  listing. Taking it down deletes it.
- **Expired** listings disappear from public view. The owner still sees
  them under Your offers for 30 days and can renew them in one click. After
  that they are deleted.

- **Bumping only resets the 7-day clock.** `/market`'s newest listings sort
  by when the listing was first posted, never by the last bump, and editing
  or re-posting an existing item and side does not change that. So bumping
  cannot keep an offer at the top of the front page, and it needs no
  cooldown. Item pages sort by price, not time. *(Builder's call.)*

### Moderation

- **A mute stops words, not trading.** This follows the Adventurer Log's
  rule from 016 to 018: a muted account may do anything that does not
  change its words. It can post with an empty note, change price or
  quantity, bump, renew and take down. Any write that would set or change a
  note's text is refused with a `muted` result. Notes already posted stay
  public, as Adventurer Log posts do. *(Builder's call.)*
- A **banned** account's listings are hidden from everyone.
- **Staff** can remove any listing with a reason, from `/staff/market`.
  This is a soft hide, like the Adventurer Log's `staff_hidden_at`: the row
  gets `staff_removed_at`, the staff member and the reason, and disappears
  from public view. The owner sees it under Your offers, with the reason,
  for 7 days. During that time it still holds their one slot for that item
  and side, so the same offer cannot be posted again straight away, and the
  owner cannot delete it. It does not count toward the 20-listing limit.
  After 7 days it is deleted and the slot is free. *(Builder's call.)*
- There are no player reports in v1. If the board gets abused, reports
  come next, built on the Adventurer Log's report flow.

### Pages (2004 website idiom, like `/shops`)

- **`/market`**: search by item name, a Selling/Buying toggle, and the
  newest live listings. Each row shows the item icon and name, quantity,
  price each, the player's name (linked to their Adventurer Log), presence
  and the note.
- **`/market/<item>`**: one item's market. Sellers are sorted cheapest
  first and buyers highest first, side by side, with the best price on
  each side at the top. It links to the item's shop and ground-item pages
  where they exist.
- **`/market/mine`** (signed in): your offers, live and expired, with bump,
  edit, take down and renew.
- **Posting**: a form with an item picker (search by name, with icons),
  side, quantity, price and note. Before you submit, it shows the other
  side of that item's market ("3 players are buying this, best 240 gp"),
  so you can see who to contact straight away.
- **`/market/about`**: how it works. Trades happen in game. Staff never
  vouch for a trade. Check the trade window before accepting.

```
 Market                                   [ Post an offer ]
 Search: [ lobster          ]   (•) Selling  ( ) Buying

 Item           Qty    Each     Player        Status
 Raw lobster    500    220gp    Zezima        Online · World 1
 Lobster        100    250gp    Bob Smith     Offline · 2 days ago
                                "Will meet at Draynor bank"
```

### `/play`

- A new native view kind, `market`, with pages for the list, one item, your
  offers and posting, read through the same loaders as the site pages
  (`GET /api/play/view`). It opens from the sidebar's Look up group and
  from Go to.

### API

- `POST /api/market/offers` creates or updates a listing (same item and
  side means update and bump).
- `POST /api/market/offers/<id>/bump`, `PATCH /api/market/offers/<id>` and
  `DELETE /api/market/offers/<id>` act on your own listing only. The
  database function checks ownership from the username.
- `POST /api/staff/market/<id>/remove` is for staff, behind the same staff
  check as other staff writes.
- Every write checks the same origin and the live session, as
  `/api/outfits` does.

## Left to the builder

- The table and index layout, the function names and the exact result
  codes (follow the `accounts.outfit_save` pattern: a text result, mapped
  to an HTTP status in `lib/market/`).
- Whether tradeability comes from a `tradeable` list generated by
  `scripts/update-item-names.sh` from the content repo, or another source
  of the same truth.
- How expired rows are deleted after 30 days: at read time, or in a write
  path, since no cron exists on the database. It must not need a new
  scheduled job.
- Caching. Public reads can cache briefly (the economy API uses a 300 s
  `s-maxage`). Anything showing presence should be short enough that
  "Online" is not badly stale. Your offers are never cached.
- Page layout details within the existing site idiom.
