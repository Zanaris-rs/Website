import { splitFrontmatter } from "@/lib/news/parse";

import { WIKI_CATEGORIES, categoryByName, isWikiWorld, type WikiCategory, type WikiWorld } from "./categories";
import { slugify } from "./slug";

/**
 * A wiki article is `content/wiki/<slug>.md` with four-key frontmatter:
 *
 * ```
 * ---
 * title: Kharzul
 * category: Bosses
 * world: second-age
 * summary: A two-phase demon in the Demonic Ruins.
 * ---
 * ```
 *
 * `index.md` is the main page, `/wiki`. Like news, everything here is pure
 * and throws on anything malformed: a broken article should fail the build,
 * not render an empty page.
 */
export type WikiArticle = {
  /** The filename's slug: what `/wiki/<slug>` uses. */
  readonly slug: string;
  readonly title: string;
  readonly category: WikiCategory;
  readonly world: WikiWorld;
  /** One sentence, for the main page's lists and the page's description. */
  readonly summary: string;
  /** The wiki markup body, still unrendered. */
  readonly body: string;
};

/** The main page's slug. It is `/wiki`, not `/wiki/index`. */
export const MAIN_PAGE = "index";

const FILENAME = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;
const KEYS = new Set(["title", "category", "world", "summary"]);

export function parseArticle(filename: string, source: string): WikiArticle {
  const where = `content/wiki/${filename}`;
  const match = FILENAME.exec(filename);
  if (!match) {
    throw new Error(`${where}: the filename must be a lowercase slug ending in .md`);
  }
  const slug = match[1];

  const { fields, body } = splitFrontmatter(source, where);
  for (const key of fields.keys()) {
    if (!KEYS.has(key)) throw new Error(`${where}: unknown frontmatter key "${key}"`);
  }

  const title = fields.get("title");
  if (!title) throw new Error(`${where}: missing "title"`);
  if (slug !== MAIN_PAGE && slugify(title) !== slug) {
    // A [[link]] finds an article by its title, so the two must agree.
    throw new Error(`${where}: the filename should be ${slugify(title)}.md for "${title}"`);
  }

  const categoryName = fields.get("category") ?? "";
  const category = categoryByName(categoryName);
  if (!category) throw new Error(`${where}: unknown category "${categoryName}"`);

  const world = fields.get("world") ?? "";
  if (!isWikiWorld(world)) throw new Error(`${where}: "world" must be zanaris, second-age or both`);

  const summary = fields.get("summary");
  if (!summary) throw new Error(`${where}: missing "summary"`);

  if (body.trim() === "") throw new Error(`${where}: the article is empty`);

  return { slug, title, category, world, summary, body };
}

/** `/wiki` for the main page, `/wiki/<slug>` for the rest. */
export function articleHref(slug: string): string {
  return slug === MAIN_PAGE ? "/wiki" : `/wiki/${slug}`;
}

/** Articles grouped by category, in category order, each group by title. */
export function byCategory(
  articles: readonly WikiArticle[],
): { category: WikiCategory; articles: WikiArticle[] }[] {
  const groups = new Map<string, WikiArticle[]>();
  for (const article of articles) {
    if (article.slug === MAIN_PAGE) continue;
    const list = groups.get(article.category.name) ?? [];
    list.push(article);
    groups.set(article.category.name, list);
  }
  return [...groups.entries()]
    .map(([name, list]) => ({
      category: categoryByName(name) as WikiCategory,
      articles: list.sort((a, b) => a.title.localeCompare(b.title)),
    }))
    .sort((a, b) => categoryOrder(a.category) - categoryOrder(b.category));
}


function categoryOrder(category: WikiCategory): number {
  return WIKI_CATEGORIES.indexOf(category);
}
