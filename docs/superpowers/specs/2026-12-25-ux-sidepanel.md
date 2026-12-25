# /play, variation: game first, one social side panel

Short design, 2026-12-25. One of three variations answering the owner's
complaint about `/play`: "I open a community tab, and then I click a
character and a new adventurer log tab opens and it's small, feels hidden
… the screen gets smaller and smaller." Branch `claude/ux-sidepanel`.

## The idea

The game owns the window, as it did in 2004. Beside it there is exactly one
social panel, drawn after the client's stone side panel: a row of icon tabs
over one content area, and a second row under it. There are no panes to
drag, no layout tabs and no pane tree. Everything you open shows in that
one panel, so nothing can get smaller as you browse. When a log or clan
needs room, you widen the panel; the game shrinks, still running, and never
leaves its place.

## What a player sees

```
+-[Z Zanaris v]-----------------------------------[World 1]-[face Zezima v]-+
|                                   | [Com][Logs][Clan][Hisc][Rec][News][Chat]
|   the game, 765x503               | < >  Adventurer Log  Lynx Titan  [Side|Wide|Read]
|                                   |                                       |
|                                   |   the log, in its own look            |
+-----------------------------------+                                       |
|  chatbox (the client's place)     |                                       |
|                                   | [You][Msgs][Your log][Worlds][Timers][Map][Set]
+-----------------------------------+---------------------------------------+
```

- **Tabs.** Top row, the community: Community, Adventurer Logs, Clans,
  Hiscores, Records, News, Chat. Bottom row, you and the game: You (your
  chathead), Messages, Your log, Worlds, Timers, Map, Settings. Fourteen, as
  the client had. The lit tab is pressed in and red. A tab remembers where
  it was left (Clans returns to the clan you were reading); clicking the lit
  tab goes to its start.
- **Places.** A character opens their log in the panel and lights Logs; a
  clan lights Clans; your own log, and Edit your log, light Your log; your
  records light Records. The panel's back and forward step through
  everything it showed, of every kind; the address bar follows, and the
  browser's Back and Forward step the panel too.
- **Widths.** Side: the game at its own size, the panel takes the rest (at
  least 380px). Wide: the game at three quarters. Read: the game at half, at
  the side, with a red "Back to the game" bar over it (Escape does the same)
  and the chatbox still under it. The game is scaled, never cropped.
- **Reading room.** Browsing places (directories, boards, tools) and
  reading places (a log, a clan, your own pages, framed pages, the map) each
  keep their own width. Pick Read on a log and the next log or clan opens for
  reading; go back to Community and the game gets its room again.
- **Phones** (<720px): a Game / panel switch in the top bar; opening a place
  turns to the panel.

## Builder's calls

1. **Chat under the game.** It is where the client kept its chatbox,
   it stays in view while you play, and it frees the panel for places. When
   the window is too short for it (under 120px left below the game), it moves
   into the panel's Chat tab; when it is docked, the Chat tab points at it.
2. **Fourteen tabs in two rows**, top for the community and bottom for you
   and the game's helpers, rather than one "Game tools" tab: it is the
   client's own shape, and every tab stays one click away.
3. **Widths are named for what the game keeps** (own size, three quarters,
   half), not panel pixels, so they mean the same on any screen.
4. **Two remembered widths** (browse, read), defaulting to Side.
5. **Tabs remember** where they were left; the lit tab goes home.
6. **No "open in another pane".** Right-click on a link offers "Open in the
   panel" and "Copy its address".
7. **The game starts with the page** (after the arrival) and can be closed and
   started again from the Zanaris menu; it no longer moves between tabs.

## What changed in the code

- `lib/play/panel.ts` (new, pure, tested in `panel.test.ts`): the panel's
  trail (visit, replace, step, seek for popstate), tabs (`tabOf`,
  `tabTarget`), widths per room, storage, and `fit`/`phoneFit`, which say how
  the game and panel share the window.
- `components/play/PlayApp.tsx`: rewritten as the side-panel shell. Kept:
  the single game frame laid over its slot (now scaled with a CSS transform
  instead of cropped), the arrival, account refresh, history and refresh
  guard, notes, dialogs, menus, `NativeBody` and the tool panes. Bypassed:
  the pane tree UI, layout tabs, drag, the tool bar.
- `components/play/Side.module.css` (new): the stage, panel and tabs.
- `lib/play/layout.ts` and `tree.ts` are left in place, unused by the shell.

## Trade-offs and known gaps

- A scaled game below its own size is softer to read; Wide and Read trade
  that for room.
- Tools with no address (Chat, Worlds, Timers, You, Settings) don't change
  the address bar, so the browser's Back skips them; the panel's own back
  doesn't.
- Going back re-reads a place, so a long page (Community) starts at its top.
- A framed page has two back arrows: the panel's and its own page bar's.
- The panel shows one place at a time: nothing can sit side by side.
