# The Look: clicking looks, Keep keeps

2027-01-01. Follows `2026-12-26-panes-again-design.md`; replaces its link rule and the `linkTo` setting.

## Why

The window holds two kinds of things and treated them as one:

- **Things you keep** beside the game for a while: the game, chat, timers, a quest guide you are following. Arranging
  these is a tiling problem, and the pane tree is the right tool.
- **Things you look at**: a player's log, a drop table, a shop, a map spot, a hiscore table. You glance, follow a link
  or two, and move on. This is most clicks.

Every glance used to be a layout change. It halved a pane, replaced the pane you were reading, or opened a new tab with
"No room", taking you away from the game. Six reviews of the app (clicks, pane lifecycle, pane content, a fresh
redesign, the 2004 overlay idiom, power users and phones) all arrived at the same fix. At 1440x900, five ordinary
lookups used to break the default layout; one counted 388 links that replaced the pane they were clicked in.

## The rule

| Where | Plain click | Shift / middle | Ctrl / ⌘ |
|---|---|---|---|
| Sidebar place, Go to's Enter, an arriving address | **Look** (or shows the pane if kept) | Keep as a pane | New tab |
| The game, chat, worlds, timers | A pane, as before | A pane | New tab |
| A link in a kept pane, **same kind** of place | That pane moves on | Keep as a pane | New tab |
| A link in a kept pane, a kind **another pane keeps** | That pane moves on | Keep as a pane | New tab |
| A link in a kept pane, any other kind | **Look** | Keep as a pane | New tab |
| A link in the Look | The Look moves on | Keep as a pane | New tab |

`linkGoes` in `lib/play/look.ts` holds this rule, and `keptOfKind` in `layout.ts` finds the pane that keeps a kind.

## The Look

- One window over the pane area, drawn as the game draws its interface windows: a stone bevel, a gold title and a close
  button. It pops open with no motion and dims nothing, so the game beside it keeps playing and taking clicks.
- `lookBox`: docked right, as wide as the room beside the game (420–720px), so at 1440 it covers exactly the right
  column and the game stays whole. It docks left when the game is the rightmost pane. Drag its inner edge to widen
  it (the width is remembered in `zanaris.play.look.v1`); double-click the edge to reset.
- Its own trail: ◀ ▶ and Alt+←/→. Opening it is one browser history step and moving it on replaces that step, so
  **Back closes it**. Esc and ✕ close it too. A half-typed form asks before it is lost.
- **Keep** (Shift+Enter; right-click for below or a new tab; or drag the title onto the panes) makes it a pane through
  `openBeside`, carrying its trail. "No room" can now only come from an explicit Keep.
- While it is open, the sidebar outlines the place it shows; lit still means kept.
- Phones: it fills the space under the game, where the screen was empty.
- It never touches the layout `State`, so the game's invariants need no new proof.

## Also in this change

- Go to finds monsters, items, quests and shops (`lib/play/find.ts`, `GET /api/play/find`). "goblin" then Enter gives
  the Goblin drop table in the Look.
- Worlds pops over the game pane from its globe, with "Keep the worlds as a pane".
- The sidebar's game entry shows the game's tab instead of moving the game.
- Menus use the game's "Choose Option" frame; one z-scale; centred windows are opaque on picture themes.
- Pane contents fit narrow panes and stop stretching when filled (container queries).

## Later

- Name hovercards: a small card over a player's name (chathead, total level, clan) with Look and Keep.
- Timers as chips in the game pane's bar.
- Settings and the theme editor as a window rather than a pane.
- One Escape and focus stack for every overlay.
