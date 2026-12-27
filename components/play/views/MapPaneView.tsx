"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { MapView } from "*/mapview.js";

import s from "../Play.module.css";
import r from "./Reference.module.css";

/**
 * The world map, drawn in its pane: the client's own `MapView`
 * (`public/js/mapview.js`, bundled from Client-TS by
 * `scripts/update-worldmap.sh`), on a canvas in this document rather than a
 * page framed from the website.
 *
 * The applet was written to own a page, and three things follow from that:
 *
 * - It finds its canvas once, by `getElementById("canvas")`, when the module
 *   is first evaluated, and keeps it for good. So there is one canvas for the
 *   whole app, made here and never thrown away, and it is in the document
 *   before the module is imported. A pane borrows it: the newest map pane
 *   shows it, and any other says where it is and can take it back.
 * - It runs a loop until told to stop, so the last map pane to close stops
 *   it (after a moment, so that moving a pane about does not restart it). Its
 *   own shutdown takes every listener it set back off, and opening a map
 *   again starts a fresh one on the same canvas.
 * - It cancels the browser's right-click menu for the whole window. The canvas
 *   keeps its own; the window's is handed straight back, so a text box
 *   elsewhere in the app still offers Paste.
 */

type Applet = MapView;

let canvas: HTMLCanvasElement | null = null;
let applet: Applet | null = null;
let failed = false;
let stopTimer: number | null = null;
/** Mounted map panes, newest last: the last one shows the canvas. */
let panes: symbol[] = [];
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function theCanvas(): HTMLCanvasElement {
  if (canvas === null) {
    canvas = document.createElement("canvas");
    canvas.id = "canvas";
    canvas.width = 635;
    canvas.height = 503;
    canvas.className = r.mapCanvas;
    canvas.style.imageRendering = "pixelated";
  }
  return canvas;
}

/** Starts the applet if none is running; a stop asked for and not yet taken is called off. */
function start() {
  if (stopTimer !== null) {
    window.clearTimeout(stopTimer);
    stopTimer = null;
  }
  // Asked to stop and the loop has not looked yet: it keeps going.
  if (applet !== null && applet.state > 0) applet.state = 0;
  if (applet !== null && applet.state >= 0) return;
  // Still shutting down (it takes one turn of its loop): try again shortly.
  if (applet !== null && applet.state !== -2) {
    window.setTimeout(start, 50);
    return;
  }
  const before = window.oncontextmenu;
  import(/* webpackIgnore: true */ /* turbopackIgnore: true */ "/js/mapview.js")
    .then((module) => {
      if (panes.length === 0) return;
      applet = new module.MapView();
      window.oncontextmenu = before;
      failed = false;
      notify();
    })
    .catch((error) => {
      console.error("[worldmap] the map applet failed to load:", error);
      failed = true;
      notify();
    });
}

function stopSoon() {
  if (stopTimer !== null) window.clearTimeout(stopTimer);
  stopTimer = window.setTimeout(() => {
    stopTimer = null;
    // Its loop counts this down to 0 and shuts itself down.
    if (panes.length === 0 && applet !== null && applet.state === 0) applet.state = 1;
  }, 1500);
}

export default function MapPaneView() {
  const host = useRef<HTMLDivElement>(null);
  const [me] = useState(() => Symbol("map pane"));
  const holder = useSyncExternalStore(
    subscribe,
    () => panes[panes.length - 1] ?? null,
    () => null,
  );
  const broken = useSyncExternalStore(
    subscribe,
    () => failed,
    () => false,
  );

  useEffect(() => {
    panes = [...panes.filter((p) => p !== me), me];
    notify();
    return () => {
      panes = panes.filter((p) => p !== me);
      notify();
      if (panes.length === 0) stopSoon();
    };
  }, [me]);

  const showing = holder === me;
  useEffect(() => {
    if (!showing || !host.current) return;
    const c = theCanvas();
    host.current.appendChild(c);
    start();
  }, [showing]);

  if (!showing) {
    return (
      <div className={r.mapElsewhere}>
        <p className={s.p}>The map is showing in another pane.</p>
        <button
          type="button"
          className={s.btn}
          onClick={() => {
            panes = [...panes.filter((p) => p !== me), me];
            notify();
          }}
        >
          Show it here
        </button>
      </div>
    );
  }
  return (
    <div ref={host} className={r.mapHost}>
      {broken ? (
        <p className={r.mapFailed} role="status">
          The map could not be loaded.
        </p>
      ) : null}
    </div>
  );
}
