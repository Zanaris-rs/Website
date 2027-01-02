"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";

import ItemIcon from "@/components/game/ItemIcon";
import { formatRespawn, isCalled, itemOf, onFreeWorlds, queryHref, parseQuery, SPAWNS, type Spawn } from "@/lib/ground-items/spawns";
import { itemIconSrc } from "@/lib/items/icons";
import { AREAS, areaOf, HOME_ZOOM, keepOn, mapHref, MAX_STOPS, parseMap, pinHref, spanAt, toScreen, toWorld, zoomAbout, ZOOMS, type Camera, type MapQuery, type Spot } from "@/lib/map/areas";
import { kindsOf, sortsAt, type Kind, type Point } from "@/lib/map/kinds";
import type { Route } from "@/lib/nav/route";
import { howThere, levelsText, NPC_NAMES, npcNamed, QUEST_STARTS, questStart, type Npc, type NpcName, type QuestStart, type Spot as NpcSpot } from "@/lib/npcs/npcs";

import { SKILLS } from "@/lib/calc/query";

import { Picker } from "../calc/parts";
import { useLevels } from "../calc/useLevels";
import s from "../Play.module.css";
import { LiveSearch, Tabs } from "../views/Finder";
import type { ViewCtx } from "../views/NativeView";
import { ViewLinks } from "../views/NativeView";
import v from "../views/Views.module.css";
import m from "./Map.module.css";
import PlacesPanel from "./PlacesPanel";
import RoutePanel, { nameSpot } from "./RoutePanel";
import { hasFailed, labelsAt, mapInfo, onlyZoom, onTiles, retry, tile, type MapInfo } from "./tiles";
import { useRoute } from "./useRoute";

/**
 * The world map, filling its pane. The land, its symbols and its lettering
 * are the client's own drawing (`tiles.ts`); on top of them go the ground
 * items, where each quest starts, the people picked out, a quest's steps, a
 * linked spot's pin and the route.
 *
 * The address is where it looks and what it shows. Moving writes the address
 * once the map is still, and an address that comes from elsewhere (a link
 * from Ground items) moves the map.
 */

const ICON = 24;
const icons = new Map<string, HTMLImageElement>();
/** The zoom the client starts drawing its symbols at. */
const SYMBOLS_FROM = 3;

/** The client draws its symbols over the middle of a site, so a quest's start this near one is marked by it. */
const NEAR = 12;
const QUEST_SYMBOL = "Quest Start";

/** Beside a point of the map, on whichever side has room. */
type Beside = React.CSSProperties;
/** Where quests start: the client's own symbol, when one is near, or one drawn here. */
type QuestMark = { x: number; z: number; drawn: boolean; quests: QuestStart[] };
/** A quest's start (0) or a step of it, as the guide numbers them. */
type FocusPoint = { n: number; title: string; x: number; z: number; level: number };
type Under = {
  spawns: Spawn[];
  place: { kind: Kind; at: Point } | null;
  quests: QuestStart[];
  npcs: { npc: Npc; at: NpcSpot }[];
  step: FocusPoint | null;
};
type Menu = Under & { at: Beside; spot: Spot };

const nothingUnder = (u: Under) => u.spawns.length === 0 && !u.place && u.quests.length === 0 && u.npcs.length === 0 && !u.step;

/** What the finder finds: a kind of place, a place name, a name people go by, or a quest. */
type Find = Kind | MapInfo["labels"][number] | NpcName | QuestStart;
const isNpc = (f: Find): f is NpcName => "npcs" in f;
const isQuest = (f: Find): f is QuestStart => "steps" in f;
const isKind = (f: Find): f is Kind => "group" in f;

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
  const [opened, setPanel] = useState<"route" | "places" | "none" | null>(null);
  // Open for a route the address brings, until it is opened or shut by hand.
  const panel = opened ?? (query.stops.length > 0 ? "route" : "none");
  const [menu, setMenu] = useState<Menu | null>(null);
  const [copied, setCopied] = useState(false);
  const [hover, setHover] = useState<(Under & { at: Beside }) | null>(null);
  const [tries, setTries] = useState(0);
  const failed = useSyncExternalStore(onTiles, hasFailed, () => false);

  const levels = useLevels(ctx.account, query.who);
  const known = levels.level ? JSON.stringify(SKILLS.map(([key]) => [key, levels.level!(key)])) : "[]";
  const can = useMemo(() => Object.fromEntries(JSON.parse(known) as [string, number][]), [known]);
  const found = useRoute(query, can, tries);
  const routes = found.kind === "found" ? found.routes : null;
  const matches = useMemo(() => (query.items === null ? [] : SPAWNS.filter((x) => isCalled(x, query.items!))), [query.items]);
  const spawns = useMemo(() => matches.filter((x) => areaOf(x.x, x.z) === area), [matches, area]);
  // Item pictures would cover the whole world from high up, so a long list is dots there.
  const dotted = (zoom: number) => zoom < 4 && matches.length > 150;
  const kinds = useMemo(() => (info ? kindsOf(info) : []), [info]);
  const marked = kinds.filter((k) => query.mark.includes(k.name));
  const places = useMemo(() => (info ?? []).flatMap((i, n) => i.labels.filter((l) => areaOf(l.x, l.z) === n)), [info]);

  const questSymbol = info?.[0].names.indexOf(QUEST_SYMBOL) ?? -1;
  const questMarks = useMemo<QuestMark[]>(() => {
    if (!info || !query.quests) return [];
    const drawnAt = info[area].places.filter((p) => p.symbol === questSymbol);
    const marks = new Map<string, QuestMark>();
    for (const q of QUEST_STARTS) {
      if (!q.at || areaOf(q.at[0], q.at[1]) !== area) continue;
      const [x, z] = q.at;
      const by = drawnAt.reduce<{ x: number; z: number } | null>((best, p) => {
        const d = Math.max(Math.abs(p.x - x), Math.abs(p.z - z));
        return d <= NEAR && (!best || d < Math.max(Math.abs(best.x - x), Math.abs(best.z - z))) ? p : best;
      }, null);
      const at = by ?? { x, z };
      const key = `${at.x}_${at.z}`;
      const mark = marks.get(key) ?? { x: at.x, z: at.z, drawn: by !== null, quests: [] };
      mark.quests.push(q);
      marks.set(key, mark);
    }
    return [...marks.values()];
  }, [info, area, query.quests, questSymbol]);

  const people = useMemo(() => query.npc.flatMap((name) => npcNamed(name) ?? []), [query.npc]);
  const standing = useMemo(() => people.flatMap((group) => group.npcs.flatMap((npc) => npc.at.map((at) => ({ npc, at })))), [people]);
  const focus = query.quest ? questStart(query.quest) : null;
  const focusPoints = useMemo<FocusPoint[]>(() => {
    if (!focus) return [];
    const start = focus.at ? [{ n: 0, title: `Start ${focus.name}`, x: focus.at[0], z: focus.at[1], level: focus.at[2] }] : [];
    return [...start, ...focus.steps.map((st) => ({ n: st.n, title: st.title, x: st.at[0], z: st.at[1], level: st.at[2] }))];
  }, [focus]);

  const finds = useMemo<Find[]>(() => [...QUEST_STARTS, ...kinds, ...places, ...NPC_NAMES], [kinds, places]);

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
    for (const route of routes ?? []) drawRoute(g, cam, w, h, route, area);
    drawPlaces(g, cam, w, h);
    drawQuestMarks(g, cam, w, h);
    drawSpawns(g, cam, w, h);
    drawMarked(g, cam, w, h);
    drawPeople(g, cam, w, h);
    drawFocus(g, cam, w, h);
    if (query.pin && areaOf(query.pin.x, query.pin.z) === area) drawPin(g, toScreen(cam, w, h, query.pin.x + 0.5, query.pin.z + 0.5));
    drawFlash(g, cam, w, h);
    query.stops.forEach((stop, i) => {
      if (areaOf(stop.x, stop.z) === area) drawStop(g, toScreen(cam, w, h, stop.x + 0.5, stop.z + 0.5), i, query.stops.length);
    });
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
    const small = dotted(cam.zoom);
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
      drawIcon(g, src, x, y, ICON);
    }
  }

  function drawIcon(g: CanvasRenderingContext2D, src: string, x: number, y: number, size: number) {
    let icon = icons.get(src);
    if (!icon) {
      icon = new Image();
      icon.onload = redraw;
      icon.src = src;
      icons.set(src, icon);
    }
    if (icon.complete && icon.naturalWidth > 0) g.drawImage(icon, x - size / 2, y - size / 2, size, size);
  }

  const drawSymbol = (g: CanvasRenderingContext2D, symbol: number, x: number, y: number) => {
    const picture = info?.[area].symbols[symbol]?.picture;
    if (picture) g.drawImage(picture, x - Math.floor(picture.width / 2), y - Math.floor(picture.height / 2));
  };

  /** The places the client's map has no symbol on, with the symbol it would have; like the rest, not from high up. */
  function drawPlaces(g: CanvasRenderingContext2D, cam: Camera, w: number, h: number) {
    if (cam.zoom < SYMBOLS_FROM) return;
    for (const kind of kinds) {
      for (const p of kind.added) {
        const [x, y] = toScreen(cam, w, h, p.x + 0.5, p.z + 0.5);
        if (areaOf(p.x, p.z) === area && x > -10 && y > -10 && x < w + 10 && y < h + 10) drawSymbol(g, kind.symbol!, x, y);
      }
    }
  }

  /** Where the quests start that the client's own map has no symbol near; its symbol is drawn for them, as the client would. */
  function drawQuestMarks(g: CanvasRenderingContext2D, cam: Camera, w: number, h: number) {
    if (cam.zoom < SYMBOLS_FROM || questSymbol < 0) return;
    for (const mark of questMarks) {
      if (mark.drawn) continue;
      const [x, y] = toScreen(cam, w, h, mark.x + 0.5, mark.z + 0.5);
      if (x > -10 && y > -10 && x < w + 10 && y < h + 10) drawSymbol(g, questSymbol, x, y);
    }
  }

  /** Everyone picked out, as the minimap draws people: a yellow dot. */
  function drawPeople(g: CanvasRenderingContext2D, cam: Camera, w: number, h: number) {
    const size = cam.zoom >= 8 ? 7 : 5;
    for (const { at } of standing) {
      if (areaOf(at[0], at[1]) !== area) continue;
      const [x, y] = toScreen(cam, w, h, at[0] + 0.5, at[1] + 0.5);
      if (x < -8 || y < -8 || x > w + 8 || y > h + 8) continue;
      g.fillStyle = "#000";
      g.fillRect(x - (size >> 1) - 1, y - (size >> 1) - 1, size + 2, size + 2);
      g.fillStyle = "#ffff00";
      g.fillRect(x - (size >> 1), y - (size >> 1), size, size);
    }
  }

  /** A quest's steps, numbered as the guide numbers them; the one a link picked out is ringed. */
  function drawFocus(g: CanvasRenderingContext2D, cam: Camera, w: number, h: number) {
    // Later steps first, so an earlier one at the same place stays on top.
    for (const point of [...focusPoints].reverse()) {
      if (areaOf(point.x, point.z) !== area) continue;
      const [x, y] = toScreen(cam, w, h, point.x + 0.5, point.z + 0.5);
      if (x < -14 || y < -14 || x > w + 14 || y > h + 14) continue;
      drawBadge(g, [x, y], point.n === 0 ? "S" : String(point.n), "#2a4f9e");
      if (point.n === query.step) ring(g, x, y, 14, "#ffff00");
    }
  }

  function drawMarked(g: CanvasRenderingContext2D, cam: Camera, w: number, h: number) {
    for (const kind of marked) {
      const src = kind.item === null ? null : itemIconSrc(kind.item);
      for (const p of kind.at) {
        const [x, y] = toScreen(cam, w, h, p.x + 0.5, p.z + 0.5);
        if (areaOf(p.x, p.z) !== area || x < -14 || y < -14 || x > w + 14 || y > h + 14) continue;
        g.fillStyle = "rgba(0, 0, 0, 0.55)";
        g.beginPath();
        g.arc(x, y, 12, 0, Math.PI * 2);
        g.fill();
        if (src) drawIcon(g, src, x, y, 20);
        else drawSymbol(g, kind.symbol!, x, y);
        ring(g, x, y, 12, "#ffff00");
      }
    }
  }

  /** Rings that close in on what was just picked, for a moment, so it is found without the map moving. */
  const flash = useRef<{ at: readonly { x: number; z: number }[]; from: number } | null>(null);
  const FLASH = 900;
  const flashAt = (at: readonly { x: number; z: number }[]) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    flash.current = { at, from: performance.now() };
    redraw();
  };
  function drawFlash(g: CanvasRenderingContext2D, cam: Camera, w: number, h: number) {
    if (!flash.current) return;
    const part = (performance.now() - flash.current.from) / FLASH;
    if (part >= 1) {
      flash.current = null;
      return;
    }
    g.globalAlpha = 1 - part * 0.6;
    for (const p of flash.current.at) {
      if (areaOf(p.x, p.z) === area) ring(g, ...toScreen(cam, w, h, p.x + 0.5, p.z + 0.5), 12 + 30 * (1 - part) ** 2, "#ffff00");
    }
    g.globalAlpha = 1;
    requestAnimationFrame(redraw);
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

  /** The part of the map an open panel leaves in sight: left, top, right, bottom. */
  const inSight = (): [number, number, number, number] => {
    const body = host.current!;
    const [w, h] = [body.clientWidth, body.clientHeight];
    const over = body.querySelector<HTMLElement>("[data-panel]");
    if (!over) return [0, 0, w, h];
    return over.offsetTop > 0 ? [0, 0, w, over.offsetTop] : [over.offsetWidth, 0, w, h];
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
    if (query.stops.length > 0) setPanel(null);
    if (query.at) move({ x: query.at.x + 0.5, z: query.at.z + 0.5, zoom: query.at.zoom }, areaOf(query.at.x, query.at.z));
    arrive();
  });

  /** What a link points at: gone to when it gave no place, and flashed so it is found. */
  const arrive = () => {
    const picked = focusPoints.find((p) => p.n === query.step);
    const at = query.pin ? [query.pin] : picked ? [picked] : standing.length > 0 ? standing.map((s) => ({ x: s.at[0], z: s.at[1] })) : focusPoints;
    if (at.length === 0) return;
    if (!query.at) goNear(at, true);
    flashAt(at);
  };
  const arrived = useRef(false);
  useEffect(() => {
    // Once the pane has a size, for the address it opened with.
    if (arrived.current) return;
    arrived.current = true;
    const next = requestAnimationFrame(() => arrive());
    return () => cancelAnimationFrame(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the first address
  }, []);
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

  const whatIsAt = (px: number, py: number): Under => {
    const c = canvas.current!;
    const cam = camera.current;
    const off = (p: { x: number; z: number }) => {
      const [x, y] = toScreen(cam, c.clientWidth, c.clientHeight, p.x + 0.5, p.z + 0.5);
      return Math.max(Math.abs(x - px), Math.abs(y - py));
    };
    let place: Under["place"] = null;
    let best = 11;
    for (const kind of kinds) {
      const ringed = query.mark.includes(kind.name);
      if (!ringed && (kind.symbol === null || cam.zoom < SYMBOLS_FROM)) continue;
      for (const at of kind.at) {
        const d = areaOf(at.x, at.z) === area ? off(at) : 99;
        if (d < best) [place, best] = [{ kind, at }, d];
      }
    }
    const quests = cam.zoom >= SYMBOLS_FROM ? (questMarks.find((mark) => off(mark) <= 9)?.quests ?? []) : [];
    const npcs: Under["npcs"] = [];
    for (const one of standing) {
      if (areaOf(one.at[0], one.at[1]) === area && off({ x: one.at[0], z: one.at[1] }) <= 6 && !npcs.some((n) => n.npc.id === one.npc.id)) npcs.push(one);
    }
    let step: FocusPoint | null = null;
    let near = 12;
    for (const point of focusPoints) {
      const d = areaOf(point.x, point.z) === area ? off(point) : 99;
      if (d < near) [step, near] = [point, d];
    }
    return { spawns: spawns.filter((spawn) => off(spawn) <= (dotted(cam.zoom) ? 4 : 10)), place, quests, npcs, step };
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
      const on = whatIsAt(px, py);
      if (!nothingUnder(on)) setHover({ at: beside(px, py, e.currentTarget), ...on });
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
    if (menu) {
      setMenu(null);
      return;
    }
    // With the route planner open, a click is a stop.
    if (panel === "route") addStop(whatIsAt(px, py).spawns[0] ?? spot);
    else openMenu(c, px, py);
  }

  function openMenu(c: HTMLCanvasElement, px: number, py: number) {
    const [x, z] = toWorld(camera.current, c.clientWidth, c.clientHeight, px, py).map(Math.floor);
    if (areaOf(x, z) !== area) return;
    const on = whatIsAt(px, py);
    const first = on.spawns[0] ?? on.step ?? (on.npcs[0] ? { x: on.npcs[0].at[0], z: on.npcs[0].at[1], level: on.npcs[0].at[2] } : null) ?? { x, z, level: 0 };
    setHover(null);
    setCopied(false);
    setMenu({ at: beside(px, py, c), spot: { x: first.x, z: first.z, level: first.level }, ...on });
  }

  const addStop = ({ x, z, level }: Spot) => {
    if (query.stops.length < MAX_STOPS) set({ stops: [...query.stops, { x, z, level }] });
    setPanel("route");
    setMenu(null);
  };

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
      Escape: () => setMenu(null),
    };
    if (e.ctrlKey || e.metaKey || !steps[e.key]) return;
    // With no menu up, Escape is the window's (it closes the Look this map is in).
    if (e.key === "Escape" && !menu) return;
    e.preventDefault();
    steps[e.key]();
  }

  // The route, once, when it is found and none of its stops is on screen.
  const reveal = useEffectEvent((stops: readonly Spot[]) => {
    const c = canvas.current;
    if (!c) return;
    const seen = stops.some((t) => {
      if (areaOf(t.x, t.z) !== areaRef.current) return false;
      const [px, py] = toScreen(camera.current, c.clientWidth, c.clientHeight, t.x, t.z);
      const [l, top, right, b] = inSight();
      return px > l && py > top && px < right && py < b;
    });
    if (!seen && stops.length > 0) show(stops[0]);
  });
  useEffect(() => {
    if (routes) reveal(query.stops);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a route is found
  }, [routes]);

  /* --- the pane ---------------------------------------------------------- */

  const near = (list: { x: number; z: number }[]) => {
    const { x, z } = camera.current;
    return list.reduce<{ x: number; z: number } | null>((best, p) => (!best || Math.hypot(p.x - x, p.z - z) < Math.hypot(best.x - x, best.z - z) ? p : best), null);
  };
  /** To the nearest of some places: here first, else on another sheet. Stays put when one is in sight already. */
  const goNear = (all: readonly { x: number; z: number }[], evenIfSeen = false) => {
    const here = all.filter((p) => areaOf(p.x, p.z) === area);
    const c = canvas.current!;
    const [l, t, r, b] = inSight();
    const seen = here.some((p) => {
      const [x, y] = toScreen(camera.current, c.clientWidth, c.clientHeight, p.x, p.z);
      return x > l && y > t && x < r && y < b;
    });
    const to = near(here) ?? all[0];
    if (to && (evenIfSeen || !seen)) show(to, camera.current.zoom);
  };
  /** Marks a kind, or stops marking it. The map stays where it is: the rings flash, and the panel's arrows go to them. */
  const toggle = (kind: Kind) => {
    const on = query.mark.includes(kind.name);
    set({ mark: on ? query.mark.filter((name) => name !== kind.name) : [...query.mark, kind.name] });
    if (!on) flashAt(kind.at);
    // Marked again later, it starts from the nearest again.
    else setStepped(Object.fromEntries(Object.entries(stepped).filter(([name]) => name !== kind.name)));
  };
  /** Each kind's places in the order they are gone through: from the nearest, on this part of the map first. */
  const tours = useRef(new Map<string, readonly Point[]>());
  const [stepped, setStepped] = useState<Readonly<Record<string, number>>>({});
  const step = (kind: Kind, by: 1 | -1) => {
    const { x, z } = camera.current;
    let tour = tours.current.get(kind.name);
    if (!tour || stepped[kind.name] === undefined) {
      const far = (p: Point) => (areaOf(p.x, p.z) === area ? 0 : 1e6) + Math.hypot(p.x - x, p.z - z);
      tour = [...kind.at].sort((a, b) => far(a) - far(b));
      tours.current.set(kind.name, tour);
    }
    const was = stepped[kind.name] ?? (by === 1 ? -1 : 0);
    const now = (was + by + tour.length) % tour.length;
    setStepped({ ...stepped, [kind.name]: now });
    show(tour[now], camera.current.zoom);
    flashAt([tour[now]]);
  };
  const press = (which: "route" | "places") => setPanel(panel === which ? "none" : which);

  const spots = (list: readonly (readonly [number, number, ...number[]])[]) => list.map(([x, z]) => ({ x, z }));
  /** Picks out everyone of a name, and goes to the nearest. */
  const showPeople = (group: NpcName) => {
    const has = query.npc.some((name) => name.toLowerCase() === group.name.toLowerCase());
    if (!has) set({ npc: [...query.npc, group.name] });
    goNear(spots(group.at), true);
    flashAt(spots(group.at));
  };
  /** Shows a quest's steps, from its start. */
  const showQuest = (q: QuestStart, n = 0) => {
    set({ quest: q.id, step: n });
    const to = n === 0 ? q.at : (q.steps.find((st) => st.n === n)?.at ?? q.at);
    if (to) {
      show({ x: to[0], z: to[1] }, Math.max(camera.current.zoom, 4));
      flashAt([{ x: to[0], z: to[1] }]);
    }
    setMenu(null);
  };
  const copyLink = async (spot: Spot) => {
    try {
      await navigator.clipboard.writeText(new URL(pinHref(spot.x, spot.z, spot.level, camera.current.zoom), window.location.origin).href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const symbols = info?.[area].symbols.map((x) => x.src) ?? [];

  return (
    <ViewLinks ctx={ctx} className={m.pane}>
      <div className={m.bar}>
        <Picker
          label="Find a place, a person or a quest"
          placeholder="Find a place, person, quest"
          items={finds}
          id={(p) => (isQuest(p) ? `quest-${p.id}` : isNpc(p) ? `npc-${p.name}` : isKind(p) ? p.name : `${p.name}-${p.x}-${p.z}`)}
          text={(p) => p.name}
          detail={(p) =>
            isQuest(p)
              ? `quest${p.members ? ", members" : ""}`
              : isNpc(p)
                ? [levelsText(p.npcs), p.at.length === 1 ? "1 place" : `${p.at.length} places`].filter(Boolean).join(", ")
                : isKind(p)
                  ? `mark all ${p.at.length}`
                  : AREAS[areaOf(p.x, p.z)]?.name.toLowerCase()
          }
          onPick={(p) => {
            if (isQuest(p)) return showQuest(p);
            if (isNpc(p)) return showPeople(p);
            if (isKind(p)) return query.mark.includes(p.name) ? goNear(p.at, true) : toggle(p);
            show(p);
          }}
        />
        <div className={m.panels}>
          <button type="button" className={s.btn} aria-pressed={panel === "places"} onClick={() => press("places")}>
            Places{marked.length > 0 ? ` (${marked.length})` : ""}
          </button>
          <button type="button" className={s.btn} aria-pressed={panel === "route"} onClick={() => press("route")}>
            Route
          </button>
        </div>
      </div>

      <div ref={host} className={m.body}>
        <canvas
          ref={canvas}
          className={`${m.canvas} ${panel === "route" ? m.picking : ""}`}
          tabIndex={0}
          role="application"
          aria-label="World map. Arrow keys move it, plus and minus zoom."
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={() => setHover(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            const box = e.currentTarget.getBoundingClientRect();
            // A press held on a touch screen asks for this too, and is no longer a drag or a tap.
            pointers.current.clear();
            openMenu(e.currentTarget, e.clientX - box.left, e.clientY - box.top);
          }}
          onKeyDown={onKeyDown}
        />
        {panel === "places" ? <PlacesPanel kinds={kinds} marked={query.mark} symbols={symbols} onToggle={toggle} onStep={step} at={stepped} onClear={() => set({ mark: [] })} /> : null}
        {panel === "route" ? (
          <RoutePanel
            query={query}
            set={set}
            state={found}
            places={places}
            levels={levels}
            onShow={(spot) => (show(spot), flashAt([spot]))}
            onStop={addStop}
            onRetry={() => setTries((n) => n + 1)}
          />
        ) : null}
        {/* Which part of the world, and the ground items on it: on the map, as
            the zoom is, so the bar above it is one row. */}
        <div className={`${m.over} ${panel !== "none" ? m.overBeside : ""}`}>
          <Tabs
            label="Part of the world"
            value={String(area)}
            options={AREAS.map((a, i) => [String(i), a.name] as const)}
            onPick={(key) => {
              const i = Number(key);
              if (i === area) return;
              // Dungeons lie 6400 north of what is above them.
              const { x, z, zoom } = camera.current;
              const same = area + i === 1 ? { x, z: z + (i === 1 ? 6400 : -6400) } : { x: AREAS[i].home[0], z: AREAS[i].home[1] };
              move({ ...same, zoom }, i);
            }}
          />
          <div className={m.items}>
            <label>
              <input type="checkbox" checked={query.quests} onChange={(e) => set({ quests: e.target.checked })} /> Quest starts
            </label>
            <label>
              <input type="checkbox" checked={query.items !== null} onChange={(e) => set({ items: e.target.checked ? "" : null })} /> Ground items
            </label>
            {query.items !== null ? <LiveSearch value={query.items} label="Filter items" max={60} onSearch={(items) => set({ items })} onEnter={(text) => goNear(SPAWNS.filter((x) => isCalled(x, text)), true)} /> : null}
            {query.items ? (
              matches.length > 0 ? (
                <button type="button" className={s.linkBtn} title="Go to the nearest" onClick={() => goNear(matches, true)}>
                  {matches.length} found
                </button>
              ) : (
                <span className={s.dim}>None found</span>
              )
            ) : null}
          </div>
          {focus || people.length > 0 || query.pin ? (
            <div className={m.chips}>
              {focus ? (
                <span className={m.chip}>
                  <a className={v.a} href={`/quests/${focus.id}`} title="The quest guide">
                    {focus.name}
                  </a>
                  <span className={s.dim}>, {focusPoints.length === 1 ? "its start" : `start and ${focusPoints.length - 1} steps`}</span>
                  <button type="button" aria-label={`Stop showing ${focus.name}`} onClick={() => set({ quest: "", step: null })}>
                    ×
                  </button>
                </span>
              ) : null}
              {people.map((group) => (
                <span key={group.name} className={m.chip}>
                  <button type="button" className={s.linkBtn} title="Go to the nearest" onClick={() => goNear(spots(group.at), true)}>
                    {group.name}
                  </button>
                  <span className={s.dim}>{group.at.length > 1 ? ` ×${group.at.length}` : ""}</span>
                  <button type="button" aria-label={`Stop marking ${group.name}`} onClick={() => set({ npc: query.npc.filter((name) => name.toLowerCase() !== group.name.toLowerCase()) })}>
                    ×
                  </button>
                </span>
              ))}
              {query.pin ? (
                <span className={m.chip}>
                  <button type="button" className={s.linkBtn} title="Go to the pin" onClick={() => (show(query.pin!), flashAt([query.pin!]))}>
                    Pin
                  </button>
                  <button type="button" aria-label="Take the pin out" onClick={() => set({ pin: null })}>
                    ×
                  </button>
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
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
            {hover.step && focus ? <StepLine quest={focus} point={hover.step} /> : null}
            {hover.quests.map((q) => (
              <QuestLine key={q.id} quest={q} />
            ))}
            {hover.npcs.slice(0, 3).map(({ npc }) => (
              <NpcLine key={npc.id} npc={npc} />
            ))}
            {hover.place ? <PlaceLine place={hover.place} kinds={kinds} /> : null}
            {hover.spawns.length > 0 ? <SpawnLine spawn={hover.spawns[0]} /> : null}
            {hover.spawns.length > 1 ? <p className={s.dim}>and {hover.spawns.length - 1} more here</p> : null}
          </div>
        ) : null}
        {menu ? (
          <div className={`${m.tip} ${m.menu}`} style={menu.at}>
            {menu.step && focus ? (
              <div>
                <StepLine quest={focus} point={menu.step} />
                <a className={v.a} href={menu.step.n === 0 ? `/quests/${focus.id}` : `/quests/${focus.id}#step-${menu.step.n}`}>
                  {menu.step.n === 0 ? "The quest guide" : `Step ${menu.step.n} in the guide`}
                </a>
              </div>
            ) : null}
            {menu.quests.map((q) => (
              <div key={q.id}>
                <QuestLine quest={q} />
                <span className={m.links}>
                  <a className={v.a} href={`/quests/${q.id}`}>
                    Quest guide
                  </a>
                  {query.quest !== q.id && q.steps.length > 0 ? (
                    <button type="button" className={s.linkBtn} onClick={() => showQuest(q)}>
                      Show its steps
                    </button>
                  ) : null}
                </span>
              </div>
            ))}
            {menu.npcs.slice(0, 3).map(({ npc }) => (
              <div key={npc.id}>
                <NpcLine npc={npc} />
                <NpcLinks npc={npc} />
              </div>
            ))}
            {menu.place ? <PlaceLine place={menu.place} kinds={kinds} /> : null}
            {menu.spawns.slice(0, 5).map((spawn, i) => (
              <div key={i}>
                <SpawnLine spawn={spawn} />
                <a className={v.a} href={queryHref(parseQuery({}), { q: itemOf(spawn).name, sort: "area", dir: 1 })}>
                  Everywhere it lies
                </a>
              </div>
            ))}
            {nothingUnder(menu) ? <p>{nameSpot(menu.spot, places)}</p> : null}
            <p className={s.dim}>
              {menu.spot.x}, {menu.spot.z}
              {menu.spot.level > 0 ? `, floor ${menu.spot.level}` : ""}
            </p>
            <div className={m.acts}>
              <button type="button" onClick={() => void copyLink(menu.spot)}>
                {copied ? "Link copied" : "Copy a link to here"}
              </button>
              {query.stops.length > 0 && query.stops.length < MAX_STOPS ? (
                <button type="button" onClick={() => addStop(menu.spot)}>
                  {query.stops.length === 1 ? "Route to here" : "Add as the last stop"}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  set({ stops: [menu.spot, ...query.stops.slice(1)] });
                  setPanel("route");
                  setMenu(null);
                }}
              >
                {query.stops.length === 0 ? "Start a route here" : "Start the route here instead"}
              </button>
              {query.stops.length > 0 ? (
                <button type="button" onClick={() => (set({ stops: [], avoid: [] }), setMenu(null))}>
                  Clear the route
                </button>
              ) : null}
            </div>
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

function PlaceLine({ place, kinds }: { place: NonNullable<Under["place"]>; kinds: readonly Kind[] }) {
  const sorts = sortsAt(kinds, place.kind, place.at);
  return (
    <p>
      <b>
        {place.kind.name}
        {place.kind.symbol === null && place.at.count > 1 ? ` ×${place.at.count}` : ""}
      </b>
      {sorts.length > 0 ? <span className={s.dim}>: {sorts.join(", ")}</span> : null}
    </p>
  );
}

function QuestLine({ quest }: { quest: QuestStart }) {
  return (
    <p>
      <b>{quest.name}</b>
      <span className={s.dim}>: quest start{quest.members ? ", members" : ""}</span>
    </p>
  );
}

function StepLine({ quest, point }: { quest: QuestStart; point: FocusPoint }) {
  return (
    <p>
      <b>{point.n === 0 ? "Start" : `Step ${point.n}`}</b>
      {point.n === 0 ? null : <span>: {point.title}</span>}
      <span className={s.dim}>
        {" "}
        ({quest.name}
        {point.level > 0 ? `, floor ${point.level}` : ""})
      </span>
    </p>
  );
}

function NpcLine({ npc }: { npc: Npc }) {
  const about = [npc.level > 0 ? `level ${npc.level}` : "", npc.ops.join(", ")].filter(Boolean).join(" · ");
  const how = howThere(npc);
  return (
    <p>
      <b>{npc.name}</b>
      {about ? <span className={s.dim}>: {about}</span> : null}
      {how ? <span className={s.dim}> ({how})</span> : null}
    </p>
  );
}

/** Everything the site has on someone. */
function NpcLinks({ npc }: { npc: Npc }) {
  const quests = (npc.quests ?? []).flatMap((q) => {
    const found = questStart(q.id);
    return found ? [{ ...found, start: !!q.start }] : [];
  });
  if (!npc.drop && !npc.shops?.length && quests.length === 0) return null;
  return (
    <span className={m.links}>
      {npc.drop ? (
        <a className={v.a} href={`/drops/${npc.drop}`}>
          Drop table
        </a>
      ) : null}
      {npc.shops?.map((shop) => (
        <a key={shop.slug} className={v.a} href={`/shops/${shop.slug}`}>
          {shop.title.replace(/\.$/, "")}
        </a>
      ))}
      {quests.map((q) => (
        <a key={q.id} className={v.a} href={`/quests/${q.id}`} title={q.start ? "Starts this quest" : "In this quest"}>
          {q.name}
          {q.start ? " (starts it)" : ""}
        </a>
      ))}
    </span>
  );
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

/** A round badge with a short word in it. */
function drawBadge(g: CanvasRenderingContext2D, [x, y]: [number, number], text: string, colour: string) {
  g.fillStyle = colour;
  g.beginPath();
  g.arc(x, y, 10, 0, Math.PI * 2);
  g.fill();
  ring(g, x, y, 10, "#fff");
  g.fillStyle = "#fff";
  g.font = "700 11px Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, x, y + 0.5);
}

/** A linked spot: a red pin standing on it. */
function drawPin(g: CanvasRenderingContext2D, [x, y]: [number, number]) {
  g.lineWidth = 2;
  g.strokeStyle = "#000";
  g.fillStyle = "#e00000";
  g.beginPath();
  g.moveTo(x, y);
  g.arc(x, y - 14, 7, Math.PI * 0.75, Math.PI * 0.25);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = "#fff";
  g.fillRect(x - 2, y - 16, 4, 4);
}

/** A stop, by its number: green to start, red to finish. */
function drawStop(g: CanvasRenderingContext2D, [x, y]: [number, number], i: number, count: number) {
  g.fillStyle = i === 0 ? "#047800" : i === count - 1 ? "#c00000" : "#5a4a20";
  g.beginPath();
  g.arc(x, y, 9, 0, Math.PI * 2);
  g.fill();
  ring(g, x, y, 9, "#fff");
  g.fillStyle = "#fff";
  g.font = "700 11px Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(i + 1), x, y + 0.5);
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
