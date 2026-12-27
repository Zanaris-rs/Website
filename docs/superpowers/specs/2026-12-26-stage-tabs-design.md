# The stage, with tabs, a game you move yourself, and one list of places

Design, 2026-12-26. Builds on `claude/ux-stage` (`2026-12-25-ux-stage.md`).

## Why

The owner tried the three overnight variations. Their verdicts:

- **The reading pane** (`claude/ux-reader`): "I just don't understand the
  rules… if I don't understand how it's working, I don't think other
  people are going to." A side pane that turns from a log into a clan has
  no picture in anyone's head.
- **The side panel** (`claude/ux-sidepanel`): "doesn't get us anywhere". It
  "lost the multiple tabs" and the dragging.
- **The stage** (`claude/ux-stage`): "I like that a lot more. I like that
  you're kind of bringing your game with you." It works because it is the
  browser's own model, one place filling the screen, which everyone
  already knows.

What the stage still gets wrong, in the owner's words:

- "we need to be able to drag the tabs and reorder the tabs"
- the picture-in-picture game "should be draggable… right now it's stuck"
- "play the game big again" and the small-game icon to go back to the
  picture-in-picture are confusing
- "the top navigation, the right-hand side, the different icons… really
  not helping. I think that we need a more comprehensive list"
- "the You pane, that's not something you can open unless you click on the
  profile. That feels very relevant"
- "what does my stuff look like? The navigation for that is very
  confusing… you don't go into edit mode, and then you've got to click on
  edit"

## Goals

1. **Tabs, like a browser's.** Each tab holds one place and has its own Back
   and Forward. Tabs can be dragged to reorder, opened from any link, and
   closed.
2. **The game moves only when you move it.** It has two shapes, docked
   beside the page or floating small, and you drag it between them.
3. **One list of every place.** It is always readable, with your own things
   first.
4. **Your log is one place with two modes.** You see it as visitors do, and
   you edit it, through a switch in the same spot.

## Non-goals

- Two places side by side in one tab (the owner chose one place per tab).
- The pane tree, layouts, and dragging panes. The stage drops them for good.
- Editing the log in place on the public page itself. Edit mode is the
  existing editor, reached by a switch.

## Anti-goals

- The game reloading, remounting, or moving because of something other
  than the player. The one frame keeps every rule it has today: same
  element, no `load` events, never navigated by the app.
- A rule a player has to discover. Every move has one visible control,
  named for what it does.
- Generic social-site chrome. Keep the 2004 stone, gold pixel titles, and
  the kit's palette, all understated (the owner's taste, as before).

## Approaches considered

- **Tabs that can each hold several places side by side.** That brings back
  panes and their rules. Rejected by the owner: "one place per tab".
- **Keep the stage's three game modes (playing with a rail, side by side,
  mini) and add dragging.** That keeps the confusion the owner named. There
  are three icons and the game moves on its own when you pick a place.
- **Chosen: docked or floating, moved by the player.** There are two shapes.
  Dragging moves the game between them, and one labelled button does the
  same.

## The window

```
 Zanaris ▾ │ [Community ×] [Zezima's log ×] [Wise Old Men ×] [+]      ● Game   Zezima ▾
 ┌──────────────┬──────────────────────────────────────────┬────────────────┐
 │ YOU          │ ◀ ▶  Adventurer Log · Zezima             │                │
 │  Your log    │      [ Visitor view | Edit ]             │   the game,    │
 │  Your clan   │                                          │   docked       │
 │  Your records│   the place, full size                   │  ‖ (drag the   │
 │  Messages  2 │                                          │    divider)    │
 │  Account     │                                          │                │
 │ COMMUNITY    │                                          │  [Minimise]    │
 │  The Square  │                                          │                │
 │  Logs        │                                          │                │
 │  Clans       │                                          │                │
 │  Hiscores    │                                          │                │
 │  Records     │                                          │                │
 │  News        │                                          │                │
 │ GAME         │                                          │                │
 │  Chat        │                                          │                │
 │  Worlds      │                                          │                │
 │  Timers      │                                          │                │
 │  Map         │                                          │                │
 │  «           │                                          │                │
 └──────────────┴──────────────────────────────────────────┴────────────────┘
```

### Tabs

- The top bar is the Zanaris menu, the tab strip, a game status button
  (`● Game`: brings the game back if it was closed or minimised), and the
  account menu. The row of place icons goes.
- **A tab is one place.** It carries its own trail, so ◀ ▶ step through
  the places that tab showed. Its title is the place's name (`Zezima's
  log`, `Wise Old Men`, `Hiscores`), with the place's icon.
- **Opening:**
  - A link inside the page moves the tab on.
  - Ctrl or ⌘-click, a middle-click, or right-click › "Open in a new tab"
    opens the place in a new tab beside the current one.
  - A click in the sidebar moves the current tab on, the way a bookmark
    does. "+" opens a new tab on The Square (`/community`).
- **Already open:** a sidebar click for a place another tab already shows
  switches to that tab instead of opening it twice. "The same place" means
  the same normalised address, query included (my call). `/hiscores?skill=x`
  and `/hiscores` are two places. A link inside a page
  always moves its own tab, even if another tab shows the same place.
- **Reordering:** drag a tab along the strip. The others make room as it
  passes. Dropping it outside the strip does nothing.
- **Closing:** the tab's ×, or a middle-click on the tab. Closing the last
  tab leaves one tab on The Square. The game is never in a tab, so closing
  tabs never touches it.
- **Overflow:** tabs shrink to a minimum width (about 120 px, title
  truncated). Past that the strip scrolls sideways, and the active tab is
  kept in view.
- **Inactive tabs (my call):** the five most recently shown stay mounted and
  hidden, so scroll, half-typed forms and framed pages keep their place.
  Older ones unmount, and draw again from their address when shown.
- **Kept across reloads:** the tabs' places, their order, and which one is
  active, in `localStorage` (the stage's existing `Kept` record). Trails
  are not kept.
- **The address bar** always shows the active tab's place. Switching tabs
  replaces the history entry. Moving a tab on pushes one.
- **Back and Forward (my call).** There are two kinds, and each does one
  thing:
  - **A tab's ◀ ▶** step that tab's own trail. They replace the current
    history entry and never push one, so they never jump to another tab.
  - **The browser's Back/Forward** walk the one line of history, which holds
    every place you looked at, in order, across tabs. Each entry carries
    `{ tab, at }`. Popstate switches to that tab and its step, and the
    tab's trail position follows.
  - If an entry's tab was closed, its address opens in the active tab. When
    an entry has no state of ours, the address bar decides, as the stage
    does today.
- **Arriving by a link** (`/adventurer/zezima`): the kept tabs come back. The
  linked place opens in a new tab, which becomes active, unless a kept tab
  already shows it, in which case that tab becomes active.

### The game

Two shapes, plus off:

- **Docked:** a column on the right edge of the window, or the left (the
  player's choice, remembered). The page fills the rest.
  - The divider between them drags. The game is shown from 300 px wide up
    to its native 765 px, and never scaled up.
  - The default is native width when the page keeps at least 380 px;
    otherwise the game shrinks to fit.
  - When even 300 px of game would leave the page under 380 px, the game
    takes the full width, and its head names the tab you were on, one click
    away. That is today's no-room case.
- **Floating:** a small live window, 300 px wide by default, that you drag
  anywhere over the page.
  - On release it snaps to the nearest corner, with an 8 px margin.
  - Dragging it to within 40 px of the left or right edge shows a dock
    outline on that side. Releasing there docks it on that side.
  - A grip edge resizes it from 240 to 480 px wide.
  - Its label says "Still running · still logged in". Clicks never reach
    the game while it floats. A click on it (not a drag) docks it.
- **At start (my call):**
  - Opening `/` or `/play` docks the game, unless it was closed last time.
  - A link to a place leaves it off, with today's quiet Play card.
  - `Kept` saves the docked side and width, and the floating corner and
    width.
- **Sharing the width (my call):**
  - Left to right, the window is: sidebar, page, drawer (chat, worlds,
    timers), then the game if it is docked on the right. When the game docks
    left, it goes before the sidebar.
  - The game never gives way to the others: opening chat never moves or
    shrinks it.
  - When the page would drop under 380 px, the sidebar collapses to icons
    first. If that isn't enough, the drawer floats over the page's right
    edge instead of taking a column.
  - The no-room rule (the game taking the full width) depends only on the
    game and the window, never on the drawer.
- **Buttons:**
  - Docked, the game's head has one button, **Minimise**, which makes it
    float in the corner it last used.
  - Floating, it has **Dock**, which returns it to the side it was on.
  - Both have **Close**, which asks first, as today.

  The side-by-side and "big" icons go.
- **It never moves by itself.** Picking a place, switching tabs, and
  opening chat all leave the game exactly where it is.
- The frame stays one element laid over a measured slot (today's
  technique), moved with `left/top` and `transform: scale()` only. Dragging
  moves the wrapper, never the iframe's parent.

### The sidebar

- On the left, about 200 px wide. A « button collapses it to a 48 px column
  of icons with their names as tooltips; » brings it back. That choice is
  remembered.
- **You** (signed in):
  - Your log, Your clan, Your records, Messages (with the unread count), and
    Account.
  - Your clan reads "Find a clan" when you have none.
  - Signed out, this section is **Log in** and **Join**.
- **Community:** The Square, Logs, Clans, Hiscores, Records, News.
- **Game:**
  - Chat, Worlds, and Timers open the right-hand drawer, as today.
  - Map opens as a place in the tab.
  - Settings opens from the Zanaris menu.
- The entry for the active tab's place is lit.
- The You menu (top right) keeps Log out, plus the same few links for
  people who look there first.

### Your log and your clan

- **Your log** opens your public log (`/adventurer/<you>`). Under the title
  sits a two-way switch, **Visitor view | Edit**.
- **Edit** shows the existing editor (`/account/adventurer-log/…`) in the same
  tab. Its own tabs under the switch are **Character** and **Log settings**
  only (my call). The clan and records move to where the sidebar sends you:
  **Your clan › Manage** and **Your records**. Each thing then has one home,
  and the editor stops holding two other places.
- Sidebar lighting:
  - **Your log** is lit for `/adventurer/<you>` and the editor's own pages.
  - **Your clan** is lit for your clan's page and
    `/account/adventurer-log/clan`.
  - **Your records** is lit for `/account/records`. **Visitor view** goes back to the public log. The switch sits in
  the same place in both, so it reads as one place with two modes.
- Moving between modes pushes a history step, so Back undoes it.
- Inside the app, the editor's "See your log" link and the log header's
  separate "Edit" button go, because the switch replaces them. The
  standalone pages (only ever seen framed, or by bots) keep theirs (my
  call).
- **Your clan** opens the public clan page. When you lead it or hold a rank
  that can manage it, the same kind of switch reads **Clan page | Manage**,
  and Manage is `/account/adventurer-log/clan`.

### Phones (below 720 px)

- The sidebar becomes a sheet from the Zanaris menu. The tab strip stays,
  and scrolls sideways.
- The game docks on top at the screen's width, or floats small (today's
  phone rule). Dragging the floating game snaps it to the top or bottom
  corners.

## Constraints

- These come from earlier decisions:
  - The game frame is unmodified upstream, cross-origin, 765×503 (765×535
    with its controls row).
  - There is no sign-in from the site to the game.
  - Adventurer Logs keep their own look and the owner's stylesheet.
- Next 16, React 19 with the Compiler lint, CSS modules, vitest. The gate is
  `npx tsc --noEmit && npx eslint . && npx vitest run`, where only
  `lib/items/objects.test.ts` "has not moved since the tables were
  generated" may fail.
- The work lands on `claude/ux-stage`. Once the owner accepts it, it replaces
  #75's shell, and `PlayApp.tsx`, `layout.ts` and `tree.ts` are deleted then.

## Left to the builder

- Pointer handling for tab and game dragging (pointer events with capture),
  the drag threshold that tells a click from a drag, and the snap animation.
- The exact icons for the sidebar entries (the game's item sprites, as
  today).
- How tabs and trails sit in state, as long as the pure rules (open, move
  on, switch, close, reorder, popstate mapping, game shape and position
  after a drag) live in `lib/play/` with vitest tests, as `stage.ts` does.
- The tab cap. Pick a sane one (around 20) and refuse past it with a note.
