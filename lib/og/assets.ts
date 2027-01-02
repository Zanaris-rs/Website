import "server-only";

import { readFileSync } from "node:fs";
import path from "node:path";

import {
  COBBLE_FILE,
  FONT_FILES,
  type FramePiece,
  frameFile,
  itemIconFile,
  skillIconFile,
} from "./files";
import { withoutTable } from "./sfnt";

/**
 * The files a card is drawn from, read from disk once per server instance
 * (`files.ts` says which, and why the config lists them). Each picture
 * comes back as a data URL, which is what `next/og` takes without a fetch.
 */

const cache = new Map<string, string | null>();

/**
 * A file by its path from the repository root. The build's trace cannot
 * tell which files a variable names, so without the ignore it ships every
 * file under the project with the function (all 4,000 item icons among
 * them); `next.config.ts` lists the ones the cards read instead.
 */
function read(file: string): Buffer {
  return readFileSync(path.join(/* turbopackIgnore: true */ process.cwd(), file));
}

/** A picture as a data URL, or null when the file is not there. */
function picture(file: string): string | null {
  const cached = cache.get(file);
  if (cached !== undefined) return cached;
  let url: string | null = null;
  try {
    const type = file.endsWith(".jpg") ? "image/jpeg" : "image/png";
    url = `data:${type};base64,${read(file).toString("base64")}`;
  } catch {
    url = null;
  }
  cache.set(file, url);
  return url;
}

/** Fonts and the frame are part of every card: a missing one is a broken deployment. */
function required(file: string): string {
  const url = picture(file);
  if (url === null) throw new Error(`[og] ${file} is missing`);
  return url;
}

export const cobble = () => required(COBBLE_FILE);
export const framePiece = (piece: FramePiece) => required(frameFile(piece));
export const itemIcon = (id: number) => picture(itemIconFile(id));
export const skillIcon = (stat: number) => picture(skillIconFile(stat));

export type CardFont = { name: string; data: Buffer; weight: 400; style: "normal" };

let fonts: CardFont[] | null = null;

/** The game's b12 and p12, as `next/og` can read them (`sfnt.ts`). */
export function cardFonts(): CardFont[] {
  if (!fonts) {
    fonts = (Object.entries(FONT_FILES) as [keyof typeof FONT_FILES, string][]).map(([name, file]) => ({
      name,
      data: withoutTable(read(file), "ltag"),
      weight: 400,
      style: "normal",
    }));
  }
  return fonts;
}
