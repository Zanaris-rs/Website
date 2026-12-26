# Play: the panes again, with a sidebar and right-click everywhere

Supersedes `2026-12-26-stage-tabs-design.md`. That version (one place per
tab, a docked or floating game) is kept on `claude/ux-stage-tabs`.

## Why

Trying the stage tabs showed what the pane window had that they lost:
panes you resize, the game and chat open together with a page, and chat,
timers and worlds each in a pane of their own. The stage tabs did add things
worth keeping: one list of everything, a pane's own back and forward, and
your log as one place with two modes (Visitor view | Edit).

## What it is

- **The pane window from #75 is back.** A tab is a tree of panes you resize,
  drag and split.
- **The default layout** has the game top left, chat under it, and the
  Square filling the right. A first visit gives the game its full 765px.
- **A sidebar on the left** lists every kind of pane: your own things (your
  log, your clan, your records, messages, account), the community, then the
  game and its helpers.
  - It folds to icons. It folds by itself below 1100px.
  - Its fold arrow and Go to sit at the top, clear of the dev-mode badge.
  - When you're signed out it has no You section: logging in is the bar's
    one button.
- **The top bar** holds the Zanaris menu, your tabs and you. Play, chat and
  the tool buttons live only in the sidebar now.

## Opening (the owner chose B: a new pane)

- **A click in the sidebar** opens the place in a pane of its own. If it's
  already open, that pane flashes.
  - The new pane halves the biggest place pane, never the game or chat. It
    goes to the right when two panes of at least 320px fit across, else
    below when two of at least 200px fit down.
  - With no room left, it opens in a new tab and says so.
- **A link inside a pane** moves that pane on, and the pane's back arrow
  returns. Settings can switch this to "a new pane beside it".
- **Shortcuts:** Shift-click or middle-click opens a new pane; Ctrl-click
  (⌘ on a Mac) opens a new tab.
- **Right-click on a link or sidebar entry** offers: Open here, Open in a new
  pane (right or below), Open in a new tab, Copy link. On a player it adds
  Copy their name.

## For power users (owner: "consider power users, add right-click contexts")

- **Pane title:** Fill the tab (double-click does the same), Split, Swap,
  Make these even, Reset all sizes, Move to a new tab, Copy link, Close.
- **Back or forward arrow:** every step the pane has been.
- **Tab:** New tab, Duplicate, Rename, Save as a layout, Close, Close other
  tabs, Close tabs to the right, Reopen closed tab. Closing other tabs never
  closes the game's tab.
- **Divider:** Make these even, Reset all sizes.
- **The game in the sidebar:** Show it, or bring or start it here; Switch
  world; Close the game.
- **Ctrl+K, Go to anything:** finds a sidebar entry, a player's log or a clan
  by name.
  - Enter opens it in the pane you last pressed.
  - Shift+Enter opens it in a new pane.
  - Ctrl+Enter opens it in a new tab.
- **`?`** lists every shortcut.

## Your log, consistently

- **One place, two modes.** Your log (and your clan) has a Visitor view |
  Edit switch in its pane's bar, and its title is "Your log" in both. The
  editor's own tabs (Character, Log settings) name the section.
- **One click from the sidebar.** Your log is a sidebar entry.
- **The account menu** offers Your log, Edit your log, Invite a friend,
  Account settings and Sign out.

## Calls made without the owner

- Player-to-player messages don't exist (Messages is the staff ticket
  centre), so a player's menu has no "Message".
- The floating picture-in-picture game from the stage tabs is not carried
  over. Fill the tab and Move to a new tab cover making the game big or
  setting it aside.
- Dragging a sidebar entry onto a pane is not built. Right-click covers it.
