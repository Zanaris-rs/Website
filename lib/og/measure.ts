import metrics from "@/lib/game-chat/metrics.json";

/**
 * Widths in game pixels, from the client's own advances (`metrics.json`,
 * measured with `PixFont.stringWid`), so a card can pick the largest whole
 * scale a line fits at before `next/og` would wrap it.
 */

type Font = "b12" | "p12";
const ADVANCE: Record<Font, readonly number[]> = {
  b12: metrics.fonts.b12.advance,
  p12: metrics.fonts.p12.advance,
};

export function textWidth(font: Font, text: string): number {
  let width = 0;
  for (const ch of text) width += ADVANCE[font][ch.charCodeAt(0)] ?? ADVANCE[font][32];
  return width;
}

/** The largest scale from `scales` (largest first) at which `text` fits in `room` CSS pixels. */
export function fitScale(font: Font, text: string, room: number, scales: readonly number[]): number {
  const width = textWidth(font, text);
  return scales.find((scale) => width * scale <= room) ?? scales[scales.length - 1];
}
