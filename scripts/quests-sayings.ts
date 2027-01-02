/**
 * Every line the game can show, read from the scripts, so a guide's dialogue
 * can be checked word for word against the quest it describes.
 *
 * A guide copies each chat box as the script writes it. The check folds away
 * what the game draws rather than says (`<p,happy>` chatheads, `<col=…>` and
 * `@dbl@` colours, `|` line breaks, case, curly quotes), and lets any
 * interpolation (`<displayname>`, `<text_gender("him", "her")>`, a number)
 * stand for whatever the guide wrote in its place.
 */

import { readFileSync } from "node:fs";

import { walk } from "./worldnav/configs";

/** The string literals of one script, quotes inside `<…>` interpolations included. */
export function literals(source: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    if (c === "/" && source[i + 1] === "/") {
      const end = source.indexOf("\n", i);
      i = end < 0 ? source.length : end;
      continue;
    }
    if (c === "/" && source[i + 1] === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end < 0 ? source.length : end + 2;
      continue;
    }
    if (c !== '"') {
      i++;
      continue;
    }
    let depth = 0;
    let text = "";
    i++;
    for (; i < source.length; i++) {
      const d = source[i];
      if (d === "\\" && i + 1 < source.length) {
        text += source[++i];
        continue;
      }
      if (d === "\n") break;
      if (d === "<") depth++;
      else if (d === ">" && depth > 0) depth--;
      else if (d === '"' && depth === 0) break;
      text += d;
    }
    i++;
    out.push(text);
  }
  return out;
}

/** Stands for an interpolation: anything the guide wrote there. */
const ANY = "\u0000";

/** What the game says, folded for comparing: no chatheads, colours or line breaks, any case. */
export function fold(text: string, keepAny = false): string {
  let t = text
    .replace(/<p,[a-z_]+>/gi, "")
    .replace(/<\/?(?:col|shad|u|str|br)(?:=[0-9a-f]+)?>/gi, " ")
    .replace(/@[a-z0-9]{3}@/gi, "")
    .replace(/<[^<>]*(?:<[^<>]*>[^<>]*)*>/g, keepAny ? ANY : "")
    .replace(/\|/g, " ")
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (keepAny) t = t.replace(/\u0000(?:\s*\u0000)+/g, ANY);
  return t;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type Sayings = { has(line: string): boolean; size: number };

/** Every literal in every script under `scripts`, ready to look a guide's line up in. */
export function readSayings(scripts: string): Sayings {
  const exact = new Set<string>();
  const patterns: RegExp[] = [];
  const seen = new Set<string>();
  for (const file of walk(scripts, ".rs2")) {
    for (const lit of literals(readFileSync(file, "utf8"))) {
      const folded = fold(lit, true);
      if (!folded || seen.has(folded)) continue;
      seen.add(folded);
      if (!folded.includes(ANY)) exact.add(folded);
      else if (folded.replace(/\u0000/g, "").trim().length >= 4) patterns.push(new RegExp(`^${folded.split(ANY).map(escape).join(".{0,40}?")}$`));
    }
  }
  return {
    size: exact.size + patterns.length,
    has(line: string) {
      const folded = fold(line);
      return exact.has(folded) || patterns.some((p) => p.test(folded));
    },
  };
}
