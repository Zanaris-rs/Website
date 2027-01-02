"use client";

import { useEffect, useEffectEvent, useRef } from "react";

import { useEscape } from "@/lib/play/escape";

import * as I from "./Glyphs";
import l from "./Pop.module.css";
import s from "./Play.module.css";

/** How much of its title bar stays on screen at the bottom. */
const EDGE = 40;

/** Keeps a window of this size on screen, with its title bar reachable. */
export function keepOnScreen(x: number, y: number, width: number, view: { width: number; height: number }): { x: number; y: number } {
  // Wholly on screen across, so its × is always in reach; down, its title bar.
  return {
    x: Math.round(Math.max(8, Math.min(x, view.width - width - 8))),
    y: Math.round(Math.min(Math.max(y, 0), view.height - EDGE)),
  };
}

/**
 * A small window of the app's own (Settings): a stone frame with a gold title,
 * like the game's own interface windows, floating where you put it. Drag its
 * title to move it; nothing behind it dims, so a theme being edited shows on
 * the app as you go. Pane puts it in a pane; ×, Escape or the key that opened
 * it closes it.
 */
export default function FloatWindow({
  name,
  icon,
  at,
  width,
  onMove,
  onKeep,
  onClose,
  children,
}: {
  name: string;
  icon?: string;
  at: { x: number; y: number };
  width: number;
  onMove(at: { x: number; y: number }): void;
  onKeep?: () => void;
  onClose(): void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useEscape(true, onClose, { raise: true });

  // It takes the focus when it opens, so Tab and Escape work in it at once.
  useEffect(() => {
    const el = ref.current;
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
  }, []);

  // A window made smaller doesn't leave it off screen, where only Escape could reach it.
  const refit = useEffectEvent(() => onMove(keepOnScreen(at.x, at.y, width, { width: window.innerWidth, height: window.innerHeight })));
  useEffect(() => {
    const onResize = () => refit();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  function startMove(e: React.PointerEvent<HTMLElement>) {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button, a, input, select")) return;
    e.preventDefault();
    const head = e.currentTarget;
    head.setPointerCapture(e.pointerId);
    const dx = e.clientX - at.x;
    const dy = e.clientY - at.y;
    const move = (ev: PointerEvent) => onMove(keepOnScreen(ev.clientX - dx, ev.clientY - dy, width, { width: window.innerWidth, height: window.innerHeight }));
    const up = () => {
      head.removeEventListener("pointermove", move);
      head.removeEventListener("pointerup", up);
      head.removeEventListener("pointercancel", up);
    };
    head.addEventListener("pointermove", move);
    head.addEventListener("pointerup", up);
    head.addEventListener("pointercancel", up);
  }

  return (
    <section
      ref={ref}
      className={`${l.window} ${l.float}`}
      style={{ left: at.x, top: at.y, width, maxHeight: `max(160px, calc(100vh - ${at.y + 8}px))` }}
      role="dialog"
      aria-modal="false"
      aria-label={name}
      tabIndex={-1}
      data-float=""
    >
      <header className={`${s.ph} ${l.head} ${l.moveHead}`} title="Drag to move it" onPointerDown={startMove}>
        {icon ? <img src={icon} alt="" /> : null}
        <span className={s.pn}>{name}</span>
        <span className={s.psp} />
        {onKeep ? (
          <button type="button" className={`${s.paneTextBtn} ${l.toPane}`} title="Put it in a pane" onClick={onKeep}>
            <I.SplitIcon size={16} /> Pane
          </button>
        ) : null}
        <button type="button" className={`${s.iconBtn} ${l.close}`} title="Close (Esc)" aria-label={`Close ${name}`} onClick={onClose}>
          <I.Close />
        </button>
      </header>
      <div className={`${l.body} ${l.floatBody}`}>{children}</div>
    </section>
  );
}
