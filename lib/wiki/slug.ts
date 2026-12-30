/**
 * An article title as a URL slug: "Woodsman's Wake" -> "woodsmans-wake".
 * Apostrophes vanish rather than splitting the word; anything else that isn't
 * a letter or a digit becomes one hyphen.
 */
export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
