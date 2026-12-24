"use client";

import { useCallback, useEffect, useRef, useState } from "react";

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
html, body { background: #1a1710 !important; min-height: 0 !important; }
`;

export default function PagePane({
  start,
  gameHosts,
  onPath,
  onLoaded,
  onGameLink,
}: {
  /** Where the pane opens. Changing it after the first render does nothing. */
  start: string;
  /** Hosts of the game worlds: a link to one is a link to the game. */
  gameHosts: readonly string[];
  onPath: (path: string) => void;
  onLoaded: () => void;
  onGameLink: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [initial] = useState(start);
  const [trail, setTrail] = useState<{ stack: string[]; at: number }>({ stack: [start], at: 0 });
  const trailRef = useRef(trail);
  useEffect(() => {
    trailRef.current = trail;
  }, [trail]);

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

  const handlers = useRef({ go, onGameLink, gameHosts });
  useEffect(() => {
    handlers.current = { go, onGameLink, gameHosts };
  }, [go, onGameLink, gameHosts]);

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
    onPath(here);
    onLoaded();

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
          toGame();
          return;
        }
        if (url.origin !== window.location.origin) {
          event.preventDefault();
          window.open(url.href, "_blank", "noopener");
          return;
        }
        if (anchor.target && anchor.target !== "_self") return; // the page asked for a new browser tab itself
        if (url.pathname === win.location.pathname && url.search === win.location.search && url.hash) return; // an anchor on the same page
        event.preventDefault();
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
        <button type="button" className={s.pbtn} disabled={at === 0} title="Back, in this pane only" aria-label="Back in this pane" onClick={() => step(-1)}>
          ←
        </button>
        <button type="button" className={s.pbtn} disabled={at >= stack.length - 1} title="Forward, in this pane only" aria-label="Forward in this pane" onClick={() => step(1)}>
          →
        </button>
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
          ↻
        </button>
        <span className={s.pagePath} title={current}>
          zanaris.rs{current}
        </span>
        <a className={s.pbtn} href={current} target="_blank" rel="noopener" title="Open this page in a new browser tab">
          New browser tab ↗
        </a>
      </div>
      <iframe ref={frame} className={s.pageFrame} src={initial} title={`Page: ${current}`} onLoad={onLoad} />
    </div>
  );
}
