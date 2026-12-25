# /play, project 1: native community panes

## Intent

zanaris.rs is becoming the app: the website and `/play` turn into one
thing. The owner chose "option A": every zanaris.rs address is a place in the
app, so a shared link such as `/adventurer/zezima` opens the app with that log
in a pane. There is no separate website behind it.

The work is split into four projects, done in this order:

1. **Native community panes, with a top bar that leads with them** (this document).
2. **Addresses open the app.** Every address opens the right pane and the
   address bar follows what's open. `/` becomes disclaimer → welcome → app.
3. **Your own things, native:** Messages, account settings, invites, editing
   your log (character, outfit, clan, Start/Stop records).
4. **Phones:** one pane at a time.

The owner asked for this because:

- the community features are what Zanaris has built, and the bar didn't lead with them;
- panes that frame website pages feel "lost in translation", so the UI isn't consistent.

Success for project 1:

- the community sections are panes drawn by the app in the app's own look, not framed pages;
- they're the first thing in the bar;
- every pane knows exactly what it shows (Zezima's log, not just "a log"),
  so project 2 can give each pane an address.

## Goals

- Native panes for the five sections the website already groups as community:
  - **Community:** the hub, with these boxes:
    - who's in the square
    - recent activity
    - top of the hiscores
    - record holders
    - clans
    - find a player
    - your log, when signed in
  - **Hiscores:** the rankings table (`HiscoresTable`, which already finds a
    player by name), restyled to the kit look the same way as Records. It
    replaces today's one-player lookup pane, which can't reach the table. A
    player's hiscores is their log's Skills section (`/hiscores/player/x`
    already redirects to `/adventurer/x#skills`). *(Builder's call, after
    the review: the registry gives `/hiscores` to one thing, and it should be
    the thing the website's address means.)*
  - **Records:** the record board.
  - **Adventurer Logs:** the directory, and one player's log.
  - **Clans:** the directory, and one clan.
- The bar's right-hand side, in this order:
  ```
  Community  Hiscores  Records  Logs  Clans │ Chat  News │ Worlds Timers Map (icons only) │ You
  ```
  Worlds, Timers and Map keep their tooltips and right-click menus.
- A pane's content is an **address**. The same value that project 2 puts in
  the address bar.
- Everything a reader can do on these pages today works in the pane:
  - read
  - filter a log's timeline (`?show=`)
  - page through the directory and the timeline
  - find a player
  - report a log, for a signed-in reader
  - the log's own interactions that `Timeline` already has, which call their
    APIs directly: gz, replies, deleting your reply, and the owner's update
    composer

  *(Builder's call, after the review.)* These are what make a log
  community, they already work outside a page, and removing them would make
  the app worse than today's framed log. They are kept and covered by tests.
  "Edit your character" and the other links into the log's settings pages
  stay framed until project 3.

## Non-goals (later projects)

- The settings pages behind your log and clan:
  - character, outfit and words
  - log settings and stylesheet
  - clan management
  - Start/Stop records
  - messages, account, invites

  These are project 3. Until then their links open the current page in a
  framed pane, as now. (The log's in-place interactions are kept; see Goals.)
- The address bar and Back/Forward following panes: project 2.
- Disclaimer and welcome screens: project 2.
- Phone layout: project 4.
- Economy, genealogy, bans, news posts and the world list as native panes. They
  stay framed for now.

## Anti-goals: this fails even if it works

- **It blends the two looks.** Pane chrome and app UI are the kit's look: bevels,
  stone, the state system in `Play.module.css`. The website's 2004 chrome
  (chains, parchment panels, title boxes) must not appear inside a pane. A
  player's log keeps its own look (see "Decided by the owner").
- **It spawns endless panes.** Opening twenty logs from the directory must not
  make twenty panes.
- **It touches the game.** A native pane must never reload or move the game frame.
- **The data comes from two places.** Panes must read through the same
  `lib/` loaders the pages use, never a second query for the same thing.
- **It loses its look on purpose.** A log is a player's self-expression (owner
  feedback, 2026-09): game fonts, chatheads, persona, the owner's stylesheet.
  A native log that drops those is a regression, not a simplification.

## Constraints

- **The game frame.** It is one iframe owned by the page and laid over the
  game leaf (`PlayApp.tsx`). Nothing in this project may change that.
- **Pane tree and storage.**
  - The pane tree is `lib/play/tree.ts`, and tabs and placement are `lib/play/layout.ts`.
  - Stored layouts use key `zanaris.play.v2`.
  - `restore` validates every content id with `isToolId`.
  - A layout saved before this project must still restore.
- **Existing native panes** are in `components/play/tools.tsx` (You, Chat,
  Hiscores, Worlds, Timers, News, Settings). They are client components fed
  by `PlayCtx`.
- **Data loaders.** Each one already exists and is server-only (it uses the
  database and the session):

  | What | Loader | File |
  |---|---|---|
  | Community hub | `loadHub` | `lib/community/hub.ts` |
  | Log directory | `loadDirectory` | `lib/adventurer-log/directory.ts` |
  | One log | `loadLogPage(username, viewer, show)` | `lib/adventurer-log/page-data.ts` |
  | Clan directory | `loadClanDirectory` | `lib/clans/page-data.ts` |
  | One clan | `loadClan`, `loadPhotoSitters` | `lib/clans/page-data.ts` |
  | Hiscores | client component, fetches `/api/hiscores` | |
  | Record board | client component, fetches `/api/records/board` | |

  A log's timeline already pages through
  `/api/adventurer-log/[username]/timeline`.
- **Rendering pieces.** `LogView` and its pieces (`components/adventurer-log/`)
  import only types and other components, so they can render in the browser.
  The owner's stylesheet is cleaned on the server by `sanitizeCss(css, owner)`.
- **Lint.** It runs the React Compiler rules:
  - `react-hooks/refs`
  - `react-hooks/immutability`
  - `set-state-in-effect`

  Pass render-time helpers as JSX components, not as object arguments that hold callbacks.
- **Public repository.** Nothing identifying goes into code or docs.

## Approaches considered

1. **Address-keyed panes, a view registry and one data endpoint (chosen).**
   - A pane holds an address (`/adventurer/zezima`, `/clan/wise-old-men`).
   - A registry in `lib/play/views.ts` maps address patterns to a native view.
   - Addresses the registry doesn't know fall back to the framed page pane, as today.
   - Native views fetch their data from one route,
     `GET /api/play/view?at=<address>`, which calls the same loaders the
     pages use and returns JSON.
   - Project 2 then only has to sync this same value with the address bar.
2. **Named ids per feature with their own endpoints** (`log:zezima`,
   `/api/play/log/zezima`, …). Simple to start with, but every feature invents
   its own id format and route. Project 2 would need a mapping from every id
   to an address and back, so it is the same work done twice.
3. **Server components rendered into panes** (server actions returning
   rendered markup). This reuses the pages almost as they are. But the panes
   live in a client app with its own state and look, so the website's markup
   and styles would come along. It works against "consistent UI", and it
   ties pane rendering to framework behaviour this project hasn't needed so far.

## Design

### A pane's content is an address

- `Content` stays `"game" | "empty" | ToolId`.
- The existing `page:/…` tool id is the address form: `page:/adventurer/zezima`.
- Bar tools are named addresses:

  | Tool | Address |
  |---|---|
  | `community` | `/community` |
  | `hiscores` | `/hiscores` |
  | `records` | `/hiscores/records` |
  | `logs` | `/adventurers` |
  | `clans` | `/clans` |
  | `map` | `/worldmap` |
  | `news` | `/news` |

- Chat, worlds, timers, you and settings have no page; they stay plain ids.
- `isToolId` accepts the new bar ids. `restore` keeps reading old layouts unchanged.
- Addresses are normalised before they are stored:
  - path, plus only the query keys the view declares (e.g. `show` for a log);
  - names lower-cased the way `nameFrom` and `slugFrom` already do.

### The view registry

`lib/play/views.ts` is pure and testable. Each entry has:

- an address pattern (`/adventurer/:name`, `/clan/:slug`, `/adventurers`, …);
- a **kind** (`log`, `clan`, `logs`, `clans`, `community`, `records`, `hiscores`);
- a title function (`Zezima's log`);
- the icon used on the pane and its tab.

`viewOf(address)` returns the match or null. Null means the framed page pane.

### The data route

`GET /api/play/view?at=<address>`:

- Matches the registry and calls the page's loader.
- Returns `{ kind, title, data }` as JSON. Dates become ISO strings.
- Uses the reader's session where the page does (a log's `viewer`, the hub's
  "your log").
- For a log, it returns the owner's stylesheet already sanitised by
  `sanitizeCss`, exactly as the page does.
- Not found and banned come back as their own kinds, so the pane can say so.
- Caching: no-store when the reader is signed in. Otherwise the same freshness
  the page has.

### The native views

These live in `components/play/views/`. Each is a client component that:

- takes `{ address, ctx }`;
- fetches the data route;
- draws in the app's look: wells, rows, `.items`, `.btn`, the shared states.

| View | Draws | Clicking an item opens |
|---|---|---|
| **Community** | the hub's boxes as kit sections. The square uses the existing `Square` piece if it can sit inside kit chrome; otherwise a chathead strip in the same spirit | each row: a log, a clan, the record board, the full hiscores, the directory |
| **Logs** | the directory with its cursor paging and its name search | each entry: a log |
| **Clans** | the clan directory | each entry: a clan |
| **Clan** | crest, name, members by rank, notices, photo sitters, from `loadClan` and `loadPhotoSitters` | |
| **Log** | `LogView` in its own look, with the owner's stylesheet scoped to the pane (see "Decided by the owner") | another log, a clan, the record board: by the link rules |
| **Records** | the existing `RecordsBoard` logic, restyled to the kit look (the component and its parts are reused; only its look changes) | |
| **Hiscores** | unchanged | a player name: that player's log |

### Links inside a view

`LogView`, `RecordsBoard`, `HiscoresTable` and `DirectoryEntryRow` render plain
`<a href>` links and relative `?show=` links. Clicked inside the app, these
would load a new top-level page and end the game.

Every view therefore takes its links over, as `PagePane` does inside its frame,
with one capturing click handler on the view's root:

- an address the registry knows opens or replaces a pane (rules below);
- any other address on this site opens a framed page pane;
- another site opens a new browser tab;
- modified clicks (Ctrl, Cmd, middle button) are left to the browser.

This needs an agent click-through test that clicks every link in every view
and checks the game frame's `load` count.

### Opening, reusing and navigating

- **One pane per kind.** Opening a log when a log pane is already open in
  this tab replaces that pane's content instead of adding a pane. The same
  holds for a clan. Directories and the hub are single by nature.
  - Right-click on an item: "Open in another pane".
  - This is what keeps the number of panes bounded.
- **Back and forward.** A pane keeps its own back/forward list of addresses,
  like page panes' trails today (`PagePane` `Trail`), stored per leaf. Its
  header gets ← → only when there is somewhere to go. There are no in-pane
  address bars: the app's look, no wording.
- **Placement.**
  - Opening something that isn't open goes where the bar would put it (`whereWouldOpen`).
  - Something already open is shown and flashed, as tools are today.
- **Links that leave project 1's scope** open as framed page panes, exactly as
  now: anything to edit, `/messages`, the economy, and so on.

### The bar

`BAR_TOOLS` becomes:

```
community, hiscores, records, logs, clans, chat, news, worlds, timers, map
```

The bar draws three groups with a separator between each:

- the community five, with labels;
- Chat and News, with labels;
- Worlds, Timers and Map, as icons only.

The responsive rule that hides `.toolName` under 1240px keeps working, and the
icon-only group never shows labels. New tools need icons: Community, Records
and Logs reuse the site's existing section icons or game sprites, chosen to
match the kit's set.

### Tests

- **`views.ts`:** pattern matching, normalisation, titles, unknown addresses.
- **The data route:** each kind, not found, banned, session use. The loaders
  are mocked the way existing route tests do.
- **`layout.ts`:**
  - one-pane-per-kind replacement;
  - restoring a v2 layout that holds old ids;
  - the random walk still holds with address contents.
- **Agents click through the panes**, using the round-three method. The game
  frame's `load` count and identity must not change.

### The owner's stylesheet in the app

These are builder's calls, after the review.

- **Scope.** `sanitizeCss` prefixes every rule with `.al-root`, which is the
  same for every log. In the app, each log's stylesheet is wrapped at render
  time in `@scope ([data-log="<name>"]) { … }`, and the log is rendered inside
  a wrapper carrying that attribute. Two logs open at once then can't style each
  other. The sanitizer, the website and the settings preview are unchanged.
- **Backstop.** The stylesheet security policy that `/adventurer/*` and
  `/clan/*` carry (`img-src 'self' data:; font-src 'self'; style-src 'self'
  'unsafe-inline'`) is extended to `/play`. It sets no `default-src`, so it
  doesn't touch the game frame, chat's WebSocket or fetches. Checking that
  every image and font the app loads is its own is part of the work.

## Decided by the owner: a log keeps its own look

Inside the app, a player's Adventurer Log is drawn in **its own look**:

- `LogView` with its game fonts, card, persona stage and the owner's
  stylesheet, scoped to its pane as described above;
- the pane header and everything around it in the kit's look.

The owner chose this over redrawing logs in the kit look. Reason: the log is
the one place a player decides how things look, and redrawing it would end
custom log styling in the app.

This is the one deliberate exception to "never blend the two looks". It holds
because a log is the player's own content inside an app pane, not the
website's chrome.

## Noted for project 2: Zanaris, the nexus

The owner wants the app to pay homage to what Zanaris was meant to be: a
nexus plane where different realities converge. As the owner put it, the canon
now is that Zanaris is the moon. This shapes the disclaimer → welcome → app
arrival in project 2: its imagery, words and transition. It may also
touch names in the app, for example what the hub is called. Project 1 changes
no copy for it.

## Left to the builder

- Exact icons for Community, Records and Logs, from existing assets.
- How each hub box is laid out in kit wells.
- Loading and error states in each view. They follow the existing native
  panes' conventions ("unavailable right now").
- Whether `RecordsBoard` is restyled with a prop or split into logic and view.
