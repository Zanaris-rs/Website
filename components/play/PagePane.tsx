"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { NavArrow, OpenExternal, Reload } from "./Glyphs";
import s from "./Play.module.css";

/**
 * One of this site's own pages in a pane.
 *
 * A frame shares the window's back/forward history: every navigation inside
 * any frame adds an entry, and `history.back()` from any of them steps
 * whichever frame moved last, the game's included. So this pane never touches
 * that history. It keeps its own list of where it has been, moves with
 * `location.replace()` (which adds no entry), and takes over every link
 * clicked inside it:
 *
 * - a page on this site opens in this pane;
 * - the game (a world's client, or `/play` itself) is never opened in a pane:
 *   the window is told instead, and points at the game that is already open;
 * - anything on another site opens in a new browser tab.
 *
 * The site's own frame around the page (chains, footer) is hidden here, so a
 * pane is the page and not the website around it (`data-play-chrome`,
 * `components/site/Frame.tsx`).
 */

const EMBED_CSS = `
[data-play-chrome="edges"], [data-play-chrome="footer"], [data-play-chrome="cobble"] { display: none !important; }
[data-play-chrome="page"], [data-play-chrome="column"] { padding: 0 !important; margin: 0 !important; max-width: none !important; min-height: 0 !important; background: none !important; }
[data-play-chrome="body"]::before, [data-play-chrome="body"]::after { display: none !important; }
[data-play-chrome="body"] { overflow-x: auto; }
td, th { overflow-wrap: anywhere; }
html, body { background: #1a1710 !important; min-height: 0 !important; }
`;

/** Where a page pane has been, and which of those it is on. */
export type Trail = { readonly stack: readonly string[]; readonly at: number };

export default function PagePane({
  start,
  saved,
  gameHosts,
  onTrail,
  onLoaded,
  onGameLink,
  onView,
  nav = true,
}: {
  /** Where the pane opens, when it has no trail of its own yet. Read once. */
  start: string;
  /** The trail it had before it was moved, so back and forward survive a move. Read once. */
  saved: Trail | undefined;
  /** Hosts of the game worlds: a link to one is a link to the game. */
  gameHosts: readonly string[];
  onTrail: (trail: Trail) => void;
  onLoaded: () => void;
  /** A link to the game was clicked: the URL, so the window can tell which world it names. */
  onGameLink: (url: URL) => void;
  /**
   * A path on this site was clicked or searched for: true when the app draws
   * that place itself and has opened it in its own pane, so the frame stays.
   */
  onView: (path: string) => boolean;
  /**
   * Its own back and forward buttons. Off where the window's history steps
   * through the page's moves instead (the stage).
   */
  nav?: boolean;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [trail, setTrail] = useState<Trail>(() => saved ?? { stack: [start], at: 0 });
  const [initial] = useState(() => trail.stack[trail.at] ?? start);
  const trailRef = useRef(trail);
  useEffect(() => {
    trailRef.current = trail;
    onTrail(trail);
  }, [trail, onTrail]);

  const replaceTo = useCallback((path: string) => {
    try {
      frame.current?.contentWindow?.location.replace(path);
    } catch {
      /* not ours to steer */
    }
  }, []);

  const go = useCallback(
    (path: string) => {
      setTrail(({ stack, at }) => ({ stack: [...stack.slice(0, at + 1), path], at: at + 1 }));
      replaceTo(path);
    },
    [replaceTo],
  );

  const step = (by: -1 | 1) => {
    const { stack, at } = trailRef.current;
    const to = at + by;
    if (to < 0 || to >= stack.length) return;
    setTrail({ stack, at: to });
    replaceTo(stack[to]);
  };

  /** The page moved itself without loading (its own router): note it, add no history. */
  const record = useCallback((path: string) => {
    setTrail(({ stack, at }) => (stack[at] === path ? { stack, at } : { stack: [...stack.slice(0, at + 1), path], at: at + 1 }));
  }, []);

  const handlers = useRef({ go, record, onGameLink, gameHosts, onView });
  useEffect(() => {
    handlers.current = { go, record, onGameLink, gameHosts, onView };
  }, [go, record, onGameLink, gameHosts, onView]);

  function onLoad() {
    const win = frame.current?.contentWindow;
    let doc: Document | null = null;
    let here = "";
    try {
      doc = win?.document ?? null;
      here = win ? win.location.pathname + win.location.search + win.location.hash : "";
    } catch {
      return; // another origin: nothing to read or steer
    }
    if (!doc || !win) return;

    // Where it actually ended up (a redirect, a form, the page's own script).
    setTrail(({ stack, at }) => {
      if (stack[at] === here) return { stack, at };
      if (at > 0 && stack[at - 1] === here) return { stack, at: at - 1 };
      return { stack: [...stack.slice(0, at), here], at };
    });
    onLoaded();

    // A page's own router (a search box, a tab strip) moves with pushState,
    // which would add a step to the window's history. Make it a replace and
    // keep the step in this pane's trail instead.
    try {
      const history = win.history;
      const replace = history.replaceState.bind(history);
      // Reflect.set: the frame's history belongs to the page in it, not to React.
      Reflect.set(history, "pushState", (data: unknown, unused: string, url?: string | URL | null) => {
        replace(data, unused, url);
        handlers.current.record(win.location.pathname + win.location.search + win.location.hash);
      });
    } catch {
      /* leave it be */
    }

    // A GET form (a search) would load with a new history step: load it in
    // place instead. Other forms post and are left alone.
    doc.addEventListener(
      "submit",
      (event) => {
        const form = event.target as HTMLFormElement | null;
        if (!form || event.defaultPrevented || (form.method || "get").toLowerCase() !== "get") return;
        if (form.target && form.target !== "_self") return;
        let url: URL;
        try {
          url = new URL(form.action || win.location.href, win.location.href);
        } catch {
          return;
        }
        if (url.origin !== window.location.origin) return;
        const submitter = (event as SubmitEvent).submitter as HTMLButtonElement | HTMLInputElement | null;
        const data = new FormData(form, submitter ?? undefined);
        url.search = new URLSearchParams([...data].filter((e): e is [string, string] => typeof e[1] === "string")).toString();
        event.preventDefault();
        if (handlers.current.onView(url.pathname + url.search)) return;
        handlers.current.go(url.pathname + url.search);
      },
      true,
    );

    if (!doc.getElementById("play-embed-css")) {
      const style = doc.createElement("style");
      style.id = "play-embed-css";
      style.textContent = EMBED_CSS;
      doc.head.appendChild(style);
    }

    doc.addEventListener(
      "click",
      (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
        if (!anchor || anchor.hasAttribute("download")) return;
        let url: URL;
        try {
          url = new URL(anchor.href, win.location.href);
        } catch {
          return;
        }
        if (url.protocol !== "http:" && url.protocol !== "https:") return;
        const { go: navigate, onGameLink: toGame, gameHosts: hosts } = handlers.current;
        const isGame = hosts.includes(url.host) || /\/rs2\.cgi$/.test(url.pathname) || (url.origin === window.location.origin && url.pathname.startsWith("/play"));
        if (isGame) {
          event.preventDefault();
          toGame(url);
          return;
        }
        if (url.origin !== window.location.origin) {
          event.preventDefault();
          window.open(url.href, "_blank", "noopener");
          return;
        }
        if (anchor.target && anchor.target !== "_self") {
          // The page asked for a new browser tab. A place the app draws opens
          // as a pane instead; anything else is the browser's to open.
          if (handlers.current.onView(url.pathname + url.search)) event.preventDefault();
          return;
        }
        if (url.pathname === win.location.pathname && url.search === win.location.search && url.hash) return; // an anchor on the same page
        event.preventDefault();
        // A log, a clan, the hiscores: the app's own pane, not the site's page in this frame.
        if (handlers.current.onView(url.pathname + url.search)) return;
        navigate(url.pathname + url.search + url.hash);
      },
      true,
    );
  }

  const { stack, at } = trail;
  const current = stack[at] ?? initial;
  return (
    <div className={s.pbFlush}>
      <div className={s.pageBar}>
        {nav ? (
          <>
            <button type="button" className={s.pbtn} disabled={at === 0} title="Back, in this pane only" aria-label="Back in this pane" onClick={() => step(-1)}>
              <NavArrow />
            </button>
            <button type="button" className={s.pbtn} disabled={at >= stack.length - 1} title="Forward, in this pane only" aria-label="Forward in this pane" onClick={() => step(1)}>
              <NavArrow forward />
            </button>
          </>
        ) : null}
        <button
          type="button"
          className={s.pbtn}
          title="Reload this pane"
          aria-label="Reload this pane"
          onClick={() => {
            try {
              frame.current?.contentWindow?.location.reload();
            } catch {
              /* not ours */
            }
          }}
        >
          <Reload />
        </button>
        <span className={s.pagePath} title={current}>
          zanaris.rs{current}
        </span>
        <a className={s.pbtn} href={current} target="_blank" rel="noopener" title="Open this page in a new browser tab" aria-label="Open this page in a new browser tab">
          <OpenExternal />
        </a>
      </div>
      <iframe ref={frame} className={s.pageFrame} src={initial} title={`Page: ${current}`} onLoad={onLoad} />
    </div>
  );
}
