"use client";

import "leaflet/dist/leaflet.css";

import type { Map as LeafletMap, TileLayer } from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";

import { AREAS, areaOf } from "@/lib/map/areas";
import {
  MAX_NATIVE_ZOOM,
  MAX_ZOOM,
  MIN_ZOOM,
  TILE_HOST,
  atlasHref,
  sheetBounds,
  tileBase,
  tileTemplate,
  toLatLng,
  toTile,
  type AtlasView,
} from "@/lib/map/deep-zoom";
import labels from "@/lib/map/labels.json";

import styles from "./Atlas.module.css";

type Place = { name: string; x: number; z: number; near?: string };

const placeName = (p: Place) => (p.near ? `${p.name} (${p.near})` : p.name);

/**
 * The deep-zoom world map: the map pane's own drawing (the client's
 * `MapView`), drawn ahead of time into a tile pyramid on `TILE_HOST` and shown
 * with Leaflet. Nothing is drawn in the browser, so it is as quick on a phone
 * as on anything else.
 *
 * The tiles' version comes from `lib/map/deep-zoom.json` when the site names
 * one, or else from the tile host's own `map/current.json`, so publishing tiles is
 * enough to bring the page up.
 */
export default function Atlas({ start }: { start: AtlasView }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<TileLayer | null>(null);
  const showSheet = useRef<(index: number) => void>(() => {});
  const [sheet, setSheet] = useState(start.sheet);
  const sheetRef = useRef(start.sheet);
  const [base, setBase] = useState<string | null | undefined>(() => tileBase() ?? undefined);
  const [failed, setFailed] = useState(false);
  const [under, setUnder] = useState<{ x: number; z: number } | null>(null);
  const [find, setFind] = useState("");

  const places = useMemo(() => {
    const byName = new Map<string, Place>();
    for (const p of labels as Place[]) byName.set(placeName(p), p);
    return byName;
  }, []);

  // No version named here: ask the tile host which is newest.
  useEffect(() => {
    if (base !== undefined) return;
    let live = true;
    fetch(`${TILE_HOST}/map/current.json`, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : null))
      .then((current: { version?: unknown } | null) => {
        if (!live) return;
        const version = typeof current?.version === "string" && /^[0-9a-f]{6,64}$/.test(current.version) ? current.version : null;
        setBase(version ? `${TILE_HOST}/map/${version}` : null);
      })
      .catch(() => live && setBase(null));
    return () => {
      live = false;
    };
  }, [base]);

  // The map itself, once there are tiles to show.
  useEffect(() => {
    if (!base || !box.current || map.current) return;
    let gone = false;
    import("leaflet").then((L) => {
      if (gone || !box.current) return;
      const m = L.map(box.current, {
        crs: L.CRS.Simple,
        minZoom: MIN_ZOOM,
        maxZoom: MAX_ZOOM,
        zoomSnap: 1,
        attributionControl: false,
        zoomControl: true,
        maxBoundsViscosity: 0.8,
      });
      map.current = m;
      let loaded = 0;
      let errors = 0;
      const show = (index: number) => {
        layer.current?.remove();
        const bounds = L.latLngBounds(sheetBounds(index));
        layer.current = L.tileLayer(tileTemplate(base, index), {
          tileSize: 256,
          minZoom: MIN_ZOOM,
          maxZoom: MAX_ZOOM,
          minNativeZoom: MIN_ZOOM,
          maxNativeZoom: MAX_NATIVE_ZOOM,
          noWrap: true,
          bounds,
          className: styles.tiles,
        })
          .on("tileload", () => {
            loaded++;
            setFailed(false);
          })
          .on("tileerror", () => {
            errors++;
            if (loaded === 0 && errors >= 4) setFailed(true);
          })
          .addTo(m);
        m.setMaxBounds(bounds.pad(0.25));
      };
      show(start.sheet);
      m.setView(toLatLng(start.sheet, start.x + 0.5, start.z + 0.5), start.zoom);

      m.on("moveend", () => {
        const c = m.getCenter();
        const t = toTile(sheetRef.current, c.lat, c.lng);
        window.history.replaceState(window.history.state, "", atlasHref({ ...t, zoom: m.getZoom() }));
      });
      m.on("mousemove", (e) => {
        const t = toTile(sheetRef.current, e.latlng.lat, e.latlng.lng);
        setUnder(areaOf(t.x, t.z) === sheetRef.current ? t : null);
      });
      m.on("mouseout", () => setUnder(null));
      showSheet.current = show;
    });
    return () => {
      gone = true;
      map.current?.remove();
      map.current = null;
      layer.current = null;
    };
    // `start` is where the map opens, not something it follows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);

  const goTo = (index: number, x: number, z: number, zoom: number) => {
    const m = map.current;
    if (!m) return;
    if (index !== sheetRef.current) {
      sheetRef.current = index;
      setSheet(index);
      showSheet.current(index);
      m.setView(toLatLng(index, x + 0.5, z + 0.5), zoom, { animate: false });
    } else {
      m.flyTo(toLatLng(index, x + 0.5, z + 0.5), zoom, { duration: 0.6 });
    }
  };

  const onFind = (text: string) => {
    setFind(text);
    const p = places.get(text);
    if (!p) return;
    const index = areaOf(p.x, p.z);
    if (index >= 0) goTo(index, p.x, p.z, 3);
  };

  return (
    <div className={styles.atlas}>
      <div className={styles.bar}>
        <div className={styles.sheets} role="group" aria-label="Which map">
          {AREAS.map((a, i) => (
            <button
              key={a.name}
              type="button"
              className={i === sheet ? styles.on : undefined}
              aria-pressed={i === sheet}
              onClick={() => goTo(i, a.home[0], a.home[1], 1)}
              disabled={!base}
            >
              {a.name}
            </button>
          ))}
        </div>
        <input
          className={styles.find}
          type="search"
          list="atlas-places"
          placeholder="Find a place"
          aria-label="Find a place"
          value={find}
          onChange={(e) => onFind(e.target.value)}
          disabled={!base}
        />
        <datalist id="atlas-places">
          {[...places.keys()].map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <span className={styles.under} aria-live="off">
          {under ? `${under.x}, ${under.z}` : ""}
        </span>
      </div>
      <div ref={box} className={styles.map}>
        {base === null || failed ? (
          <p className={styles.notice} role="status">
            The zoomable map is not published yet. The <a href="/worldmap">Map</a> shows the same map in the meantime.
          </p>
        ) : null}
      </div>
    </div>
  );
}
