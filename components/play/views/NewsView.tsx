"use client";

import { formatLongDate, listHref, postHref } from "@/lib/news/parse";
import type { NewsEntry, NewsView as Data } from "@/lib/play/views";

import s from "../Play.module.css";
import { Quiet, Section } from "./parts";
import v from "./Views.module.css";

/**
 * The news in the kit's look: a list of posts, or one post. Every link is the
 * website's own address (`/news/<slug>`, `/news/category/<slug>`), which
 * `ViewLinks` keeps in the app, as on any native view.
 */
export default function NewsView({ data }: { data: Data }) {
  return data.page === "list" ? <List data={data} /> : <Post data={data} />;
}

function List({ data }: { data: Extract<Data, { page: "list" }> }) {
  const { category, categories, posts, at, pages } = data;
  const filtered = category !== null;
  return (
    <div className={v.stack}>
      {categories.length > 1 || filtered ? (
        <nav className={v.newsFilter} aria-label="News categories">
          <a className={v.a} href={listHref()} aria-current={filtered ? undefined : "page"}>
            All news
          </a>
          {categories.map((c) => (
            <a key={c.slug} className={v.a} href={listHref({ category: c.slug })} aria-current={c.slug === category?.slug ? "page" : undefined}>
              {c.name}
            </a>
          ))}
        </nav>
      ) : null}

      <Section title={category?.name ?? "News"} id="news-list">
        {posts.length === 0 ? (
          <Quiet>{at > 1 ? "Nothing on this page." : filtered ? "Nothing in this category yet." : "No news yet."}</Quiet>
        ) : (
          <ul className={v.list}>
            {posts.map((post) => (
              <li key={post.slug} className={v.entry}>
                <div className={v.entryMain}>
                  <a className={`${v.a} ${v.name}`} href={postHref(post.slug)}>
                    {post.title}
                  </a>
                  <Byline post={post} linkCategory={!filtered} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {pages > 1 ? (
        <nav className={v.pages} aria-label="Pages">
          {at > 1 ? (
            <a className={v.a} href={listHref({ category: category?.slug, page: at - 1 })}>
              &laquo; Newer
            </a>
          ) : (
            <span />
          )}
          <span className={v.dim}>
            Page {at} of {pages}
          </span>
          {at < pages ? (
            <a className={v.a} href={listHref({ category: category?.slug, page: at + 1 })}>
              Older &raquo;
            </a>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}

function Post({ data }: { data: Extract<Data, { page: "post" }> }) {
  const { post, newer, older } = data;
  return (
    <div className={v.stack}>
      <p className={v.crumb}>
        <a className={v.a} href={listHref()}>
          News
        </a>{" "}
        › {post.title}
      </p>
      <article className={`${s.well} ${v.newsPost}`} aria-labelledby="news-post">
        <h3 className={s.h3} id="news-post">
          {post.title}
        </h3>
        <Byline post={post} linkCategory />
        {/* The post's Markdown, rendered on the server from a file in the repository. */}
        <div className={v.newsBody} dangerouslySetInnerHTML={{ __html: post.html }} />
      </article>

      <nav className={v.pages} aria-label="More news">
        {newer ? (
          <a className={v.a} href={postHref(newer.slug)}>
            &laquo; {newer.title}
          </a>
        ) : (
          <span />
        )}
        <a className={v.a} href={listHref()}>
          All news
        </a>
        {older ? (
          <a className={v.a} href={postHref(older.slug)}>
            {older.title} &raquo;
          </a>
        ) : (
          <span />
        )}
      </nav>
    </div>
  );
}

function Byline({ post, linkCategory }: { post: NewsEntry; linkCategory: boolean }) {
  return (
    <div className={v.when}>
      <time dateTime={post.date}>{formatLongDate(post.date)}</time>
      {" · "}
      {linkCategory ? (
        <a className={v.a} href={listHref({ category: post.category.slug })}>
          {post.category.name}
        </a>
      ) : (
        post.category.name
      )}
    </div>
  );
}
