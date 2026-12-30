import { CATEGORIES, categoryBySlug, type NewsCategory } from "@/lib/news/categories";
import { neighbours, paginate, type NewsPost } from "@/lib/news/parse";
import { renderMarkdown } from "@/lib/news/render";

import type { NewsCategoryLink, NewsEntry, PlaceLink, ViewResponse } from "./views";

/**
 * The News pane's data: the website's news pages, read from the same posts
 * (`lib/news`), shaped for the app to draw in its own look. Pure: the posts
 * come in, so the reading off disk stays in `lib/news/index.ts`.
 */

const ALL_NEWS: readonly PlaceLink[] = [{ href: "/news", label: "All news" }];

const LIST = /^\/news(?:\/category\/([a-z0-9-]+))?(?:\/page\/(\d+))?$/;
const POST = /^\/news\/([a-z0-9-]+)$/;

const link = (category: NewsCategory): NewsCategoryLink => ({ slug: category.slug, name: category.name });

const entry = (post: NewsPost): NewsEntry => ({ slug: post.slug, title: post.title, date: post.date, category: link(post.category) });

/** The news at `address` (a normalised `/news…` address), from every post, newest first. */
export function newsView(posts: readonly NewsPost[], address: string): ViewResponse {
  const path = address.split("?")[0];

  const list = path.match(LIST);
  if (list) {
    const category = list[1] === undefined ? null : categoryBySlug(list[1]);
    if (category === undefined) {
      return { title: "News", view: { kind: "missing", text: "There is no such news category.", next: ALL_NEWS } };
    }
    const shown = category ? posts.filter((post) => post.category.slug === category.slug) : [...posts];
    const page = paginate(shown, Number(list[2] ?? 1));
    // The filter line names only categories with something in them: six
    // headings over one post would be most of the pane.
    const used = new Set(posts.map((post) => post.category.slug));
    return {
      title: category?.name ?? "News",
      view: {
        kind: "news",
        page: "list",
        category: category ? link(category) : null,
        categories: CATEGORIES.filter((c) => used.has(c.slug)).map(link),
        posts: page.items.map(entry),
        at: page.page,
        pages: page.pageCount,
      },
    };
  }

  const one = path.match(POST);
  const post = one ? posts.find((p) => p.slug === one[1]) : undefined;
  if (!post) return { title: "News", view: { kind: "missing", text: "There is no such news post.", next: ALL_NEWS } };
  const { newer, older } = neighbours([...posts], post.slug);
  return {
    title: post.title,
    view: {
      kind: "news",
      page: "post",
      // Rendered as the website's post page renders it: posts are reviewed
      // files in this repository, not anyone's input (`lib/news/render.ts`).
      post: { ...entry(post), html: renderMarkdown(post.body) },
      newer: newer ? entry(newer) : null,
      older: older ? entry(older) : null,
    },
  };
}
