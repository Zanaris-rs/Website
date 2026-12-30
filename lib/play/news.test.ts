import { describe, expect, it } from "vitest";

import { categoryByName } from "@/lib/news/categories";
import type { NewsPost } from "@/lib/news/parse";

import { newsView } from "./news";

const post = (slug: string, date: string, category: string, body = "Hello."): NewsPost => ({
  slug,
  title: slug.replace(/-/g, " "),
  date,
  category: categoryByName(category)!,
  body,
});

// Newest first, as `readAllPosts` gives them.
const POSTS = [
  post("third", "2026-12-01", "Game Updates", "Read <b class=\"green\">this</b> and [the rules](/rules)."),
  post("second", "2026-10-01", "Website"),
  post("first", "2026-09-05", "Website"),
];

describe("newsView", () => {
  it("lists every post, with only the categories that have one", () => {
    const { title, view } = newsView(POSTS, "/news");
    expect(title).toBe("News");
    expect(view).toMatchObject({ kind: "news", page: "list", category: null, at: 1, pages: 1 });
    if (view.kind !== "news" || view.page !== "list") throw new Error(view.kind);
    expect(view.posts.map((p) => p.slug)).toEqual(["third", "second", "first"]);
    expect(view.categories).toEqual([
      { slug: "game-updates", name: "Game Updates" },
      { slug: "website", name: "Website" },
    ]);
  });

  it("narrows to a category", () => {
    const { title, view } = newsView(POSTS, "/news/category/website");
    expect(title).toBe("Website");
    if (view.kind !== "news" || view.page !== "list") throw new Error(view.kind);
    expect(view.category).toEqual({ slug: "website", name: "Website" });
    expect(view.posts.map((p) => p.slug)).toEqual(["second", "first"]);
  });

  it("is an empty page past the end, not an error", () => {
    const { view } = newsView(POSTS, "/news/page/4");
    expect(view).toMatchObject({ kind: "news", page: "list", posts: [], at: 4, pages: 1 });
  });

  it("renders a post, with its neighbours across all the news", () => {
    const { title, view } = newsView(POSTS, "/news/second");
    expect(title).toBe("second");
    if (view.kind !== "news" || view.page !== "post") throw new Error(view.kind);
    expect(view.post).toMatchObject({ slug: "second", date: "2026-10-01", category: { slug: "website", name: "Website" } });
    expect(view.newer?.slug).toBe("third");
    expect(view.older?.slug).toBe("first");
    expect(newsView(POSTS, "/news/third").view).toMatchObject({ newer: null });
  });

  it("keeps a post's own HTML", () => {
    const { view } = newsView(POSTS, "/news/third");
    if (view.kind !== "news" || view.page !== "post") throw new Error(view.kind);
    expect(view.post.html).toContain('<b class="green">this</b>');
    expect(view.post.html).toContain('<a href="/rules">the rules</a>');
  });

  it("says where to look for a post or category that isn't there", () => {
    const next = [{ href: "/news", label: "All news" }];
    expect(newsView(POSTS, "/news/nope").view).toEqual({ kind: "missing", text: "There is no such news post.", next });
    expect(newsView(POSTS, "/news/category/nope").view).toEqual({ kind: "missing", text: "There is no such news category.", next });
  });
});
