# /play, projects 2–4: the whole site is the app

## Intent

Project 1 drew the community in the app. The owner then asked for everything
else to go into the same pull request (Website#75): "build everything into
75". They added that migrations and other users are no concern, because only
the owner's friends test the site today. So nothing has to stay compatible
for the sake of existing visitors, and a link may change what it opens.

The three remaining projects, from project 1's design
(`2026-12-25-play-native-community-design.md`):

2. **Addresses open the app.** Any zanaris.rs address opens the app with
   that place in a pane, and the address bar follows what's open. `/` becomes
   disclaimer → welcome → app.
3. **Your own things, native:** account settings, invites, your records,
   your log's settings, your character, outfits and clan, and Messages.
4. **Phones:** one pane at a time.

The owner opted out of questions for this round ("build everything"), so the
calls below are the builder's. Each is marked so the owner can check it.

## Goals

### Project 2: addresses open the app

- A browser that opens a page of the site gets the app, with that page's place
  in a pane. The address bar keeps the address it was opened with.
  - **Builder's call:** done in `proxy.ts` as a rewrite to `/play`, only for
    top-level document requests (`Sec-Fetch-Dest: document`). A pane's frame
    asks with `Sec-Fetch-Dest: iframe`, so framed pages still get the real
    page, and so do crawlers and link-preview bots (no header, or a bot user
    agent), which keeps link previews and search results right.
  - Addresses that keep their own page: `/play` itself, `/api`, Next's own
    files and anything with a file extension, `/staff` (staff tools forbid
    framing and stay a website), `/dev`, `/join/<code>` (an invite shows
    itself only to a top-level visit, by design), and `/worldmap/full` (the
    Map pane's frame).
- The app opens the address it was given: a native place in its pane, any
  other page framed in a pane. `/` and `/title` open the app as it was left.
- The address bar follows the app. When a pane opens or moves on to a place,
  the bar shows that place's address, so copying it shares that place.
  Back and Forward step through those places in the app, never reloading the
  page or the game.
  - **Builder's call:** each step is a same-document history entry
    (`pushState`); `popstate` opens the place again. Framed panes already move
    with `location.replace` and add no entries, and the game never navigates,
    so every entry in the window's history is one of the app's own. Back past
    the first one leaves the site, as it always has; the existing
    `beforeunload` guard asks first while a game is running.
- **Arrival.** The first time a browser opens the app, at any address:
  1. **Disclaimer:** the site's non-affiliation words, unchanged, in the kit's
     look, with one button to go on.
  2. **Welcome:** a short homage to what Zanaris was meant to be, a nexus
     plane where realities converge, and what it is now, the moon. One button
     to enter.
  3. **The app**, with the place the link named, if it named one.

  **Builder's call:** both are sheets over the window, like Rules and Help, and
  are remembered in this browser (`localStorage`), so a returning player goes
  straight to the app. `/disclaimer` opens the disclaimer sheet again at any
  time. The game is not started behind them.
- `/account/login` opens the app's own login menu.

### Project 3: your own things, native

Every page that is yours becomes a pane drawn by the app:

| Address | Pane |
|---|---|
| `/account` | Account: status, recent logins, links to the rest |
| `/account/email`, `/account/password` | Change email, change password |
| `/account/invites` | Your invites |
| `/account/records` | Your records: Start/Stop and your history |
| `/account/adventurer-log` | Log settings: what it shows, its stylesheet, blocked players |
| `/account/adventurer-log/clan` | Your clan: found one, or run yours |
| `/account/adventurer-log/character` (and `/words`, `/sheet`) | Your character: look, words, sheet |
| `/account/adventurer-log/character/outfit/<slot>` | The outfit editor |
| `/messages`, `/messages/<id>`, `/messages/new`, `/messages/tickets/<id>` | Messages, one message, a new ticket, one ticket |

- They are drawn in the kit's look: kit sections and wells around the forms
  the site already has. The forms keep their behaviour and their API calls.
  **Builder's call:** the forms are reused, not rewritten. Their controls
  (inputs, buttons, links, tables) take the kit's look inside a personal
  pane. Rewriting fourteen working forms would add risk and no feature.
- Each page and its pane read their data through one shared loader, so there
  is one place to change.
- Nothing in a personal pane moves the window. Where a form today reloads
  the page or sends the browser elsewhere after it saves (invites, records,
  tickets, clan management, "import your look", log in and log out), it asks
  its place instead: in a pane that re-reads the pane or opens a place in
  the app; on a page it does what it does today.
- Signed out, a personal pane says what it is and offers the app's Log in.
- The account's own links (the Account Centre's menu, the owner's tabs on
  the log pages) open places in the app.

### Project 4: phones

- On a narrow screen (below 720px wide) the app shows **one pane at a time**,
  full width.
  - A strip under the top row lists the open panes of the tab, and tapping one
    shows it.
  - The top row keeps the Zanaris menu, the tabs and you; the tools move into
    one Tools menu.
- The game keeps running when another pane is shown. The strip marks it
  running, and showing it again finds it as it was. It is never reloaded.
- Opening a place shows its pane. Panes cannot be dragged or resized here.
- Wider again, the tab is the same tree as before. Phone mode changes how
  the tree is drawn, not the tree.

## Non-goals

- Staff pages as native panes.
- Economy, genealogy, bans, news posts and the world list as native panes:
  they stay framed. Their addresses still open the app (project 2), framed.
- Making the game itself playable on a phone: the client is 765×503.
- Server-side rendering of a place's content for the first paint. The app
  fetches it, as panes do today.

## Anti-goals: this fails even if it works

- **The game is lost.** Nothing in any of this may reload, hide without
  saying, or navigate away from the game: not an address, not Back or Forward,
  not a form, not the arrival, not a phone.
- **A pane's frame gets the app.** A framed pane must still get the real page,
  or the app would open inside itself.
- **Link previews break.** A link pasted in Discord must still preview the
  page it names.
- **Two looks blend.** Personal panes are the kit's look, except the forms'
  insides, which take the kit's controls.

## Constraints

- Everything goes into Website#75, on branch `claude/kit-app`.
- Next 16: `proxy.ts`, not middleware.
- The identity rules in the workspace's CLAUDE.md for anything pushed.

## Review Focus

1. **Requests that must not get the app:** a frame, a fetch, a bot, `/api`,
   `/staff`, `/join/<code>`, a static file. Pinned by tests of the pure entry
   decision.
2. **Back and Forward** move between places and never reload the game.
3. **A place that needs a session** opened signed out shows the Log in
   state, never an error.
4. **A form that used to reload the page** re-reads its pane instead.
5. **Phone width and back:** the tree is unchanged, and the game frame is the
   same element.

## Left to the builder

- Welcome copy and imagery, from existing assets.
- How each personal pane lays out its sections.
- The phone strip's look.
