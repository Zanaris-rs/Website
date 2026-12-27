# The reading pane: places open in one big pane

Short design, 2026-12-25. Follows `2026-12-25-play-whole-site-design.md`.

## Why

The owner opened a Community tab, clicked a character, and the log opened
as a new, small pane that felt hidden. Clicking a clan, then Edit your log,
then records each added another pane. "The screen gets smaller and smaller."
Dragging panes can tidy it, but nobody should have to tidy after every click.

Today every *kind* of place (a log, a clan, Edit your log, records, …) gets
its own pane. Each new kind is stacked in the right-hand column, up to four
panes, and then a new column starts. Ordinary browsing therefore fills the
screen with slivers.

## Approaches

- **A. The pane you click in moves on, like a browser tab.** The screen
  never shrinks, but the place you came from (Community) leaves the screen.
- **B. One big reading pane per tab (chosen by the owner).** The pane you
  started from stays. Everything you open shows in one large pane beside it,
  with back and forward.
- *Dropped:* keep adding panes but recycle the least recently used one.
  Panes would change under you, and that is worse than either option above.

## Goals

- In a tab, the first place you open from another pane gets a big pane:
  half the tab, or most of the side column when the game is there.
- Every place after that opens in that same pane, which moves on: a log,
  a clan, Edit your log, records, account, messages, a framed site page.
  Its ← and → step through everything it showed.
- The pane you started from (Community, a directory, chat) stays where it
  is.

## Anti-goals

- Moving or reloading the game. All the game rules still hold.
- A place opening somewhere you can't see. Every open still flashes the pane
  it landed in, and a phone shows that pane.
- Taking away side by side. "Open in another pane" still makes a separate
  pane, and so do dragging and the pane menu.

## The rules

1. **The reader.** A tab has at most one reading pane. It is an ordinary
   pane carrying a mark in the tree (`reader` on the leaf), which is saved
   with the layout and survives a reload. It can be dragged, resized and
   closed like any pane. When it closes, the mark goes with it.
2. **Where a place opens** (`openAddress`, used by links, the bar's place
   tools, the address bar, Back and Forward):
   - It is already open in a pane other than the reader: that pane is
     shown. This covers Community clicked in the bar while Community is
     open, and a log opened with "Open in another pane".
   - The tab has a reader: the reader moves on to it, as one step on the
     reader's trail.
   - Otherwise a reader is made:
     - an empty pane becomes the reader;
     - otherwise the new pane goes where a new pane goes today, but it gets
       a big share, not an even one. As a new column it takes half the
       tab's width. Below panes in the side column it takes two thirds of
       the column. The game keeps its 400×300 either way: when the big
       share would break that, the share shrinks until it doesn't.
3. **Tools stay tools.** Chat, Worlds, Timers, Map, You and Settings open in
   their own panes as today, never in the reader. The game is never the
   reader.
4. **"Open in another pane"** makes a plain pane (not a reader) where a new
   pane goes today.
5. **The reader's trail** spans kinds: log → clan → Edit your log → an
   economy page, with ← and → in its title. A framed page moving on inside
   it updates the trail's current step.
6. **The Community layout** becomes two panes: Community on the left, and
   the reader on the right, starting on Adventurer Logs. The Clans
   directory is one click away in the bar and opens in the reader.
7. **What the reader looks like.** It is a normal pane with the place's
   name as its title, plus a small open-book mark that means "things you
   open show here". Its tooltip says so.

## Left to the builder

- The exact mark, and the words of its tooltip.
- The migration for saved layouts: tabs saved before this have no reader,
  and their first open makes one.
- What becomes of the rule "one pane per kind". The reader replaces it for
  places. A same-kind pane that isn't the reader is shown only when it holds
  that exact place.
