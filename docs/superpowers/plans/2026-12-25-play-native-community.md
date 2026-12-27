# /play project 1: native community panes. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Community, Hiscores, Records, Adventurer Logs and Clans become panes
the app draws itself, in the bar's first five places. Each pane holds an
address.

**Architecture:**

- A pane's content stays a `ToolId`. A `page:/…` id is the address.
- A pure registry (`lib/play/views.ts`) knows which addresses have a native view.
- One route (`GET /api/play/view?at=`) returns each view's data. It goes
  through the same `lib/` loaders the pages use.
- Native views are client components under `components/play/views/`. They
  take their links over, so nothing inside them can navigate the window.

**Tech Stack:** Next 16 (App Router), React 19, TypeScript, CSS modules, vitest.
Lint runs the React Compiler rules.

**Spec:** `docs/superpowers/specs/2026-12-25-play-native-community-design.md`

## Global Constraints

- **The game frame.** It is one iframe owned by `PlayApp`, laid over the game
  leaf. No task may remount, move or navigate it. Every agent check counts
  its `load` events and checks the element's identity, selected by `src`
  containing `rs2.cgi`.
- **Two looks.** App UI uses the kit look: `Play.module.css`, the state
  rules at the top of its chrome section. The website's chrome (`Frame`,
  `TitleBox`, `Panel`, chains, parchment) never renders in a pane. The one
  exception is `LogView`, in its own look.
- **One source for data.** Data comes only through the existing loaders:
  - `loadHub`, `loadYourLook` (`lib/community/hub.ts`)
  - `loadDirectory`, `parseDirectoryCursor`, `logStatement`/`parseLog`
  - `loadLogPage`, `sanitizeCss`
  - `loadClanDirectory`, `loadClan`, `loadPhotoSitters`
  - `/api/hiscores`, `/api/records/board`
- **Stored layouts** (`zanaris.play.v2`) saved before this project must
  restore unchanged.
- **Lint.** `react-hooks/refs`, `react-hooks/immutability` and
  `set-state-in-effect` must pass. Render-time helpers are JSX components,
  never object arguments that hold callbacks.
- **Public repository.** No absolute home paths and nothing identifying in
  code, tests or docs.
- **Commits** end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Gate before each commit:** `npx tsc --noEmit`, `npx eslint .` and
  `npx vitest run lib/play` must all be clean.

## Review Focus

1. **A relative link inside a view** (`?show=updates`, `#skills`,
   `../clans`) resolves against the pane's address, never against `/play`.
   Pinned in Task 4: `linkTarget` tests.
2. **A name with odd case or spaces** (`/adventurer/Zezima`,
   `/adventurer/the%20dude`, `/clan/Wise-Old-Men`) gives the same pane as its
   canonical form, so no second pane opens for the same log. Pinned in Task 1:
   `normaliseAddress` tests.
3. **A signed-out reader** gets every view, and the route never errors for
   a missing session. Pinned in Task 3: route tests with `viewer: null`.
4. **A database failure in one hub box** still draws the others, as the
   hub page does. Pinned in Task 3 (the route passes `HubBox` through) and
   Task 6 (the view draws `{ ok: false }` boxes as "unavailable").
5. **A layout saved before this project** with `"hiscores"`, `"clans"`,
   `"map"`, `page:/adventurers` and `page:/adventurer/x` still restores, and
   its panes now draw natively. Pinned in Task 2: restore test.

---

## File structure

| File | Responsibility |
|---|---|
| `lib/play/views.ts` *(new)* | registry: address ⇄ view kind, normalisation, titles, bar-tool aliases, link resolution, scoped CSS. Pure. |
| `lib/play/views.test.ts` *(new)* | its tests |
| `lib/play/tools.ts` | bar order, new tool ids, names |
| `lib/play/layout.ts` | `openAddress` (one pane per detail kind), layouts using the new tools |
| `lib/play/view-server.ts` *(new)* | `loadView(address, viewer)`: calls the loaders. Server-only. |
| `app/api/play/view/route.ts` *(new)* | GET wrapper around `loadView` |
| `lib/play/view-route.test.ts` *(new)* | route tests (vitest only looks under `lib/`) |
| `components/play/views/NativeView.tsx` *(new)* | fetches the route, loading and error states, takes over links |
| `components/play/views/CommunityView.tsx`, `LogsView.tsx`, `ClansView.tsx`, `ClanView.tsx`, `LogPaneView.tsx`, `RecordsView.tsx`, `HiscoresView.tsx` *(new)* | one view each |
| `components/play/views/Views.module.css` *(new)* | view styles, using the kit's tokens from `Play.module.css` |
| `components/play/PlayApp.tsx` | renders native views, the pane's ← →, bar groups, `openAddress` |
| `components/play/icons.ts` | icons for `community`, `records`, `logs` |
| `components/play/tools.tsx` | removes `HiscoresPane` (Task 9) |
| `next.config.ts` | stylesheet policy also on `/play` (Task 8) |

---

### Task 1: The view registry

**Files:**
- Create: `lib/play/views.ts`
- Test: `lib/play/views.test.ts`

**Interfaces:**
- Produces:
  - `type ViewKind = "community" | "logs" | "log" | "clans" | "clan" | "records" | "hiscores"`
  - `type View = { kind: ViewKind; address: string; key: string | null }`
    - `address`: normalised path plus kept query.
    - `key`: the name or slug for `log`/`clan`, otherwise null.
  - `viewOf(address: string): View | null`. Null means no native view.
  - `normaliseAddress(address: string): string | null`. Null when it isn't a site path `pageTool` accepts.
  - `toolForAddress(address: string): ToolId`. A bar tool's own address gives the bar id. Anything else gives `page:<normalised>`.
  - `addressOfTool(tool: ToolId): string | null`. The inverse, for bar tools and page ids.
  - `isDetailKind(kind: ViewKind): boolean`. True for `log` and `clan`.

**Addresses and the query keys each keeps:**

| Pattern | Kind | Query keys kept | Normalisation |
|---|---|---|---|
| `/community` | community | | |
| `/adventurers` | logs | `at`, `after`, `name` | |
| `/adventurer/:name` | log | `show` | `:name` through `nameFrom` (`lib/adventurer-log/name.ts`); an invalid name gives null |
| `/clans` | clans | | |
| `/clan/:slug` | clan | | `:slug` through `slugFrom` (`lib/clans/names.ts`) |
| `/hiscores/records` | records | `duration`, `category` | |
| `/hiscores` | hiscores | the keys `parseTableParams` reads | |
| `/hiscores/player/:name` | log | | becomes `/adventurer/<name>` (the page already redirects there) |

Other rules:
- Hash fragments are dropped.
- Trailing slashes are removed.
- Query keys are sorted, so equal views compare equal.

Bar tools and their addresses:

| Tool | Address |
|---|---|
| `community` | `/community` |
| `hiscores` | `/hiscores` |
| `records` | `/hiscores/records` |
| `logs` | `/adventurers` |
| `clans` | `/clans` |
| `news` | `/news` |
| `map` | `/worldmap` |

- [ ] **Step 1: Write the failing tests** in `lib/play/views.test.ts`:
  - `viewOf("/adventurer/Zezima")` → `{ kind: "log", address: "/adventurer/zezima", key: "zezima" }`
  - `viewOf("/adventurer/zezima?show=updates&x=1#skills")` → address `"/adventurer/zezima?show=updates"`
  - `viewOf("/hiscores/player/zezima")?.address` → `"/adventurer/zezima"`
  - `viewOf("/clan/Wise-Old-Men")?.key` equals `slugFrom("Wise-Old-Men")`
  - `viewOf("/adventurers?name=bob&at=x")?.address` → `"/adventurers?at=x&name=bob"` (sorted)
  - `viewOf("/messages")` → `null`; `viewOf("/adventurer/")` → `null`; `viewOf("https://evil.example/x")` → `null`
  - `toolForAddress("/adventurers")` → `"logs"`; `toolForAddress("/adventurer/zezima")` → `"page:/adventurer/zezima"`
  - `addressOfTool("records")` → `"/hiscores/records"`; `addressOfTool("chat")` → `null`
  - `isDetailKind("log")` true, `isDetailKind("logs")` false
- [ ] **Step 2:** Run `npx vitest run lib/play/views.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `lib/play/views.ts`** with the interfaces above. Use
  `pageTool` from `lib/play/tools.ts` for the safety check. Patterns are a small
  ordered table of `{ test: RegExp, kind, keep: string[] }`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `Play: a registry of the addresses the app draws itself`.

### Task 2: The bar's new order and tools

**Files:**
- Modify: `lib/play/tools.ts`, `lib/play/layout.ts` (`LAYOUTS`),
  `components/play/icons.ts`, `components/play/PlayApp.tsx` (bar rendering),
  `components/play/Play.module.css`
- Test: `lib/play/layout.test.ts`

**Interfaces:**
- Consumes: `toolForAddress` (Task 1).
- Produces:
  - `BAR_TOOLS = ["community", "hiscores", "records", "logs", "clans", "chat", "news", "worlds", "timers", "map"] as const`
  - `BAR_GROUPS: readonly (readonly BarTool[])[]` is `[[community, hiscores, records, logs, clans], [chat, news], [worlds, timers, map]]`
  - `ICON_ONLY: ReadonlySet<BarTool>` is `worlds, timers, map`
  - `toolName` gives "Community", "Records" and "Adventurer Logs". The bar label for `logs` is "Logs".

Changes:
- `LAYOUTS.community` becomes `row(["community", 0.5], [col(["logs", 0.5], ["clans", 0.5]), 0.5])`.
  Its `holds` text is "community, logs, clans".
- The bar draws the three groups with a 1px `--ed` separator between them.
- Icon-only tools render no `.toolName`. They keep `title` and the right-click menu.
- Icons come from `public/img/game/items/` or the existing `public/play/img/`
  set. Pick sprites in the kit's spirit, copied into `public/play/img/`:
  something communal for Community, a stopwatch or trophy for Records, a
  book or quill for Logs (it differs from You's book).

- [ ] **Step 1: Write the failing tests** in `layout.test.ts`:
  - `"opens every bar tool somewhere at 1440x820"`: the existing loop over `BAR_TOOLS`, now ten tools. Expect every one to be open.
  - `"restores a v2 layout holding the old ids"`: store a state whose leaves are `"hiscores"`, `"clans"`, `"map"`, `"page:/adventurers"` and `"page:/adventurer/zezima"`. Expect `restore(store(stored))` to keep all five contents.
  - `"keeps one of each tool when a page id and its bar alias are both stored"`: leaves `"logs"` and `"page:/adventurers"` in one tab dedupe to one, keeping the first.
- [ ] **Step 2:** Run `npx vitest run lib/play`. Expected: FAIL on the new tests.
- [ ] **Step 3: Implement.**
  - Update `tools.ts` and `LAYOUTS`.
  - In `restore`'s `deduplicate`, compare `toolForAddress(addressOfTool(c) ?? "")` when `addressOfTool` gives one, so an alias and its page id count as one.
  - Update `icons.ts` and the bar markup and CSS.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Check in the browser pane.** Use a tab of your own, never the user's.
  - The bar shows three groups.
  - The icon-only group has no labels at any width.
  - Hover and lit states still follow the state rules.
- [ ] **Step 6:** Commit: `Play: the bar leads with the community`.

### Task 3: The view data route

**Files:**
- Create: `lib/play/view-server.ts`, `app/api/play/view/route.ts`
- Test: `lib/play/view-route.test.ts`, mocked the way `lib/adventurer-log/timeline-route.test.ts` does it (`server-only`, `@/lib/db`, `@/lib/account/session-server`).

**Interfaces:**
- Consumes: `viewOf` (Task 1).
- Produces: the JSON body type, exported from `lib/play/views.ts` so the
  client shares it. Every field is already JSON-safe (no `Date`s in these
  types).
  ```ts
  export type ViewData =
    | { kind: "community"; hub: Hub; you: { username: string; look: Look | null } | null }
    | { kind: "logs"; page: DirectoryPage; wanted: string; notice: string | null; found: string | null }
    | { kind: "clans"; clans: ClanListing[] }
    | { kind: "clan"; loaded: LoadedClan; sitters: PhotoSitter[]; viewer: string | null }
    | { kind: "log"; data: Extract<LogPageData, { result: "ok" }>; css: string; viewer: TimelineViewer | null }
    | { kind: "missing"; text: string };
  export type ViewResponse = { title: string; view: ViewData };
  ```
- `loadView(address: string, viewer: string | null): Promise<ViewResponse | null>`.
  Null means the address has no native view or its kind has no server data
  (records, hiscores).

What each kind loads:

| Kind | How |
|---|---|
| community | `loadHub()`. `you` comes from `loadYourLook(viewer)` when signed in. |
| logs | Copy the page's search from `app/adventurers/page.tsx`: `toSafeName`, then `logStatement` and `parseLog`. A found name returns `found: <username>`, so the client opens that log. The cursor comes from `parseDirectoryCursor`. |
| log | `loadLogPage(name, viewer, show)`. `not_found` gives missing "There is no Adventurer Log for X." `banned` gives missing "This Adventurer Log is not available." `css` is computed exactly as `app/adventurer/[username]/page.tsx` does. `viewer` has the page's `reader` shape. |
| clans | `loadClanDirectory()`. |
| clan | `loadClan(slug)`; null gives missing "There is no such clan." Plus `loadPhotoSitters`, called as `app/clan/[slug]/page.tsx` calls it. |
| any thrown loader | missing "… are unavailable right now. Try again shortly.", in the page's wording. |

Titles: "Community", "Adventurer Logs", "<Display name>'s log" (via
`toDisplayName`), "Clans", the clan's name.

The route is `GET` with `?at=`:
- 400 when `viewOf(at)` is null;
- 404 when `loadView` returns null;
- `Cache-Control: no-store`.

- [ ] **Step 1: Write the failing tests:**
  - `"answers a log for a signed-out reader"`: viewer null, header fixture as in `timeline-route.test.ts`. Expect 200, `view.kind === "log"`, `view.viewer === null`.
  - `"says a banned log is not available"`.
  - `"sanitises the owner's stylesheet"`: `custom_css: "body{color:red}"`. Expect `view.css` to contain `.al-root`.
  - `"returns found for a directory search that matches"`: `?at=/adventurers?name=Zezima`. Expect `found === "zezima"`.
  - `"keeps a failing hub box failing and the rest ok"`: mock one box's query to throw. Expect that `HubBox.ok === false` and the others true.
  - `"refuses an address with no native view"`: `?at=/messages` gives 400.
- [ ] **Step 2:** Run `npx vitest run lib/play/view-route.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `view-server.ts` and the route.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `Play: one route for the data behind native panes`.

### Task 4: Native view shell, link takeover, per-pane back and forward

**Files:**
- Create: `components/play/views/NativeView.tsx`, `components/play/views/Views.module.css`
- Modify: `lib/play/views.ts`, `lib/play/layout.ts`, `components/play/PlayApp.tsx`
- Test: `lib/play/views.test.ts`, `lib/play/layout.test.ts`

**Interfaces:**
- Consumes: `viewOf`, `toolForAddress`, `isDetailKind`, `ViewResponse`.
- Produces:
  - `linkTarget(href: string, base: string, origin: string): { kind: "pane"; address: string } | { kind: "page"; address: string } | { kind: "outside"; url: string } | { kind: "here"; hash: string }`, in `views.ts`. It resolves `href` against `origin + base`:
    - same path with only a hash: `here`;
    - same origin with a native view: `pane`;
    - same origin without one: `page`;
    - anything else: `outside`.
  - `openAddress(state: State, address: string, size: Size, opts?: { another?: boolean }): Opened`, in `layout.ts`:
    1. A leaf in the active tab already holds this exact content: `already`.
    2. Otherwise, if the kind is a detail kind and `!opts.another`, and a leaf in the active tab holds the same kind: that leaf's content is replaced, with placement `{ kind: "fill", leafId }`.
    3. Otherwise: `openTool(state, toolForAddress(address), size)`.
  - `type ViewCtx = { open(address: string, opts?: { another?: boolean; from?: string }): void; openPage(address: string): void; account: PlayAccount | null; say(text: React.ReactNode): void }`
  - `<NativeView address={string} ctx={ViewCtx} render={(r: ViewResponse) => ReactNode} />`:
    - fetches `/api/play/view?at=`;
    - shows "Loading…" and, on failure, "Unavailable right now. Try again shortly." in the native panes' style;
    - a `found` from the logs route calls `ctx.open('/adventurer/'+found, { from: address })`.
  - `<ViewLinks base={string} ctx={ViewCtx}>`: a wrapper whose `onClickCapture` applies `linkTarget` to the closest `a[href]`.
    - Ctrl, Cmd, Shift and middle clicks pass through.
    - `outside` gets `window.open(url, "_blank", "noopener")`.
    - `here` scrolls the element with that id into view inside the pane.
    - `pane` calls `ctx.open`.
    - `page` calls `ctx.openPage`.
    - In every case it calls `preventDefault`.
    - Right-click on an anchor with a `pane` target opens the app's own menu with "Open in another pane", using the existing `MenuItem` and `menu` state in PlayApp.

**Per-pane trail:**
- PlayApp keeps `viewTrails: Map<leafId, Trail>`, reusing the `Trail` type from `PagePane`.
- When a pane's content changes through `ctx.open` (one pane per kind, or a link inside the pane replacing itself), the old address is pushed onto that leaf's trail.
- The pane header shows `NavArrow` back and forward `iconBtn`s only when the trail has somewhere to go.
- Using them sets the leaf's content to that address (`setContent`) without pushing.
- A link inside a log pane to another log replaces that pane, by rule 2 above.

- [ ] **Step 1: Write the failing tests:**
  - `linkTarget("?show=updates", "/adventurer/zezima", "https://zanaris.rs")` → `{ kind: "pane", address: "/adventurer/zezima?show=updates" }`
  - `linkTarget("#skills", "/adventurer/zezima", o)` → `{ kind: "here", hash: "skills" }`
  - `linkTarget("/messages", "/community", o)` → `page`
  - `linkTarget("https://discord.gg/x", "/community", o)` → `outside`
  - `linkTarget("//evil.example/x", "/community", o)` → `outside`
  - `openAddress`, a second log replaces the first: open `/adventurer/a`, then `/adventurer/b`. Expect one log leaf holding `page:/adventurer/b`, at the same leaf id.
  - `openAddress` with `another: true`: two log leaves.
  - `openAddress` of the same address twice: `already`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement `linkTarget`, `openAddress`, `NativeView` and
  `ViewLinks`. In PlayApp, `renderTool` checks
  `viewOf(addressOfTool(tool) ?? "")`:
  - a native kind renders its view (Tasks 5–9);
  - until a view exists, its kind falls through to `PagePane` as today.

  PlayApp's `open(tool)` goes through `openAddress` whenever `addressOfTool(tool)` has a view.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `Play: native views take their links over; one pane per log or clan, with back and forward`.

### Task 5: Community view

**Files:**
- Create: `components/play/views/CommunityView.tsx`. Modify: `PlayApp.tsx` (`renderTool` case).

**Interfaces:**
- Consumes: `NativeView`, `ViewLinks`, `ViewData` kind `community`.

The view draws the hub's boxes as kit sections, each a `.dialogHead`-style
heading and an `.items` well:

| Box | Draws | Links to |
|---|---|---|
| Square | the existing `components/community/Square.tsx` canvas, inside a well, if it renders cleanly with no site chrome; otherwise a row of `ChatheadFace`s with names | |
| Your log | signed in only | the log, plus "Character" and "Records" (these open framed pages) |
| Find a player | a kit `.input` and `.btn` | `ctx.open('/adventurers?name='+value)` |
| Top of the hiscores | five rows: rank, name, total level, chathead | each log; "Full hiscores" → `/hiscores` |
| Records | holder rows | each log; "Record board" → `/hiscores/records` |
| Recent activity | `DirectoryEntry` rows in kit style (chathead, name, activity, when) | each log; "All Adventurer Logs" → `/adventurers` |
| Clans | crest, name, members | each clan; "All clans" → `/clans` |

A box with `ok: false` shows "Unavailable right now." and the others still draw.

- [ ] **Step 1:** Render the view and wire `community` in `renderTool`.
- [ ] **Step 2: Browser check** in your own tab, signed in through `/dev/sign-in?u=zezima&next=/play` and signed out:
  - every box draws;
  - every link opens the expected pane;
  - the game frame's load count stays 0.
- [ ] **Step 3:** Commit: `Play: the Community pane`.

### Task 6: Logs and Clans directories

**Files:**
- Create: `LogsView.tsx`, `ClansView.tsx`. Modify: `PlayApp.tsx`.

Logs:
- the name box, which goes to `ctx.open('/adventurers?name=…', { from })`;
- `notice` text when there is one;
- entry rows as in the hub;
- "Older" and "Newer" paging, using the cursor fields the page links with (`at`, `after`). Each step opens the next address in the same pane, which pushes onto the trail.

Clans: each listing shows crest, name, member count and founded month (`formatMonth`), and links to its clan.

- [ ] **Step 1:** Render both views and wire them.
- [ ] **Step 2: Browser check:** search for a name that has a log (it opens that log), a name that doesn't (the notice), paging, and opening a clan.
- [ ] **Step 3:** Commit: `Play: the Adventurer Logs and Clans panes`.

### Task 7: Clan view

**Files:**
- Create: `ClanView.tsx`. Modify: `PlayApp.tsx`.

The view draws in the kit look:
- crest and name;
- world, founded, and the clan's words, as `app/clan/[slug]/page.tsx` shows them;
- `ClanPhoto` with `sitters`, if it renders without site chrome;
- members grouped by rank (`byRank`, `RANK_NAMES`, `RankIcon`), each linking to its log;
- notices, newest first.

Management links (for members with rights) open the framed clan tab page,
`CLAN_TAB_HREF`.

- [ ] **Step 1:** Render and wire it.
- [ ] **Step 2: Browser check:** open a clan from the hub and from the directory. One clan pane is reused.
- [ ] **Step 3:** Commit: `Play: the Clan pane`.

### Task 8: Log view in its own look, the scoped stylesheet, `/play`'s policy

**Files:**
- Create: `LogPaneView.tsx`. Modify: `lib/play/views.ts`, `PlayApp.tsx`, `next.config.ts`.
- Test: `lib/play/views.test.ts`

**Interfaces:**
- Produces: `scopedCss(css: string, username: string): string`. It returns
  `""` for an empty `css`, otherwise
  `@scope ([data-log="<username>"]) {\n<css>\n}`. A username outside
  `^[a-z0-9_]{1,12}$` returns `""`, because the name is unsafe to put in a
  selector.

Rendering: `<div data-log={username}><LogView … css={scopedCss(view.css, username)} /></div>`, with the props
`app/adventurer/[username]/page.tsx` passes:
- `bar` is the `ReportButton` for a signed-in non-owner, exactly as the page has it;
- `viewer` comes from the route.

The pane's body scrolls. Gz, replies and the owner's composer work as they
do on the page.

Policy: add `"/play"` to the list in `next.config.ts` that sets
`img-src 'self'; font-src 'self'; style-src 'self' 'unsafe-inline'`, and
extend its comment to say why.

- [ ] **Step 1: Write the failing tests** for `scopedCss`:
  - wraps a stylesheet;
  - empty stays empty;
  - `"Bad Name"` gives `""`;
  - the output contains the original text unchanged.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement `scopedCss` and the view, and update the policy.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Browser check.**
  - Give two local test logs different custom stylesheets through `/account/adventurer-log` in a framed pane.
  - Open both ("Open in another pane"). Each keeps its own styling only.
  - The console shows no CSP violations from the app: images, fonts, chatheads, the square, the world list.
  - Gz on someone else's log works. The timeline's `?show=` filter and paging work in place.
  - The game frame's load count stays 0.
- [ ] **Step 6:** Commit: `Play: Adventurer Logs in their own look, each stylesheet kept to its pane`.

### Task 9: Records and Hiscores views in the kit look

**Files:**
- Create: `RecordsView.tsx`, `HiscoresView.tsx`. Modify: `PlayApp.tsx`; `components/play/tools.tsx` (delete `HiscoresPane` and anything only it used).

**Interfaces:**
- Consumes the existing parsing helpers that `RecordsBoard` and `HiscoresTable` import:
  - `parseBoardParams`, `parseBoardResponse`, `boardHref` (`lib/records/api.ts`), and `RECORD_DURATIONS`, `recordDuration`, `DEFAULT_DURATION` (`lib/records/durations.ts`);
  - `parseTableParams`, `tableHref` (`lib/hiscores/params.ts`), `parseHiscoresResponse` (`lib/hiscores/api.ts`), and the table's private `apiQuery`.
  - `apiQuery` moves out of `HiscoresTable.tsx` into an export of `lib/hiscores/params.ts`, so both the site table and the view import it.
- Each view reads its parameters from its **address's query**, not from
  `useSearchParams`. Changing duration, category or page means `ctx.open`
  of the new address, in the same pane, pushing onto the trail.
- The kit look: duration and category as `.seg` controls; rows in `.items`; names link to logs.
- Hiscores keeps the table's own "find a player by name": it goes to `/hiscores?name=…`, as the table does.

- [ ] **Step 1:** Implement both views and wire them. Remove `HiscoresPane`.
- [ ] **Step 2:** Run `npx vitest run` for the whole suite. Expected: only the known `lib/items/objects.test.ts` failure.
- [ ] **Step 3: Browser check:** switch durations and categories, use back and forward, find a player, and click a name (it opens that log).
- [ ] **Step 4:** Commit: `Play: Hiscores and Records drawn by the app`.

### Task 10: Click-through review and PR

- [ ] **Step 1:** Dispatch one review agent with the round-three method:
  real mouse input, the game frame's `load` count and element identity.
  - Scope: every link and control in every new view, signed in and out, at 1440×900 and 1280×720.
  - It counts the game frame's loads and checks its identity.
  - It reports anything that loads a top-level page, any pane that opened twice for one log or clan, any site chrome inside a pane, and any CSP violation.
- [ ] **Step 2:** Fix what it finds. Re-run the gate.
- [ ] **Step 3:** Push `claude/kit-app`. Update the description of PR
  Zanaris-rs/Website#75 with `GH_TOKEN=$(gh auth token -u Zanaris274) gh pr edit`.
  Check the author with `gh pr view 75 --json author`.
