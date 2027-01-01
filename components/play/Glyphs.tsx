/*
 * The window’s chrome glyphs: one set, so every arrow, caret and close in it
 * is the same drawing. Ported from Zanaris Kit (`src/renderer/icons.tsx`),
 * so the browser window and the desktop one share them.
 *
 * Two kinds, as in the kit. Plus and Close are sprites: filled cream on the
 * outline every game sprite shares. Everything else is a control drawn in
 * `currentColor`, so it takes its button's colour and goes quiet with it
 * when disabled. Nothing in the chrome uses a text arrow (▼ ▾ → ↗ ×).
 *
 * Pictures of things (the tools) are not here: they are the game's own item
 * sprites (`icons.ts`).
 */

type P = { size?: number };

const SPRITE = { fill: "var(--cream)", stroke: "var(--outline)", strokeWidth: 1.3, strokeLinejoin: "round" as const };

/** New tab. The same thick outlined cross as Close, turned a quarter: they read as a pair. */
export function Plus({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none">
      <path d="M7.2 3.2h3.6v4h4v3.6h-4v4H7.2v-4h-4V7.2h4Z" {...SPRITE} />
    </svg>
  );
}

/** Close a tab or a pane. */
export function Close({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none">
      <path d="M6.3 3.6L9 6.3L11.7 3.6L14.4 6.3L11.7 9L14.4 11.7L11.7 14.4L9 11.7L6.3 14.4L3.6 11.7L6.3 9L3.6 6.3Z" {...SPRITE} />
    </svg>
  );
}

/** Back and forward: one triangle, turned. */
export function NavArrow({ forward = false, size = 18 }: P & { forward?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" style={forward ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M11.5 3.5L5 9l6.5 5.5z" fill="currentColor" />
    </svg>
  );
}

export function Reload({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M14 9a5 5 0 1 1-1.6-3.7" strokeLinecap="round" />
      <path d="M14.3 2.6V6h-3.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Every dropdown: a solid wedge. Compact drops the blank either side, for a caret beside a label. */
export function Caret({ compact = false }: { compact?: boolean }) {
  return (
    <svg width={compact ? 10 : 18} height="18" viewBox={compact ? "4 0 10 18" : "0 0 18 18"} aria-hidden="true">
      <path d="M4.5 7h9L9 12z" fill="currentColor" />
    </svg>
  );
}

/** Opens outside this window, in a new browser tab. */
export function OpenExternal({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" shapeRendering="crispEdges">
      <path d="M9 4H4v10h10V9" strokeLinecap="round" />
      <path d="M10.5 3.5H14.5V7.5M14 4l-5 5" strokeLinecap="round" strokeLinejoin="round" shapeRendering="geometricPrecision" />
    </svg>
  );
}

export function Gear({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      <path d="M7.5 3.9L7.9 1.8L10.1 1.8L10.5 3.9L11.5 4.3L13.3 3.1L14.9 4.7L13.7 6.5L14.1 7.5L16.2 7.9L16.2 10.1L14.1 10.5L13.7 11.5L14.9 13.3L13.3 14.9L11.5 13.7L10.5 14.1L10.1 16.2L7.9 16.2L7.5 14.1L6.5 13.7L4.7 14.9L3.1 13.3L4.3 11.5L3.9 10.5L1.8 10.1L1.8 7.9L3.9 7.5L4.3 6.5L3.1 4.7L4.7 3.1L6.5 4.3Z" />
      <circle cx="9" cy="9" r="2.3" />
    </svg>
  );
}

/** "About this": how the window works. */
export function Info({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
      <circle cx="9" cy="9" r="6.6" />
      <path d="M9 8.2v4.6" strokeLinecap="round" />
      <circle cx="9" cy="5.6" r="1.05" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function Play({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true">
      <path d="M6 4l8 5-8 5z" fill="currentColor" />
    </svg>
  );
}

export function Pause({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" shapeRendering="crispEdges">
      <path d="M5 4h3v10H5zM10 4h3v10h-3z" fill="currentColor" />
    </svg>
  );
}

export function Pencil({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M11.8 3.6l2.6 2.6-7.6 7.6-3.3.7.7-3.3z" />
      <path d="M10.2 5.2l2.6 2.6" strokeLinecap="round" />
    </svg>
  );
}

/*
 * ── added here, in the same hand ─────────────────────────────────────────────
 * Strokes of the kit's weight on its 18px grid, for things the desktop window
 * shows natively and this one has to draw.
 */

/** A menu item that is the current choice. */
export function Check({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 9.5l3.2 3L14 5.5" />
    </svg>
  );
}

/** A pane can be dragged by its header: six dots, the handle every desktop app draws. */
export function Grip({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="currentColor">
      {[5, 9, 13].map((y) => (
        <g key={y}>
          <rect x="6" y={y - 1} width="2" height="2" />
          <rect x="10" y={y - 1} width="2" height="2" />
        </g>
      ))}
    </svg>
  );
}

/** An empty pane, or a tab with nothing in it yet: a frame. */
export function PaneIcon({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" shapeRendering="crispEdges">
      <rect x="3" y="3.5" width="12" height="11" />
      <path d="M3 6.5h12" />
    </svg>
  );
}

/** A pane's own menu, on its header and on a right-click: three dots. */
export function More({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="currentColor">
      <circle cx="4.5" cy="9" r="1.5" />
      <circle cx="9" cy="9" r="1.5" />
      <circle cx="13.5" cy="9" r="1.5" />
    </svg>
  );
}

/** Undo the last close. */
export function Undo({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6.5 4L3 7.5 6.5 11" />
      <path d="M3.5 7.5h7a4 4 0 0 1 0 8H8" />
    </svg>
  );
}

/** Make the children of a split the same size: two walls and an arrow pushing both ways. */
export function EvenOut({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.8 4v10M15.2 4v10" />
      <path d="M5.5 9h7M7.5 7l-2 2 2 2M10.5 7l2 2-2 2" />
    </svg>
  );
}

/** Move into a new tab. */
export function ToNewTab({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" shapeRendering="crispEdges">
      <path d="M2.5 6.5h5v-2h8v10h-13z" />
      <path d="M9 9.5h4M11 7.5v4" />
    </svg>
  );
}

/** Sign out, or leave. */
export function Leave({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 3.5H3.5v11H8" />
      <path d="M7 9h8M12 6l3 3-3 3" />
    </svg>
  );
}

/** The desktop app: a screen on a stand. */
export function Desktop({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" shapeRendering="crispEdges">
      <rect x="2.5" y="3.5" width="13" height="8.5" />
      <path d="M9 12v2.5M5.5 14.5h7" />
    </svg>
  );
}


/** Keep this arrangement: a bookmark. */
export function Bookmark({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M5 2.8h8v12.4l-4-3-4 3z" />
    </svg>
  );
}

/** Split a pane: a frame with a new half drawn in. `down` turns it. */
export function SplitIcon({ down = false, size = 18 }: P & { down?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" shapeRendering="crispEdges">
      <rect x="2.5" y="3.5" width="13" height="11" />
      {down ? <path d="M2.5 9h13" /> : <path d="M9 3.5v11" />}
      {down ? <rect x="3.5" y="10" width="11" height="3.5" fill="currentColor" stroke="none" opacity="0.45" /> : <rect x="10" y="4.5" width="4.5" height="9" fill="currentColor" stroke="none" opacity="0.45" />}
    </svg>
  );
}

/** Swap with the pane on one side: the kit's triangle, pointing that way. */
export function SwapArrow({ side, size = 18 }: P & { side: "left" | "right" | "above" | "below" }) {
  const turn = { left: 0, above: 90, right: 180, below: 270 }[side];
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" style={{ transform: `rotate(${turn}deg)` }}>
      <path d="M11.5 3.5L5 9l6.5 5.5z" fill="currentColor" />
    </svg>
  );
}

/** Close, drawn as a line: in menus, beside the other line glyphs. The cream sprite stays on tab and pane chrome. */
export function CloseLine({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M5 5l8 8M13 5l-8 8" />
    </svg>
  );
}

/** The game in a corner: a frame with a small filled window at its foot. */
export function ToCorner({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" shapeRendering="crispEdges">
      <rect x="2.5" y="3.5" width="13" height="11" />
      <rect x="9" y="9" width="5.5" height="4.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** The game and the stage side by side: a frame halved, the game's half filled. */
export function SideBySide({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" shapeRendering="crispEdges">
      <rect x="2.5" y="3.5" width="13" height="11" />
      <path d="M9 3.5v11" />
      <rect x="3.5" y="4.5" width="5" height="9" fill="currentColor" stroke="none" opacity="0.45" />
    </svg>
  );
}

/** The game big: a frame nearly filled. */
export function ToBig({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" shapeRendering="crispEdges">
      <rect x="2.5" y="3.5" width="13" height="11" />
      <rect x="4.5" y="5.5" width="9" height="7" fill="currentColor" stroke="none" opacity="0.45" />
    </svg>
  );
}

/** Go to anything: a lens. */
export function Search({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="7.5" cy="7.5" r="4.5" />
      <path d="M11 11l4 4" />
    </svg>
  );
}

/** Copy a link or a name: two sheets. */
export function Copy({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" shapeRendering="crispEdges">
      <rect x="6.5" y="6.5" width="8" height="9" />
      <path d="M4.5 11.5h-1v-9h8v1" />
    </svg>
  );
}

/** The shortcuts: a key cap. */
export function Keyboard({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" shapeRendering="crispEdges">
      <rect x="1.5" y="4.5" width="15" height="9" />
      <path d="M4 7.5h1M7 7.5h1M10 7.5h1M13 7.5h1M5 10.5h8" />
    </svg>
  );
}

/** Full screen: four corners pulled out to the edge. */
export function FullScreen({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" shapeRendering="crispEdges">
      <path d="M2.5 6.5v-4h4M11.5 2.5h4v4M15.5 11.5v4h-4M6.5 15.5h-4v-4" />
    </svg>
  );
}

/** A screenshot: a camera. */
export function Camera({ size = 18 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" shapeRendering="crispEdges">
      <path d="M1.5 5.5h4l1.5-2h4l1.5 2h4v9h-15z" />
      <circle cx="9" cy="9.5" r="2.5" shapeRendering="auto" />
    </svg>
  );
}
