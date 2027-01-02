"use client";

import { useEffect, useRef } from "react";

import type { Box } from "@/lib/play/look";

import * as I from "./Glyphs";
import s from "./Play.module.css";
import l from "./Look.module.css";

/**
 * The Look: the window a glance opens in (`lib/play/look.ts`). Drawn as the
 * game draws its own interface windows (the bank, a shop): a stone frame over
 * the panes, a gold title, and a close button, with nothing dimmed behind it,
 * so the game beside it keeps playing and taking clicks.
 */
export default function Look({
  box,
  side,
  icon,
  at,
  onFront,
  name,
  meta,
  canBack,
  canForward,
  onBack,
  onForward,
  onKeep,
  onKeepMenu,
  onClose,
  onResize,
  onResetWidth,
  onDragTitle,
  sheet = false,
  hidden = false,
  onEdit,
  onSent,
  children,
}: {
  box: Box;
  side: "left" | "right";
  icon: string | null;
  /** The address it shows: when it moves on, the focus comes to the Look, as the link that had it is gone. */
  at: string;
  /** Clicked or focused: it should come to the front. */
  onFront?: () => void;
  name: string;
  meta?: React.ReactNode;
  canBack: boolean;
  canForward: boolean;
  onBack(): void;
  onForward(): void;
  onKeep(): void;
  onKeepMenu(e: React.MouseEvent): void;
  onClose(): void;
  /** The reader dragged the inner edge: the Look's new width. */
  onResize(width: number): void;
  onResetWidth(): void;
  /** The title bar dragged: it can be dropped on the panes to keep it there. */
  onDragTitle(e: React.PointerEvent): void;
  /** A phone: it covers the one shown pane, with no edge to drag. */
  sheet?: boolean;
  /** Undrawn, still mounted: while a drag runs, the panes under it take the drop. */
  hidden?: boolean;
  /** Something was typed in a field in it. */
  onEdit(e: React.FormEvent): void;
  /** A form in it was sent. */
  onSent(): void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);

  // The Look takes focus when it opens, so Tab and Escape work in it at once
  // (the Escape stack gives it back to what opened it when it closes). When it
  // moves on, the link followed goes with the old page: the focus comes here,
  // so Alt+← and Shift+Enter still work, and Tab starts at its top.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const active = document.activeElement;
    // A field being typed in (a search that moves the address on) keeps the focus.
    if (active?.matches("input, textarea, select, [contenteditable]")) return;
    if (!el.contains(active) || (active !== el && el.querySelector(`.${l.body}`)?.contains(active))) el.focus({ preventScroll: true });
  }, [at]);

  function startResize(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    const grip = e.currentTarget;
    grip.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startW = box.width;
    const move = (ev: PointerEvent) => onResize(side === "right" ? startW + (startX - ev.clientX) : startW + (ev.clientX - startX));
    const up = () => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", up);
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", up);
  }

  return (
    <section
      ref={ref}
      className={`${l.look} ${side === "left" ? l.left : ""} ${sheet ? l.sheet : ""}`}
      onPointerDownCapture={onFront}
      onFocusCapture={onFront}
      style={{ left: box.left, top: box.top, width: box.width, height: box.height, visibility: hidden ? "hidden" : undefined }}
      role="dialog"
      aria-modal="false"
      aria-label={`${name}: a look`}
      tabIndex={-1}
      data-look=""
      onKeyDown={(e) => {
        // In a field, Alt (Option) and an arrow moves by words: the field's, not the Look's.
        const t = e.target as HTMLElement;
        const inField = t.closest("input, textarea, select") !== null || t.isContentEditable;
        if (e.altKey && !inField && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
          e.preventDefault();
          if (e.key === "ArrowLeft") onBack();
          else onForward();
        } else if (e.key === "Enter" && e.shiftKey && e.target === e.currentTarget) {
          e.preventDefault();
          onKeep();
        }
      }}
      onMouseUp={(e) => {
        // The mouse's own back and forward buttons step the Look, as a browser's do.
        // Cancelled, so the browser doesn't also step its own history (which would close the Look).
        if (e.button === 3) {
          e.preventDefault();
          onBack();
        } else if (e.button === 4) {
          e.preventDefault();
          onForward();
        }
      }}
    >
      <div
        className={l.grip}
        role="separator"
        aria-orientation="vertical"
        aria-label="Drag to make the look wider or narrower · double-click for its own width"
        title="Drag to make it wider or narrower · double-click for its own width"
        onPointerDown={startResize}
        onDoubleClick={onResetWidth}
      />
      <header className={`${s.ph} ${l.head}`} title="Drag onto the panes to keep it there" onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("button, a, input")) return;
        onDragTitle(e);
      }}>
        {icon ? <img src={icon} alt="" /> : null}
        <span className={s.pn}>{name}</span>
        {meta ? <span className={s.pm}>{meta}</span> : null}
        <span className={s.psp} />
        <button type="button" className={s.iconBtn} disabled={!canBack} title="Back (Alt+←)" aria-label="Back in the look" onClick={onBack}>
          <I.NavArrow />
        </button>
        <button type="button" className={s.iconBtn} disabled={!canForward} title="Forward (Alt+→)" aria-label="Forward in the look" onClick={onForward}>
          <I.NavArrow forward />
        </button>
        <button type="button" className={`${s.paneTextBtn} ${l.keep}`} title="Keep it as a pane beside the game (Shift+Enter) · right-click for more" onClick={onKeep} onContextMenu={onKeepMenu}>
          <I.Bookmark size={16} /> Keep
        </button>
        <button type="button" className={`${s.iconBtn} ${l.close}`} title="Close (Esc)" aria-label="Close the look" onClick={onClose}>
          <I.Close />
        </button>
      </header>
      <div className={l.body} onInput={onEdit} onChange={onEdit} onSubmit={onSent}>
        {children}
      </div>
    </section>
  );
}
