import type { NextConfig } from "next";

import { requestCardFiles } from "./lib/og/files";
import { TROPHY_ITEMS } from "./lib/og/trophy-items";
import { APP_CSP } from "./lib/play/entry";

const nextConfig: NextConfig = {
  // The site runs on Vercel as a Node app: hiscores and registration are
  // server-side route handlers, so there is no static export any more.
  trailingSlash: false,
  images: { unoptimized: true },

  // A log's link preview draws the chathead on the server
  // (`lib/chathead/server.ts`) with the renderer and models the browser
  // fetches from `public/`. `public/` is served by the CDN rather than
  // shipped with the functions, and the renderer is imported past the
  // bundler on purpose (`turbopackIgnore`), so the function only gets the two
  // files if the build's trace spots their paths. Turbopack does today; this
  // says so outright, so the preview does not depend on it.
  //
  // The key matches the image route (`/adventurer/[username]/opengraph-
  // image`). The page's own trace picks the files up too, because the page
  // imports the image module for its `og:image` size and alt.
  //
  // Every card drawn on a request also reads the game fonts, the frame, the
  // cobbles and its sprites from disk (`lib/og/files.ts` lists them). The
  // drop-table cards are drawn while building, so they need nothing here.
  outputFileTracingIncludes: {
    // The News pane reads the posts on a request (`lib/play/view-server.ts`),
    // where the news pages read them while building.
    "/api/play/view": ["./content/news/*.md"],
    "/adventurer/*/opengraph-image*": [
      "./public/game/chathead/renderer.js",
      "./public/game/chathead/models.bin",
      ...requestCardFiles(TROPHY_ITEMS),
    ],
    // A shared hiscores address's card (`app/api/og/hiscores`): the same
    // player card, so the same files.
    "/api/og/hiscores": [
      "./public/game/chathead/renderer.js",
      "./public/game/chathead/models.bin",
      ...requestCardFiles(TROPHY_ITEMS),
    ],
  },

  async redirects() {
    return [
      {
        // www.zanaris.rs serves the site directly today, so the same page can
        // be reached at two hostnames. That is a nuisance for canonical URLs
        // and a real problem for the website session cookie Part 2 adds: it is
        // host-only (no Domain attribute), so a login on the apex is invisible
        // on www and the reader is silently signed out by a link.
        source: "/:path*",
        has: [{ type: "host", value: "www.zanaris.rs" }],
        destination: "https://zanaris.rs/:path*",
        permanent: true, // 308: keeps the method, and browsers cache it
      },
      {
        // The record board is a hiscores page and moved under them a day
        // after it launched; links to the old address keep working. The query
        // (`?category=9`) is passed through, so a shared board still opens on
        // the same skill.
        source: "/records",
        destination: "/hiscores/records",
        permanent: true,
      },
      {
        // The Adventurer Log launched at `/adventurer-log/<name>` and moved to
        // `/adventurer/<name>` (with the directory at `/adventurers`) a day
        // later, for a shorter address to share. The old links keep working;
        // `lib/adventurer-log/href.ts` is where the new ones come from.
        source: "/adventurer-log",
        destination: "/adventurers",
        permanent: true,
      },
      {
        source: "/adventurer-log/:username",
        destination: "/adventurer/:username",
        permanent: true,
      },
      {
        // Sprint 5 folded the Outfits page into Character › Look (clicking
        // an outfit there wears it); the editor itself moved to
        // /account/adventurer-log/character/outfit/<1-10>.
        source: "/account/adventurer-log/outfits",
        destination: "/account/adventurer-log/character",
        permanent: true,
      },
    ];
  },

  async headers() {
    return [
      {
        // The map data the applet fetches. It is a 425 KB Jagex archive, not
        // anything a browser should try to interpret, and it only changes when
        // the content maps do — so it is typed as a plain byte stream and
        // cached hard, with a day of stale-while-revalidate behind it.
        source: "/worldmap.jag",
        headers: [
          { key: "Content-Type", value: "application/octet-stream" },
          {
            key: "Cache-Control",
            value: "public, max-age=3600, stale-while-revalidate=86400",
          },
        ],
      },
      {
        // The applet itself: outside the Next bundle (see
        // components/worldmap/WorldMapCanvas.tsx), so it needs its own
        // caching rather than a build-hashed filename.
        source: "/js/mapview.js",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600, stale-while-revalidate=86400",
          },
        ],
      },
      {
        // The game icons (see "Game icons" in the README). Static files
        // default to `max-age=0`, which is one re-check per file per page
        // view, and /economy puts about 130 of them on a page — so the
        // default costs a hundred-odd requests for pictures that change only
        // when someone repacks the engine and re-runs `icons:update`.
        //
        // A year, and immutable: never re-checked. The filenames are object
        // ids rather than content hashes, so that is only safe because
        // `itemIconSrc` / `skillIconSrc` put the generated set's version in
        // the URL (`?v=`). A regeneration changes the version, so it changes
        // every URL and reaches readers at once, which a shorter max-age
        // could not do anyway — nothing can purge a browser cache.
        //
        // This also covers a hand-written path with no `?v=`, which would be
        // cached for a year and never corrected. Don't write one: the README
        // and the icons skill both say to call the helpers.
        source: "/img/game/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        // The game's own webfonts (scripts/game-fonts/build.ts). Unlike the
        // chathead renderer and the icons, a plain CSS `@font-face` `src`
        // cannot carry a `?v=` — nothing in game-fonts.css can read
        // metrics.json's version — so the URL never changes when the fonts
        // are regenerated. A year-long immutable cache would then serve a
        // stale font forever; this revalidates hourly instead. There is no
        // broader `/game/:path*` rule for this to collide with today, but if
        // one is ever added, it must come before this entry: Next applies
        // every matching rule for a path and a later one wins on repeated
        // keys, so the narrower, shorter-cache rule for fonts has to be last.
        source: "/game/fonts/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600, must-revalidate",
          },
        ],
      },
      {
        // The chathead renderer and what it draws from — `models.bin` for
        // chatheads, `bodies.bin` for figures (`scripts/update-chathead.sh`)
        // — on the same terms as the icons: `lib/chathead/load.ts` asks for
        // each with its build's `?v=`, so a year is safe and a regeneration
        // reaches readers at once.
        source: "/game/chathead/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        // The scenes' backdrops (`scripts/update-scenes.sh`), on the same
        // terms: `sceneSrc` (lib/scenes/spots.ts) puts the build's version in
        // every URL, so a year is safe and a regeneration reaches readers at
        // once. Like the chathead rule, it matches no path the fonts' rule
        // above does, so their order does not matter.
        source: "/game/scenes/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      // The Adventurer Log draws an owner's own stylesheet
      // (lib/adventurer-log/css.ts). The sanitiser already refuses anything
      // that loads from elsewhere; this is the backstop if it ever misses:
      // pictures and fonts from this site only, and styles from this site or
      // inline - which also refuses a remote @import. Scripts and connections
      // are left alone: the page loads the chathead renderer from here, and
      // nothing an owner writes can add a script.
      //
      // Every link into and out of a log is a plain <a> (the site's rule), so
      // this header is on every log and every clan page a reader sees - a
      // clan's words and crest are drawn in the same fonts and pictures - and
      // and /play (below) keeps the same backstop: it draws logs in its own
      // panes with their owners' stylesheets (each kept to its pane by
      // `@scope`, not by this).
      ...["/adventurer/:path*", "/clan/:path*"].map((source) => ({
        source,
        headers: [
          {
            key: "Content-Security-Policy",
            value: "img-src 'self'; font-src 'self'; style-src 'self' 'unsafe-inline'",
          },
        ],
      })),
      // The app. `proxy.ts` sends the same policy with the app at every other
      // address.
      {
        source: "/play",
        headers: [{ key: "Content-Security-Policy", value: APP_CSP }],
      },
      // Nothing signed in may be framed. `SameSite=Lax` keeps the session
      // cookie out of a frame on *another* site, but not out of one on a
      // sibling host: `www.zanaris.rs` and the worlds (`*.play.zanaris.rs`,
      // and `w2.zanaris.rs`, which runs through a tunnel) are same-site, so a
      // page there framing `https://zanaris.rs/account` gets the cookie sent
      // with it. That is a signed-in account centre inside
      // somebody else's layout, which is one invisible frame away from a
      // reader pressing "Change email", or a moderator pressing a staff
      // control, without seeing what they pressed. Neither Lax nor the Origin
      // check on the POST prevents the click; this does.
      //
      // `frame-ancestors 'none'` rather than `X-Frame-Options: DENY`: it is
      // the header that is actually specified, it covers every ancestor rather
      // than just the parent, and it cannot be overridden by a `<meta>` tag.
      //
      // The public half of the site is deliberately left framable: /worldmap,
      // /hiscores and the news pages are things people embed, and there is no
      // cookie behind them to abuse. Both the bare path and the subtree are
      // listed because they are two matches, not one.
      //
      // `'self'` rather than `'none'` for the account and messages pages:
      // `/play` opens them in a pane, which is a frame on this exact origin.
      // `'self'` is the scheme, host and port of the page itself, so the
      // sibling hosts above are still refused; only zanaris.rs may frame
      // zanaris.rs. The staff pages are never opened in a pane and keep
      // `'none'`.
      ...[
        "/account",
        "/account/:path*",
        "/messages",
        "/messages/:path*",
      ].map((source) => ({
        source,
        headers: [
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'self'",
          },
        ],
      })),
      ...["/staff", "/staff/:path*"].map((source) => ({
        source,
        headers: [
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'",
          },
        ],
      })),
      {
        // The log's settings page holds the owner's stylesheet in a code
        // editor (components/adventurer-log/CssEditor.tsx) and draws none of
        // it, but it keeps the log's backstop all the same: it costs nothing,
        // and the page is one change away from drawing a stylesheet pasted
        // in from someone else. `data:` pictures as well, because the code
        // editor draws its own lint marks with them; nothing an owner writes
        // can use one (the sanitiser lets through /img/ and nothing else).
        //
        // After the /account entries, and repeating their frame-ancestors:
        // two entries that set the same header on one path do not merge, the
        // later one wins.
        source: "/account/adventurer-log",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'self'; img-src 'self' data:; font-src 'self'; style-src 'self' 'unsafe-inline'",
          },
        ],
      },
      // Character (Look, Words, Sheet and the outfit editor under
      // /character/outfit/<n>) draws the log's own card and dialogue box,
      // with the owner's words in them, so it takes the log's policy; the
      // Clan tab draws the same chatheads and crests. Each exact path has
      // its own entry, and the editor's dynamic path is covered by
      // /character/:path*. Like the entry above, each repeats the account
      // pages' frame-ancestors, which it would otherwise replace: the later
      // entry wins.
      ...[
        "/account/adventurer-log/character",
        "/account/adventurer-log/character/words",
        "/account/adventurer-log/character/sheet",
        "/account/adventurer-log/character/:path*",
        "/account/adventurer-log/clan",
      ].map((source) => ({
        source,
        headers: [
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'self'; img-src 'self'; font-src 'self'; style-src 'self' 'unsafe-inline'",
          },
        ],
      })),
    ];
  },
};

export default nextConfig;
