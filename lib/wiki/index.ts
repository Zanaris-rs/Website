import "server-only";

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { cache } from "react";

import { renderWiki, type Rendered } from "./markup";
import { MAIN_PAGE, parseArticle, type WikiArticle } from "./parse";

/**
 * Reading the wiki off disk. The pages are static (`dynamicParams = false`),
 * so this runs while `next build` prerenders them, and a malformed article or
 * a broken infobox fails the build rather than a page view.
 */

const WIKI_DIR = join(process.cwd(), "content", "wiki");

export const readAllArticles = cache((): WikiArticle[] => {
  const files = readdirSync(WIKI_DIR).filter((name) => name.endsWith(".md"));
  const articles = files.map((file) => parseArticle(file, readFileSync(join(WIKI_DIR, file), "utf8")));
  if (!articles.some((article) => article.slug === MAIN_PAGE)) {
    throw new Error("content/wiki: there is no index.md, the main page");
  }
  return articles;
});

export function articleBySlug(slug: string): WikiArticle | null {
  return readAllArticles().find((article) => article.slug === slug) ?? null;
}

/** An article's body as HTML, with its contents and its red links. */
export function renderArticle(article: WikiArticle): Rendered {
  const known = new Set(readAllArticles().map((a) => a.slug));
  return renderWiki(article.body, known);
}
