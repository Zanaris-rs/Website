/**
 * The wiki's categories, in the order the main page and the navbox list them.
 * `name` is what an article's frontmatter says verbatim; `slug` is the anchor
 * on the main page (`/wiki#bosses`).
 */
export type WikiCategory = {
  readonly name: string;
  readonly slug: string;
  /** One line under the category's heading on the main page. */
  readonly blurb: string;
};

export const WIKI_CATEGORIES: readonly WikiCategory[] = [
  {
    name: "Zanaris worlds",
    slug: "zanaris-worlds",
    blurb: "What the zanaris.rs worlds change. The game itself is Lost City's, untouched.",
  },
  {
    name: "Second Age",
    slug: "second-age",
    blurb: "What Second Age is, how a plugin works, and how to play it.",
  },
  { name: "Bosses", slug: "bosses", blurb: "New monsters with mechanics of their own." },
  { name: "Items", slug: "items", blurb: "New equipment and the materials behind it." },
  { name: "Places", slug: "places", blurb: "New map squares and scenery." },
  { name: "Skills", slug: "skills", blurb: "Changes to how a skill is trained." },
  { name: "Prayer", slug: "prayer", blurb: "Necromancy, a second page in the prayer tab." },
];

export function categoryByName(name: string): WikiCategory | undefined {
  return WIKI_CATEGORIES.find((category) => category.name === name);
}

/**
 * Which worlds an article is about. `zanaris` is the zanaris.rs worlds;
 * `second-age` is plugin content, which those worlds never run.
 */
export const WIKI_WORLDS = ["zanaris", "second-age", "both"] as const;

export type WikiWorld = (typeof WIKI_WORLDS)[number];

export function isWikiWorld(value: string): value is WikiWorld {
  return (WIKI_WORLDS as readonly string[]).includes(value);
}
