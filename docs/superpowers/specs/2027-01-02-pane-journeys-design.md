# /play, rebuilt around what a player is doing

Owner's brief (2027-01-02): put yourself in a player's head. Doing a quest, the
guide lists items, and you need to work out how to get each one (market, drop
tables, shops, ground items) and where the quest starts on the map. Doing a
clue, you need the step and its answer fast, and a load-out for the tier. AFK
fishing, you want the community. "Opening a pane and having to click Keep to
keep it" feels icky.

## 1. Pages in panes: no more Look, no more Keep

The Look (an overlay for glances, with Keep to turn it into a pane) goes. It
made every open a question: is this a glance or something I keep? A player
can't know until later, and losing a guide because you glanced at an item is
the worst case.

Instead, **every pane holds pages**, drawn as small tabs in its header, as a
browser window holds tabs. Nothing you open is ever lost, and nothing changes
the layout unless you ask.

- **A sidebar place or Go to** opens as a page in the reading pane: the place
  pane you used last in this app tab (never the game or chat). A page of that
  kind anywhere in the tab is shown and moved on instead of opening a second.
  With no place pane in the tab, one opens beside the game.
- **A link in a page** to the same kind of place moves that page on (it has
  Back). A link to another kind opens a page beside it in the same pane and
  shows it: the quest stays one tab to the left. If a page of that kind is
  already open in the tab, that page moves on and is shown instead.
- **Modifiers**: Shift-click opens a new pane beside; middle-click opens a page
  behind (not shown); Ctrl/⌘-click opens an app tab.
- **Closing**: × on a page tab, or middle-click it. Closing a pane's last page
  closes the pane. Closing a pane closes its pages, with Undo.
- **Dragging a page tab** onto a pane's edge splits it out as its own pane;
  onto another pane's tabs moves it there. Dragging the pane header moves the
  whole pane, as before.
- A pane keeps at most 8 pages; a ninth drops the one used longest ago (never
  one with unsaved typing).

Rules live in `lib/play/pages.ts` (pure, tested); the tree keeps one `content`
per leaf (the page shown) plus `pages`.

## 2. An item is a place: "how do I get this?"

`/items/<slug>` is one item and every way to get it, ranked for a player:

- **Buy it**: shops that stock it (price at full stock, where, the keeper),
  cheapest first; the market's best offers, with a link to post one.
- **Kill for it**: monsters that drop it, best chance first, with level and
  where they stand.
- **Pick it up**: ground spawns, with the nearest named place and a map link.
- **Needed for**: the quests whose guides list it.

`/items` searches by name. Every item name in a quest guide, a drop table, a
shop and the market links here, and the peek card works on it.

## 3. Quests you can follow beside the game

- Each required item says, inline, the quickest way to get it ("3 gp at the
  Rising Sun Inn, Falador", "Goblins drop it, 1/8", "lies in Lumbridge") and
  links to its item page.
- A shopping list: tick what you already carry, see what's left and where.
- The start point and each step with a spot link to the map, marked.

## 4. Clue scrolls

`/clues`: easy, medium and hard trails, from the game's own scripts.

Built in its own pull request (the Clues pane with hand-checked answers and
drawn maps), not in this one. This design's pages, `useViewTitle` and map pins
are what it plugs into.

- **Find my clue**: type any words from the clue (or the coordinates, or the
  anagram) and get its answer: where to dig, search or talk, with a map link.
- **Bring**: a load-out per tier (spade, teleport runes, jewellery, items an
  emote clue asks for), so you don't walk back to the bank.
- **The casket**: what each tier can give.

## 5. AFK, with the community

The Square becomes the place to sit beside a fishing spot: what's happening now
(recent adventures, records, clans, market offers), chat a click away.
