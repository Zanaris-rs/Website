import type { Metadata } from "next";

import frame from "@/components/site/Frame.module.css";
import Frame from "@/components/site/Frame";
import Article from "@/components/wiki/Article";
import styles from "@/components/wiki/Wiki.module.css";
import { articleBySlug, readAllArticles, renderArticle } from "@/lib/wiki";
import { MAIN_PAGE, articleHref, byCategory } from "@/lib/wiki/parse";

export const metadata: Metadata = {
  title: "Wiki",
  description: "Where Zanaris and Second Age differ from Lost City.",
};

/** The main page: `content/wiki/index.md`, then every article by category. */
export default function WikiMain() {
  const all = readAllArticles();
  const main = articleBySlug(MAIN_PAGE);
  if (!main) throw new Error("content/wiki: no index.md");
  const { html, toc } = renderArticle(main);

  return (
    <Frame>
      <Article article={main} html={html} toc={toc} all={all}>
        <div className={styles.index}>
          {byCategory(all).map(({ category, articles }) => (
            <section key={category.slug} id={category.slug} className={styles.indexCategory}>
              <h2>{category.name}</h2>
              <p className={styles.blurb}>{category.blurb}</p>
              <ul>
                {articles.map((article) => (
                  <li key={article.slug}>
                    <a href={articleHref(article.slug)} className={frame.linkGreen}>
                      {article.title}
                    </a>{" "}
                    <span className={styles.summary}>— {article.summary}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Article>
    </Frame>
  );
}
