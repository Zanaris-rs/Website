"use client";

/* eslint-disable @next/next/no-img-element -- the kit's pixel sprites, at their exact size */

import { useCallback, useEffect, useRef } from "react";

import * as I from "./Glyphs";
import s from "./Play.module.css";
import st from "./Stage.module.css";

export type TabFace = { id: string; name: string; icon: string };

type Props = {
  tabs: readonly TabFace[];
  active: string;
  onSwitch(id: string): void;
  onClose(id: string): void;
  onReorder(id: string, index: number): void;
  onNew(): void;
};

/** A pointer must travel this far before a press on a tab is a drag, not a click. */
const DRAG_START = 5;

/**
 * The stage's tab strip, as a browser has one. Click a tab to show it, its ×
 * or a middle-click to close it, "+" for a new one. Drag a tab along the strip
 * and the others make room as it passes; it lands where it is let go.
 */
export default function StageTabs({ tabs, active, onSwitch, onClose, onReorder, onNew }: Props) {
  const stripRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; startX: number; grab: number; moved: boolean; pointer: number } | null>(null);
  const order = tabs.map((t) => t.id).join(" ");

  /** Where the dragged tab is drawn: under the pointer, wherever its slot in the strip now is. */
  const follow = useCallback((clientX: number) => {
    const d = drag.current;
    const strip = stripRef.current;
    const el = strip?.querySelector<HTMLElement>(`[data-tab="${d?.id}"]`);
    if (!d || !strip || !el) return;
    const x = clientX - strip.getBoundingClientRect().left + strip.scrollLeft - d.grab;
    el.style.transform = `translateX(${x - el.offsetLeft}px)`;
    return { el, strip, x };
  }, []);

  // The newest handlers, for a drag that outlives the drawing it began in.
  const latest = useRef({ onSwitch, onReorder });
  useEffect(() => {
    latest.current = { onSwitch, onReorder };
  });

  /**
   * A press on a tab: a click, or a drag along the strip. The drag follows
   * the pointer on the window, not the tab, since the tab moves in the strip
   * as the others make room (a moved node loses its pointer capture).
   */
  const startDrag = useCallback(
    (id: string, startX: number, grab: number) => {
      drag.current = { id, startX, grab, moved: false, pointer: startX };
      const el = () => stripRef.current?.querySelector<HTMLElement>(`[data-tab="${id}"]`) ?? null;
      const move = (e: PointerEvent) => {
        const d = drag.current;
        if (!d) return;
        d.pointer = e.clientX;
        if (!d.moved) {
          if (Math.abs(e.clientX - d.startX) < DRAG_START) return;
          d.moved = true;
          const tab = el();
          if (tab) tab.dataset.dragging = "true";
          latest.current.onSwitch(id);
        }
        const at = follow(e.clientX);
        if (!at) return;
        // Its place among the others: after every tab whose middle it has passed.
        const all = [...at.strip.querySelectorAll<HTMLElement>("[data-tab]")];
        const centre = at.x + at.el.offsetWidth / 2;
        const index = all.filter((x) => x !== at.el && x.offsetLeft + x.offsetWidth / 2 < centre).length;
        if (index !== all.indexOf(at.el)) latest.current.onReorder(id, index);
      };
      const end = (e: PointerEvent) => {
        const d = drag.current;
        drag.current = null;
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", end);
        const tab = el();
        if (tab) {
          tab.style.transform = "";
          delete tab.dataset.dragging;
        }
        if (d && !d.moved && e.type === "pointerup") latest.current.onSwitch(id);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
    },
    [follow],
  );

  // After the strip reorders under a drag, the dragged tab's slot moved: draw it under the pointer again.
  useEffect(() => {
    if (drag.current?.moved) follow(drag.current.pointer);
  }, [order, follow]);

  useEffect(() => {
    const el = stripRef.current?.querySelector<HTMLElement>(`[data-tab="${active}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);

  return (
    <div className={st.tabs} ref={stripRef} role="tablist" aria-label="Your tabs">
      {tabs.map((t) => (
        <div
          key={t.id}
          data-tab={t.id}
          role="tab"
          tabIndex={t.id === active ? 0 : -1}
          aria-selected={t.id === active}
          className={st.tab}
          title={t.name}
          onPointerDown={(e) => {
            if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
            startDrag(t.id, e.clientX, e.clientX - e.currentTarget.getBoundingClientRect().left);
          }}
          onAuxClick={(e) => {
            if (e.button === 1) {
              e.preventDefault();
              onClose(t.id);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") onSwitch(t.id);
          }}
        >
          <img src={t.icon} alt="" />
          <span className={st.tabName}>{t.name}</span>
          <button type="button" className={st.tabClose} title={`Close ${t.name}`} aria-label={`Close ${t.name}`} onClick={() => onClose(t.id)}>
            <I.Close size={14} />
          </button>
        </div>
      ))}
      <button type="button" className={`${s.iconBtn} ${st.tabNew}`} title="New tab, on The Square" aria-label="New tab" onClick={onNew}>
        <I.Plus size={16} />
      </button>
    </div>
  );
}
