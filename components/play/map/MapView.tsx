"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";

import ItemIcon from "@/components/game/ItemIcon";
import { formatRespawn, itemOf, ITEMS, onFreeWorlds, queryHref, parseQuery, SPAWNS, type Spawn } from "@/lib/ground-items/spawns";
import { itemIconSrc } from "@/lib/items/icons";
import { AREAS, areaOf, HOME_ZOOM, keepOn, mapHref, parseMap, toScreen, toWorld, zoomAbout, ZOOMS, type Camera, type MapQuery, type Spot } from "@/lib/map/areas";
import type { Options, Route } from "@/lib/nav/route";

import { Picker } from "../calc/parts";
import s from "../Play.module.css";
import type { ViewCtx } from "../views/NativeView";
import { ViewLinks } from "../views/NativeView";
import v from "../views/Views.module.css";
import m from "./Map.module.css";
import RoutePanel, { nameSpot, type End } from "./RoutePanel";
import { hasFailed, labelsAt, mapInfo, onlyZoom, onTiles, retry, spanAt, tile, type MapInfo } from "./tiles";
import { useRoute } from "./useRoute";

/**
 * The world map, filling its pane. The land, its symbols and its lettering
 * are the client's own drawing (`tiles.ts`); on top of them go the ground
 * items and the route.
 *
 * The address is where it looks and what it shows. Moving writes the address
 * once the map is still, and an address that comes from elsewhere (a link
 * from Ground items) moves the map.
 */

const SPAWNED = [...new Set(SPAWNS.map((spawn) => spawn.id))]
  .map((id) => ({ id, item: ITEMS.get(id)!, count: SPAWNS.filter((spawn) => spawn.id === id).length }))
  .sort((a, b) => a.item.name.localeCompare(b.item.name, "en-GB"));

const ICON = 24;
const icons = new Map<number, HTMLImageElement>();

/** Beside a point of the map, on whichever side has room. */
type Beside = React.CSSProperties;
type Menu = { at: Beside; spot: Spot; spawns: Spawn[] };

export default function MapView({ ctx }: { ctx: ViewCtx }) {
  const query = useMemo(() => parseMap(new URL(ctx.address, "http://x").searchParams), [ctx.address]);

  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [home] = useState<Camera>(() => query.at ?? { x: AREAS[0].home[0], z: AREAS[0].home[1], zoom: HOME_ZOOM });
  const camera = useRef<Camera>(home);
  const [area, setArea] = useState(() => areaOf(home.x, home.z));
  const areaRef = useRef(area);
  /** The zoom last drawn whole: shown stretched under one still being drawn. */
  const under = useRef(home.zoom);
  const written = useRef<string>(ctx.address);
  const settle = useRef(0);
  const frame = useRef(0);

  const [info, setInfo] = useState<MapInfo[] | null>(null);
  const [opened, setRouting] = useState<boolean | null>(null);
  // Open for a route the address brings, until it is opened or shut by hand.
  const routing = opened ?? (query.from !== null || query.to !== null);
  const [picking, setPicking] = useState<End | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [hover, setHover] = useState<{ at: Beside; spawn: Spawn; more: number } | null>(null);
  const [symbol, setSymbol] = useState<number | null>(null);
  const [levels, setLevels] = useState<Options["levels"]>({});
  const [tries, setTries] = useState(0);
  const failed = useSyncExternalStore(onTiles, hasFailed, () => false);

  const found = useRoute(query, levels, tries);
  const route = found.kind === "found" ? found.route : null;
  const spawns = useMemo(() => (query.items === "" ? [] : SPAWNS.filter((x) => areaOf(x.x, x.z) === area && (query.items === "all" || String(x.id) === query.items))), [query.items, area]);
  const places = useMemo(() => (info ?? []).flatMap((i, n) => i.labels.filter((l) => areaOf(l.x, l.z) === n)), [info]);

  /** What `paint` is this render; asked for through `redraw`, at most once a frame. */
  const painter = useRef(() => {});
  const redraw = useCallback(() => {
    if (frame.current !== 0) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      painter.current();
    });
  }, []);

  /* --- drawing ----------------------------------------------------------- */

  const paint = () => {
    const c = canvas.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const ratio = window.devicePixelRatio || 1;
    const [w, h] = [c.clientWidth, c.clientHeight];
    if (w === 0 || h === 0) return;
    if (c.width !== Math.round(w * ratio) || c.height !== Math.round(h * ratio)) {
      c.width = Math.round(w * ratio);
      c.height = Math.round(h * ratio);
    }
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, h);
    const cam = camera.current;
    if (under.current !== cam.zoom) drawLand(g, cam, w, h, under.current, true);
    if (drawLand(g, cam, w, h, cam.zoom, false)) under.current = cam.zoom;
    if (route) drawRoute(g, cam, w, h, route, area);
    for (const [end, spot] of [["from", query.from], ["to", query.to]] as const) {
      if (spot && areaOf(spot.x, spot.z) === area) drawEnd(g, toScreen(cam, w, h, spot.x + 0.5, spot.z + 0.5), end);
    }
    drawSpawns(g, cam, w, h);
    if (symbol !== null && info) {
      for (const p of info[area].places) {
        if (p.symbol !== symbol) continue;
        const [x, y] = toScreen(cam, w, h, p.x + 0.5, p.z + 0.5);
        ring(g, x, y, 11, "#ffff00");
      }
    }
    for (const label of labelsAt(area, cam.zoom) ?? []) {
      const [x, y] = toScreen(cam, w, h, label.x, label.z);
      if (x > -200 && y > -100 && x < w + 200 && y < h + 100) g.drawImage(label.picture, x + label.dx, y + label.dy);
    }
  };

  /** The land at one zoom; true when none of it is missing. */
  function drawLand(g: CanvasRenderingContext2D, cam: Camera, w: number, h: number, zoom: number, cachedOnly: boolean): boolean {
    const span = spanAt(zoom);
    const a = AREAS[area];
    const [x0, z1] = toWorld(cam, w, h, 0, 0);
    const [x1, z0] = toWorld(cam, w, h, w, h);
    let whole = true;
    const start = (n: number) => Math.floor(n / span) * span;
    for (let x = Math.max(start(a.x), start(x0)); x < Math.min(a.x + a.w, x1); x += span) {
      for (let z = Math.max(start(a.z), start(z0)); z < Math.min(a.z + a.h, z1); z += span) {
        const got = tile(area, zoom, x, z, cachedOnly);
        if (!got) {
          whole = false;
          continue;
        }
        const [left, top] = toScreen(cam, w, h, x, z + span);
        g.drawImage(got, left, top, span * cam.zoom, span * cam.zoom);
      }
    }
    return whole;
  }

  function drawSpawns(g: CanvasRenderingContext2D, cam: Camera, w: number, h: number) {
    const small = cam.zoom < 4 && query.items === "all";
    for (const spawn of spawns) {
      const [x, y] = toScreen(cam, w, h, spawn.x + 0.5, spawn.z + 0.5);
      if (x < -ICON || y < -ICON || x > w + ICON || y > h + ICON) continue;
      const src = small ? null : itemIconSrc(spawn.id);
      if (src === null) {
        // The client's own mark for an item on the ground: a red dot.
        g.fillStyle = "#000";
        g.fillRect(x - 2, y - 2, 5, 5);
        g.fillStyle = "#ff0000";
        g.fillRect(x - 1, y - 1, 3, 3);
        continue;
      }
      let icon = icons.get(spawn.id);
      if (!icon) {
        icon = new Image();
        icon.onload = redraw;
        icon.src = src;
        icons.set(spawn.id, icon);
      }
      if (icon.complete && icon.naturalWidth > 0) g.drawImage(icon, x - ICON / 2, y - ICON / 2, ICON, ICON);
    }
  }

  useEffect(() => {
    painter.current = paint;
    redraw();
  });
  useEffect(() => {
    const off = onTiles(redraw);
    const watch = new ResizeObserver(redraw);
    watch.observe(canvas.current!);
    return () => {
      off();
      watch.disconnect();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      window.clearTimeout(settle.current);
    };
  }, [redraw]);

  useEffect(() => {
    let live = true;
    mapInfo().then(
      (got) => live && setInfo(got),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [tries]);

  /* --- moving ------------------------------------------------------------ */

  // The address is this pane's; what a control changes is written at once.
  const set = (patch: Partial<MapQuery>) => {
    window.clearTimeout(settle.current);
    const { x, z, zoom } = camera.current;
    const a = AREAS[area];
    const next = mapHref({ ...query, at: { x: Math.min(a.x + a.w - 1, Math.floor(x)), z: Math.min(a.z + a.h - 1, Math.floor(z)), zoom }, ...patch });
    written.current = next;
    ctx.replace(next);
  };

  const settled = useRef(() => {});
  useEffect(() => {
    settled.current = () => set({});
  });

  const move = useCallback(
    (to: Camera, sheet = areaRef.current) => {
      if (sheet !== areaRef.current) {
        areaRef.current = sheet;
        setArea(sheet);
        setHover(null);
      }
      if (to.zoom !== camera.current.zoom) onlyZoom(to.zoom);
      camera.current = keepOn(sheet, to);
      setMenu(null);
      redraw();
      window.clearTimeout(settle.current);
      settle.current = window.setTimeout(() => settled.current(), 500);
    },
    [redraw],
  );

  /** The part of the map the route panel leaves in sight: left, top, right, bottom. */
  const inSight = (): [number, number, number, number] => {
    const body = host.current!;
    const [w, h] = [body.clientWidth, body.clientHeight];
    const panel = body.querySelector<HTMLElement>("[data-route]");
    if (!panel) return [0, 0, w, h];
    return panel.offsetTop > 0 ? [0, 0, w, panel.offsetTop] : [panel.offsetWidth, 0, w, h];
  };

  const show = (spot: { x: number; z: number }, zoom = Math.max(4, camera.current.zoom)) => {
    const sheet = areaOf(spot.x, spot.z);
    if (sheet < 0) return;
    const [l, t, r, b] = inSight();
    const { clientWidth: w, clientHeight: h } = host.current!;
    move({ x: spot.x + 0.5 + (w - l - r) / 2 / zoom, z: spot.z + 0.5 - (h - t - b) / 2 / zoom, zoom }, sheet);
  };

  // An address this view did not write: a link, or the pane's back arrow.
  const follow = useEffectEvent(() => {
    // Compared as read, since the pane keeps addresses in its own spelling.
    if (mapHref(query) === mapHref(parseMap(new URL(written.current, "http://x").searchParams))) return;
    written.current = ctx.address;
    if (query.from || query.to) setRouting(null);
    if (query.at) move({ x: query.at.x + 0.5, z: query.at.z + 0.5, zoom: query.at.zoom }, areaOf(query.at.x, query.at.z));
  });
  useEffect(() => {
    const next = requestAnimationFrame(() => follow());
    return () => cancelAnimationFrame(next);
  }, [ctx.address]);

  const zoomBy = useCallback(
    (steps: number, px?: number, py?: number) => {
      const c = canvas.current;
      if (!c) return;
      const at = ZOOMS.indexOf(camera.current.zoom as (typeof ZOOMS)[number]);
      const zoom = ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, at + steps))];
      if (zoom !== camera.current.zoom) move(zoomAbout(camera.current, c.clientWidth, c.clientHeight, zoom, px ?? c.clientWidth / 2, py ?? c.clientHeight / 2));
    },
    [move],
  );

  // React's own wheel handler can't stop the pane scrolling.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    let sum = 0;
    let last = 0;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.timeStamp - last > 250) sum = 0;
      last = e.timeStamp;
      // A mouse's notch is one step; a trackpad's many small ones add up. A pinch arrives as ctrl and smaller still.
      sum += e.deltaY * (e.deltaMode === 1 ? 33 : 1) * (e.ctrlKey ? 6 : 1);
      if (Math.abs(sum) < 60) return;
      const box = c.getBoundingClientRect();
      zoomBy(sum < 0 ? 1 : -1, e.clientX - box.left, e.clientY - box.top);
      sum = 0;
    };
    c.addEventListener("wheel", wheel, { passive: false });
    return () => c.removeEventListener("wheel", wheel);
  }, [zoomBy]);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef({ moved: 0, spread: 0 });

  const spawnsUnder = (px: number, py: number): Spawn[] => {
    const c = canvas.current!;
    return spawns.filter((spawn) => {
      const [x, y] = toScreen(camera.current, c.clientWidth, c.clientHeight, spawn.x + 0.5, spawn.z + 0.5);
      return Math.max(Math.abs(x - px), Math.abs(y - py)) <= (camera.current.zoom < 4 && query.items === "all" ? 4 : 10);
    });
  };

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) drag.current = { moved: 0, spread: 0 };
    else drag.current = { moved: 99, spread: spread() };
    setHover(null);
  }

  const spread = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const [px, py] = [e.clientX - box.left, e.clientY - box.top];
    const was = pointers.current.get(e.pointerId);
    if (!was) {
      const on = spawnsUnder(px, py);
      if (on.length > 0) setHover({ at: beside(px, py, e.currentTarget), spawn: on[0], more: on.length - 1 });
      else if (hover) setHover(null);
      return;
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [dx, dy] = [e.clientX - was.x, e.clientY - was.y];
    drag.current.moved += Math.abs(dx) + Math.abs(dy);
    if (pointers.current.size === 2) {
      const now = spread();
      if (now > drag.current.spread * 1.35 || now < drag.current.spread / 1.35) {
        const [a, b] = [...pointers.current.values()];
        zoomBy(now > drag.current.spread ? 1 : -1, (a.x + b.x) / 2 - box.left, (a.y + b.y) / 2 - box.top);
        drag.current.spread = now;
      }
      return;
    }
    if (drag.current.moved < 4) return;
    const { x, z, zoom } = camera.current;
    move({ x: x - dx / zoom, z: z + dy / zoom, zoom });
  }

  function onPointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!pointers.current.delete(e.pointerId) || pointers.current.size > 0 || drag.current.moved >= 4) return;
    if (e.type !== "pointerup") return;
    const c = e.currentTarget;
    const box = c.getBoundingClientRect();
    const [px, py] = [e.clientX - box.left, e.clientY - box.top];
    const [x, z] = toWorld(camera.current, c.clientWidth, c.clientHeight, px, py).map(Math.floor);
    const spot = { x, z, level: 0 };
    if (areaOf(x, z) !== area) return;
    if (picking) {
      set({ [picking]: spot });
      setPicking(null);
      setMenu(null);
      return;
    }
    if (menu) {
      setMenu(null);
      return;
    }
    const on = spawnsUnder(px, py);
    setMenu({ at: beside(px, py, c), spot: on[0] ? { x: on[0].x, z: on[0].z, level: on[0].level } : spot, spawns: on });
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const { x, z, zoom } = camera.current;
    const by = 80 / zoom;
    const steps: Record<string, () => void> = {
      ArrowLeft: () => move({ x: x - by, z, zoom }),
      ArrowRight: () => move({ x: x + by, z, zoom }),
      ArrowUp: () => move({ x, z: z + by, zoom }),
      ArrowDown: () => move({ x, z: z - by, zoom }),
      "+": () => zoomBy(1),
      "=": () => zoomBy(1),
      "-": () => zoomBy(-1),
      Escape: () => (setMenu(null), setPicking(null)),
    };
    if (e.ctrlKey || e.metaKey || !steps[e.key]) return;
    e.preventDefault();
    steps[e.key]();
  }

  // The whole route, once, when it is found and none of it is on screen.
  const reveal = useEffectEvent((r: Route) => {
    const c = canvas.current;
    if (!c) return;
    const seen = [r.from, r.to].some((t) => {
      if (areaOf(t.x, t.z) !== areaRef.current) return false;
      const [px, py] = toScreen(camera.current, c.clientWidth, c.clientHeight, t.x, t.z);
      const [l, top, right, b] = inSight();
      return px > l && py > top && px < right && py < b;
    });
    if (!seen) show(r.from);
  });
  useEffect(() => {
    if (route) reveal(route);
  }, [route]);

  /* --- the pane ---------------------------------------------------------- */

  const shownItem = query.items !== "" && query.items !== "all" ? ITEMS.get(Number(query.items)) : null;
  const near = (list: { x: number; z: number }[]) => {
    const { x, z } = camera.current;
    return list.reduce<{ x: number; z: number } | null>((best, p) => (!best || Math.hypot(p.x - x, p.z - z) < Math.hypot(best.x - x, best.z - z) ? p : best), null);
  };
  const itemsOn = (items: string) => {
    set({ items });
    if (items === "" || items === "all") return;
    // Somewhere to look: the nearest one here, or wherever there is one.
    const all = SPAWNS.filter((x) => String(x.id) === items);
    const to = near(all.filter((x) => areaOf(x.x, x.z) === area)) ?? all[0];
    if (to) show(to);
  };

  return (
    <ViewLinks ctx={ctx} className={m.pane}>
      <div className={m.bar}>
        <Picker
          label="Find a place"
          placeholder="Find a place"
          items={places}
          id={(p) => `${p.name}-${p.x}-${p.z}`}
          text={(p) => p.name}
          detail={(p) => AREAS[areaOf(p.x, p.z)]?.name.toLowerCase()}
          onPick={(p) => show(p)}
        />
        <div className={s.seg} role="tablist" aria-label="Part of the world">
          {AREAS.map((a, i) => (
            <button
              key={a.name}
              type="button"
              role="tab"
              aria-selected={i === area}
              onClick={() => {
                if (i === area) return;
                // Dungeons lie 6400 north of what is above them.
                const { x, z, zoom } = camera.current;
                const same = area + i === 1 ? { x, z: z + (i === 1 ? 6400 : -6400) } : { x: a.home[0], z: a.home[1] };
                move({ ...same, zoom }, i);
              }}
            >
              {a.name}
            </button>
          ))}
        </div>
        <select
          className={`${s.input} ${m.select}`}
          aria-label="Map key"
          value={symbol ?? ""}
          onChange={(e) => {
            const n = e.target.value === "" ? null : Number(e.target.value);
            setSymbol(n);
            const to = n === null || !info ? null : near(info[area].places.filter((p) => p.symbol === n));
            if (to) show(to);
          }}
        >
          <option value="">Key: mark a symbol</option>
          {(info?.[area].names ?? []).map((name, i) => (info![area].places.some((p) => p.symbol === i) ? <option key={i} value={i}>{name}</option> : null))}
        </select>
        <div className={m.items}>
          <label>
            <input type="checkbox" checked={query.items !== ""} onChange={(e) => itemsOn(e.target.checked ? "all" : "")} /> Ground items
          </label>
          {query.items !== "" ? (
            shownItem ? (
              <button type="button" className={s.linkBtn} title="Show every item" onClick={() => itemsOn("all")}>
                {shownItem.name} ×
              </button>
            ) : (
              <Picker label="Only one item" placeholder="Only one item" items={SPAWNED} id={(x) => String(x.id)} text={(x) => x.item.name} detail={(x) => `${x.count} spawn${x.count === 1 ? "" : "s"}`} onPick={(x) => itemsOn(String(x.id))} />
            )
          ) : null}
        </div>
        <button type="button" className={s.btn} aria-pressed={routing} onClick={() => setRouting(!routing)}>
          Route
        </button>
      </div>

      <div ref={host} className={m.body}>
        <canvas
          ref={canvas}
          className={`${m.canvas} ${picking ? m.picking : ""}`}
          tabIndex={0}
          role="application"
          aria-label="World map. Arrow keys move it, plus and minus zoom."
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={() => setHover(null)}
          onKeyDown={onKeyDown}
        />
        {routing ? (
          <RoutePanel
            query={query}
            set={set}
            state={found}
            places={places}
            picking={picking}
            setPicking={setPicking}
            onShow={show}
            onLevels={setLevels}
            haveLevels={Object.keys(levels).length > 0}
            account={ctx.account}
            onRetry={() => setTries((n) => n + 1)}
          />
        ) : null}
        <div className={m.zoom}>
          <button type="button" className={s.btn} aria-label="Zoom in" onClick={() => zoomBy(1)}>
            +
          </button>
          <button type="button" className={s.btn} aria-label="Zoom out" onClick={() => zoomBy(-1)}>
            −
          </button>
        </div>
        {failed ? (
          <div className={m.failed} role="status">
            <p>The map could not be loaded.</p>
            <button
              type="button"
              className={s.btn}
              onClick={() => {
                retry();
                setTries((n) => n + 1);
              }}
            >
              Try again
            </button>
          </div>
        ) : null}
        {hover && !menu ? (
          <div className={m.tip} style={hover.at}>
            <SpawnLine spawn={hover.spawn} />
            {hover.more > 0 ? <p className={s.dim}>and {hover.more} more here</p> : null}
          </div>
        ) : null}
        {menu ? (
          <div className={`${m.tip} ${m.menu}`} style={menu.at}>
            {menu.spawns.slice(0, 5).map((spawn, i) => (
              <div key={i}>
                <SpawnLine spawn={spawn} />
                <a className={v.a} href={queryHref(parseQuery({}), { q: String(spawn.id), sort: "area", dir: 1 })}>
                  Everywhere it lies
                </a>
              </div>
            ))}
            {menu.spawns.length === 0 ? <p>{nameSpot(menu.spot, places)}</p> : null}
            <p className={s.dim}>
              {menu.spot.x}, {menu.spot.z}
            </p>
            {(["from", "to"] as const).map((end) => (
              <button
                key={end}
                type="button"
                className={s.linkBtn}
                onClick={() => {
                  set({ [end]: menu.spot });
                  setRouting(true);
                  setMenu(null);
                }}
              >
                Route {end} here
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </ViewLinks>
  );
}

function beside(px: number, py: number, c: HTMLCanvasElement): Beside {
  const [w, h] = [c.clientWidth, c.clientHeight];
  return {
    ...(px > w / 2 ? { right: w - px + 12 } : { left: px + 12 }),
    ...(py > h / 2 ? { bottom: h - py + 8 } : { top: py + 8 }),
  };
}

function SpawnLine({ spawn }: { spawn: Spawn }) {
  const item = itemOf(spawn);
  return (
    <p className={m.spawn}>
      <ItemIcon id={spawn.id} size={24} />
      <span>
        <b>
          {item.name}
          {spawn.count > 1 ? ` ×${spawn.count.toLocaleString("en-GB")}` : ""}
        </b>
        <span className={s.dim}>
          {spawn.level > 0 ? `Floor ${spawn.level} · ` : ""}back in {formatRespawn(item.respawn)}
          {onFreeWorlds(spawn) ? "" : " · members"}
        </span>
      </span>
    </p>
  );
}

function ring(g: CanvasRenderingContext2D, x: number, y: number, radius: number, colour: string) {
  for (const [width, style] of [[4, "#000"], [2, colour]] as const) {
    g.lineWidth = width;
    g.strokeStyle = style;
    g.beginPath();
    g.arc(x, y, radius, 0, Math.PI * 2);
    g.stroke();
  }
}

function drawEnd(g: CanvasRenderingContext2D, [x, y]: [number, number], end: End) {
  g.fillStyle = end === "from" ? "#04a800" : "#ff0000";
  g.beginPath();
  g.arc(x, y, 5, 0, Math.PI * 2);
  g.fill();
  ring(g, x, y, 6, "#fff");
}

function drawRoute(g: CanvasRenderingContext2D, cam: Camera, w: number, h: number, route: Route, area: number) {
  const point = (t: { x: number; z: number }) => toScreen(cam, w, h, t.x + 0.5, t.z + 0.5);
  g.lineJoin = g.lineCap = "round";
  for (const [width, style] of [[5, "#000"], [3, "#00ffff"]] as const) {
    g.lineWidth = width;
    g.strokeStyle = style;
    for (const leg of route.legs) {
      if (areaOf(leg.from.x, leg.from.z) !== area) continue;
      if (leg.kind === "walk") {
        g.setLineDash([]);
        g.beginPath();
        leg.path.forEach((t, i) => (i === 0 ? g.moveTo(...point(t)) : g.lineTo(...point(t))));
        g.stroke();
      } else if (areaOf(leg.to.x, leg.to.z) === area) {
        g.setLineDash([2, 8]);
        g.beginPath();
        g.moveTo(...point(leg.from));
        g.lineTo(...point(leg.to));
        g.stroke();
      }
    }
  }
  g.setLineDash([]);
  for (const leg of route.legs) {
    if (leg.kind === "walk") continue;
    for (const t of [leg.from, leg.to]) if (areaOf(t.x, t.z) === area) ring(g, ...point(t), 4, "#00ffff");
  }
}
