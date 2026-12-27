# /play projects 2–4: the whole site is the app — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every zanaris.rs address opens the app at that place, with a disclaimer → welcome arrival; every personal page is a native pane; phones show one pane at a time.

**Architecture:** A pure entry decision (`lib/play/entry.ts`) drives `proxy.ts`, which rewrites top-level document requests to `/play?at=…`. PlayApp opens `at`, mirrors the place it last opened into the address bar with same-document history, and shows arrival sheets once per browser. Personal pages split into a shared server loader plus the forms they already have; `view-server.ts` serves those loaders to native views that wrap the forms in kit sections. A `PlaceNav` context lets reused forms re-read or move their place instead of the window. Phone mode is a second way of drawing the same tab tree.

**Tech Stack:** Next 16 (App Router, `proxy.ts`), React 19.2, TypeScript, CSS modules, vitest.

**Spec:** `docs/superpowers/specs/2026-12-25-play-whole-site-design.md`

## Global Constraints

- Everything lands on `claude/kit-app` (Website#75).
- The game iframe (`src` contains `rs2.cgi`) is never reloaded, replaced, or navigated away from by anything here.
- A request with `Sec-Fetch-Dest` other than `document` never gets the app.
- Kit look for every native pane; the log stays in its own look.
- Gate before each commit: `npx tsc --noEmit`, `npx eslint .`, `npx vitest run lib/play` (with `set -o pipefail`).

## Review Focus

1. A frame, fetch, bot, `/api`, `/staff`, `/join/<code>`, a static file, a non-GET: never the app. Task 1 tests.
2. Back/Forward between places never reloads the game. Task 2 browser check (load count).
3. A personal place opened signed out gives the sign-in state, not an error. Task 5 route tests.
4. A form that reloaded its page re-reads its pane. Tasks 4 and 6–9 browser checks.
5. Phone width and back keeps the tree and the same game element. Task 10 test (tree untouched) and browser check.

---

### Task 1: Which requests get the app

**Files:** Create `lib/play/entry.ts`, `lib/play/entry.test.ts`, `proxy.ts`. Modify `app/play/page.tsx`, `components/play/PlayApp.tsx` (prop only).

**Interfaces:**
- Produces: `entryFor(req: { method: string; path: string; search: string; dest: string | null; userAgent: string | null }): { kind: "app"; at: string } | { kind: "page" }`. `at` is `path + search`; `/`, `/title`, `/play` give `at: "/"`.
- Produces: PlayApp prop `start: string | null` (the address it was opened at; null at `/play` with no `at`).

- [ ] Tests first: app for `document` GETs of `/`, `/adventurer/zezima?show=posts`, `/account`, `/news/x`; page for `dest: "iframe"`, `"empty"`, null, a bot UA (`Discordbot`, `Googlebot`, `facebookexternalhit`, `Twitterbot`, `Slackbot`), `POST`, `/api/x`, `/_next/x`, `/play`, `/play/stub-game.html`, `/favicon.ico`, `/img/x.jpg`, `/staff`, `/staff/reports/1`, `/dev/x`, `/join/abc`, `/worldmap/full`.
- [ ] Implement; `proxy.ts` rewrites "app" to `/play?at=<encoded>`, with a matcher that skips `_next`, `api` and dotted paths.
- [ ] `/play` page validates `at` (starts with `/`, ≤ 512 chars) and passes `start`.
- [ ] Commit `Play: every page address opens the app`.

### Task 2: The app opens its address, and the address bar follows

**Files:** Modify `components/play/PlayApp.tsx`; `lib/play/views.ts` (`historyUrl`).

**Interfaces:**
- Produces: `historyUrl(address: string | null): string` — the URL the bar shows for a place (`/play` for null or `/`).
- [ ] Test `historyUrl` first.
- [ ] On first ready, `start` (not `/`) opens via `openAt` (native or framed); `/account/login` opens the login menu; `/disclaimer` opens the disclaimer sheet.
- [ ] Every user-driven `openAt`/framed open pushes `historyUrl(address)` (skip when equal to the current URL); `replaceHere` replaces; `popstate` opens `event.state.at` without pushing.
- [ ] Browser check: open a log, a clan, Back, Forward, reload a deep URL; game load count 0 (except the deliberate reload).
- [ ] Commit `Play: the address bar follows the app`.

### Task 3: Arrival

**Files:** Create `lib/play/arrival.ts` (+ test), `components/site/DisclaimerText.tsx`, `components/play/Arrival.tsx`. Modify `components/site/Disclaimer.tsx`, `PlayApp.tsx`.

**Interfaces:**
- Produces: `arrivalStep(stored: string | null): "disclaimer" | "welcome" | null` and `ARRIVAL_KEY`; stored values `"disclaimer"` (disclaimer seen) and `"welcome"` (both seen).
- [ ] Tests first for `arrivalStep`.
- [ ] `DisclaimerText` holds the words; the site's `Disclaimer` renders it in its Panel; the app's sheet renders it in the kit's.
- [ ] Welcome sheet: the nexus/moon homage, "Enter Zanaris".
- [ ] Commit `Play: arrival, disclaimer then welcome`.

### Task 4: Forms ask their place, not the window

**Files:** Create `components/site/PlaceNav.tsx`. Modify `InviteList.tsx`, `RecordLive.tsx`, `TicketReplyForm.tsx`, `useClanWrite.tsx`, `CharacterLook.tsx`, `LoginForm.tsx`, `LogoutButton.tsx`.

**Interfaces:**
- Produces: `PlaceNavProvider({ value, children })`, `usePlaceNav(): { reload(): void; go(href: string): void }`. Default (no provider): `reload` = `router.refresh()` where the component used it, else `location.reload()`; `go` = `location.assign`. Each component keeps its current default.
- [ ] Replace each call site; site behaviour unchanged.
- [ ] Commit `Site: forms ask their place to reload or move`.

### Task 5: Personal places in the registry and the data route

**Files:** Modify `lib/play/views.ts`, `lib/play/view-server.ts`, `lib/play/views.test.ts`, `lib/play/view-route.test.ts`, and each personal page, whose data assembly moves into a shared loader (`lib/account/pages.ts`, `lib/adventurer-log/owner-pages.ts`, `lib/messages/pages.ts`).

**Interfaces:**
- Produces: kinds `account`, `email`, `password`, `invites`, `myrecords`, `logsettings`, `myclan`, `character`, `outfit`, `messages`, `message`, `newticket`, `ticket`; `ViewData` arms for each, plus `{ kind: "signin"; what: string }`.
- [ ] Tests first: registry canonical forms for each address; route gives `signin` for every personal kind with no session.
- [ ] Loaders shared by page and route.
- [ ] Commit `Play: personal places and their data`.

### Tasks 6–9: Personal views

Each: a view component under `components/play/views/personal/`, wrapped in `Personal` (kit sections; kit controls for the reused forms), `PlaceNavProvider` from the pane, added to `NATIVE_KINDS`, browser-checked, committed.

- **6:** Account, email, password, invites. Commit `Play: your account, natively`.
- **7:** Your records, log settings, your clan. Commit `Play: your records, log and clan settings, natively`.
- **8:** Character (look, words, sheet) and the outfit editor. Commit `Play: your character and outfits, natively`.
- **9:** Messages, a message, a new ticket, a ticket. Commit `Play: messages, natively`.

### Task 10: Phones

**Files:** Modify `PlayApp.tsx`, `Play.module.css`; `lib/play/layout.ts` (`phonePanes`).

**Interfaces:**
- Produces: `phonePanes(tab: Tab): Leaf[]` in reading order, and app state `shown: leafId` per tab (not stored in the tree).
- [ ] Test `phonePanes` first, and that phone mode never changes the tree.
- [ ] Below 720px: one pane, strip of panes, Tools menu; game hidden when not shown, never unmounted; strip marks it running.
- [ ] Browser check at 375×812 and back to desktop; game element and load count.
- [ ] Commit `Play: phones, one pane at a time`.

### Task 11: Review and PR

- [ ] Click-through agent: addresses (deep links, Back/Forward), arrival, every personal pane signed in and out, phone width.
- [ ] Fix; final whole-branch review; push; update PR #75's description; check the author.
