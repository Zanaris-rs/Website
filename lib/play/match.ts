/**
 * How Go to matches a name against what was typed, the way the map's place
 * names do: from the start of a word. Pure, and small enough for the browser.
 */

/** Lower case, apostrophes dropped ("Bob's" reads "bobs"), anything else not a letter or digit a space. */
export function normal(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * How well `name` answers `q` (both already `normal`): 0 is the very name,
 * 1 starts with it, 2 has a word that starts it ("gnome str" in Tree Gnome
 * Stronghold), null for no match ("ard" is not in Bone Yard).
 */
export function wordTier(name: string, q: string): 0 | 1 | 2 | null {
  if (q === "") return null;
  if (name === q) return 0;
  if (name.startsWith(q)) return 1;
  for (let at = name.indexOf(q, 1); at > 0; at = name.indexOf(q, at + 1)) {
    if (name[at - 1] === " ") return 2;
  }
  return null;
}
