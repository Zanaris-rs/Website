# Stage tabs, a game you move, one list of places: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the stage into browser-style tabs of places, with a sidebar of every place, a game that is docked or floating and moves only when dragged or clicked, and a two-mode log.

**Architecture:** The rules are pure modules in `lib/play/` with vitest tests:
- `tabs.ts`: tabs, trails, history mapping, what is kept.
- `dock.ts`: game shape, widths, snapping.
- `sidebar.ts`: entries, lighting, mode switches.

`components/play/StageApp.tsx` draws them. The game stays one iframe laid over a measured slot. A new `StageSidebar.tsx` draws the list.

**Tech Stack:** Next 16, React 19 (Compiler lint), CSS modules, vitest.

**Spec:** `docs/superpowers/specs/2026-12-26-stage-tabs-design.md`

## Global Constraints

- The game is one iframe for the page's life. Never reparent, remount or navigate it. Move it only with `left/top` and `transform: scale()`, never scaled above 1.
- Sizes:
  - Docked game: 300 to 765 px.
  - Page minimum: 380 px.
  - Floating game: 240 to 480 px, default 300.
  - Snap margin 8 px, dock edge 40 px.
  - Sidebar: 200 px, or 48 px collapsed.
  - Drawer: 320 px.
  - Tabs: minimum about 120 px, cap 20, the 5 most recently shown stay mounted.
- "The same place" means the same normalised address, query included.
- A tab's ◀ ▶ replace the history entry. A move pushes one. Switching tabs replaces. Entries are `{ playAt, tab, at }`.
- The gate is `npx tsc --noEmit && npx eslint . && npx vitest run`. Only `objects.test.ts` "has not moved since the tables were generated" may fail.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No absolute home paths in committed files.

## Review Focus

1. **A popstate for a tab that was closed, or a step past the trail's end.** Expected: it opens in the active tab, with no crash and no blank stage. (`tabs.test.ts`)
2. **Dragging the floating game off-screen, or resizing the window smaller while it floats.** Expected: it stays clamped inside the page area. (`dock.test.ts`, `floatRect` clamps)
3. **A narrow window (about 900 px) with chat open and the game docked.** Expected: the sidebar collapses first, then the drawer floats, and the page never drops under 380 px while the game keeps its width. (`dock.test.ts`)
4. **Kept tabs naming an address that no longer normalises, or more than 20 tabs.** Expected: bad entries are dropped, the list is capped, and there is never zero tabs. (`tabs.test.ts`)
5. **Closing the active tab.** Expected: the tab to its right becomes active, or the one to its left when it was last. (`tabs.test.ts`)

---

### Task 1: The tabs model

**Files:** Create `lib/play/tabs.ts` and `lib/play/tabs.test.ts`.

**Produces:**
- `type Trail = { stack: string[]; at: number }`
- `type PlaceTab = { id: string; trail: Trail; n: number }`
- `type Tabs = { tabs: PlaceTab[]; active: string; next: number }`
- `TAB_MAX = 20`, `MOUNTED = 5`
- `placeOf(tab): string`
- `activeOf(t): PlaceTab`
- `freshTabs(home): Tabs`
- `openTab(t, address, after?): Tabs`: refused (same `t`) at `TAB_MAX`.
- `moveOn(t, id, address): Tabs`: pushes a step, drops forward steps, bumps `n`. The same address is a no-op.
- `replaceStep(t, id, address, bump?): Tabs`
- `stepTrail(t, id, delta): Tabs`: bumps `n`. Out of range is a no-op.
- `switchTab(t, id): Tabs`
- `closeTab(t, id, home): Tabs`: activates the right neighbour, else the left. The last tab closed leaves `freshTabs(home)` with a new id.
- `reorderTab(t, id, index): Tabs`
- `tabShowing(t, address): string | null`
- `popTo(t, entry, address): Tabs`: `entry` is `{ tab?: unknown; at?: unknown }`.
- `recentAfter(recent, id): string[]`: the id first, de-duplicated, capped at `MOUNTED`.
- `keepTabs(t): { places: string[]; active: number }`
- `readTabs(raw, home, normalise): Tabs`

**Tests:** each function above, plus Review Focus items 1, 4 and 5.

- [ ] **Step 1:** Write the tests. Run `npx vitest run lib/play/tabs.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 2:** Implement. Run the same command. Expected: PASS.
- [ ] **Step 3:** Commit.

### Task 2: The game's shape and the window's widths

**Files:** Create `lib/play/dock.ts` and `lib/play/dock.test.ts`.

**Produces:**
- `type Side = "left" | "right"`
- `type Corner = "tl" | "tr" | "bl" | "br"`
- `type GameState = { on: boolean; floating: boolean; side: Side; dockWidth: number; corner: Corner; floatWidth: number }`
- `GAME_DEFAULT`
- Constants: `DOCK_MIN = 300`, `DOCK_MAX = 765`, `PAGE_MIN = 380`, `FLOAT_MIN = 240`, `FLOAT_MAX = 480`, `SNAP = 8`, `DOCK_EDGE = 40`, `SIDEBAR_W = 200`, `SIDEBAR_ICONS = 48`, `DRAWER_W = 320`
- `widthsFor({ width, game, sidebarOpen, drawer }) → { sidebar, sidebarAuto, page, drawer, drawerFloats, game, full }`:
  - The game takes `clamp(dockWidth)` when docked and on, otherwise 0.
  - It shrinks toward 300 so the page keeps 380 beside a 48 px sidebar.
  - If it still doesn't fit, it goes full width: page 0, sidebar 0.
  - Then the sidebar collapses (`sidebarAuto`), then the drawer floats.
- `floatHeight(width)`: picture height plus a 26 px head.
- `floatRect(corner, width, area)`, clamped inside the area.
- `dropFloat(box, area) → { dock: Side } | { corner: Corner }`
- `nearEdge(box, area): Side | null`
- `readGame(raw)` / `keepGame`, inside the kept record.
- `gameOnAtStart(start, keptOn): boolean`

**Tests:** each function, plus Review Focus items 2 and 3.

- [ ] **Step 1:** Write the tests. Run them. Expected: FAIL.
- [ ] **Step 2:** Implement. Run them. Expected: PASS.
- [ ] **Step 3:** Commit.

### Task 3: The sidebar's entries and the mode switches

**Files:** Create `lib/play/sidebar.ts` and `lib/play/sidebar.test.ts`.

**Produces:**
- `type Entry = { id: string; label: string; tool: ToolId; address?: string; drawer?: DrawerTab }`
- `sidebarSections(account): { title: string; entries: Entry[] }[]`:
  - **You** (signed in): Your log, Your clan (or "Find a clan" → `/clans`), Your records, Messages, Account.
  - **You** (signed out): Log in, Join.
  - **Community:** The Square, Logs, Clans, Hiscores, Records, News.
  - **Game:** Chat, Worlds, Timers (drawer), and Map (`/worldmap`).
- `litEntry(address, account): string | null`: per the spec's lighting rules. Your log, Your clan and Your records win over Logs, Clans and Records.
- `modeSwitch(address, account): { a: {label, address}; b: {label, address}; on: "a" | "b" } | null`:
  - On your own log, and on editor pages other than `/account/adventurer-log/clan`: Visitor view (`/adventurer/<you>`) | Edit (`/account/adventurer-log/character`).
  - On your clan's page, and on `/account/adventurer-log/clan`: Clan page | Manage.
  - Ruling: the label is "Manage" for leader, general and captain, and "Membership" for the other ranks.

- [ ] **Step 1:** Tests. Expected: FAIL.
- [ ] **Step 2:** Implement. Expected: PASS.
- [ ] **Step 3:** Commit.

### Task 4: The shell's tabs, sidebar and width sharing

**Files:**
- Modify `components/play/StageApp.tsx` and `components/play/Stage.module.css`.
- Create `components/play/StageSidebar.tsx`.
- Modify `lib/play/stage.ts`: drop `gameAfter` / `columnsFor` / `barPlaceOf` / the `Kept` fields that move to `tabs.ts` and `dock.ts`, along with their tests.

**What it does:**
- The top bar has: the Zanaris menu, the tab strip (drag to reorder, ×, middle-click closes, "+"), `● Game`, and the account menu.
- Each mounted tab renders its own place, hidden unless active, with its own `ViewCtx` (`address` = its place). Framed pages are keyed by tab id and `n`.
- Links:
  - A link inside a page calls `moveOn` on its own tab.
  - Ctrl, ⌘ or middle-click calls `openTab`. To catch these in native views, add `openNew?` to `ViewCtx`, used by `NativeView`'s link handler when a modifier is held. Ruling: if that handler has no modifier path, add one.
  - The link menu offers "Open in a new tab".
- Sidebar clicks: `tabShowing`, then `switchTab`, else `moveOn` on the active tab. Drawer entries open the drawer.
- Phones get the sidebar as a sheet from the Zanaris menu.
- Kept (`zanaris.stage.v2`): tabs, game, drawer, sidebar.

**Verify:** the gate, then in the browser: open, switch, drag-reorder, close, reload keeps the tabs, and browser Back and Forward across tabs.

### Task 5: The game, docked and floating

**Files:** Modify `components/play/StageApp.tsx` and `components/play/Stage.module.css`.

**What it does:**
- **Docked:** a column on `side`, with a draggable divider (`dockWidth`). Its head has Worlds, Minimise and Close. In the no-room case the game takes the full width, and its head names the active tab, which opens it by minimising.
- **Floating:**
  - The head drags the window. Release goes to `dropFloat`: a corner, or dock on the side shown by the outline from `nearEdge`.
  - A grip resizes it. A click without a drag docks it.
  - Its head has Dock and Close.
- **`● Game`:** off → on and docked. Floating → docked. Docked → focuses the game.
- **The quiet Play card** appears only when off.
- **Phones:** docked is the top band. Floating snaps only to the top and bottom corners.
- The side-by-side and big icons go, and the game no longer moves when you browse.

**Verify:**
- The gate.
- In the browser: dock ↔ float, drag to a corner, drag to the left edge docks left, divider drag, resize.
- The game frame stays the same element with 0 loads throughout.

### Task 6: Your log and your clan, one place with two modes

**Files:** Modify `components/play/StageApp.tsx` and `components/play/views/PersonalView.tsx`.

**What it does:**
- The stage header shows `modeSwitch(…)` as a two-button segmented control right after the title, in the same spot on both modes. A click calls `moveOn` in the same tab.
- The log header's "Edit" button goes.
- In `PersonalView.tsx`, `OWNER_TABS` becomes Character and Log settings, and the note loses its "See your log" link.
- Update the Help sheet's text.

**Verify:** the gate, and in the browser: Your log ↔ Edit, and Your clan ↔ Manage.

### Task 7: Final check

- Browser checks at 1440×860, 1000×700 and the phone size.
- The game-frame check across everything.
- A final reviewer on the whole branch.
- Push `claude/ux-stage`.
