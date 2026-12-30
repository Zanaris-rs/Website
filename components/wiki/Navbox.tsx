import frame from "@/components/site/Frame.module.css";
import { articleHref, byCategory, type WikiArticle } from "@/lib/wiki/parse";

import styles from "./Wiki.module.css";

/**
 * The box at the foot of every article: every article, by category, the one
 * you are reading in bold. What a wiki's navbox template does, built from the
 * articles themselves so it can never miss one.
 */
export default function Navbox({
  all,
  current,
}: {
  all: readonly WikiArticle[];
  current: string;
}) {
  return (
    <nav className={styles.navbox} aria-label="All articles">
      <div className={styles.navboxTitle}>
        <a href="/wiki" className={frame.link}>
          Differences from Lost City
        </a>
      </div>
      <table>
        <tbody>
          {byCategory(all).map(({ category, articles }) => (
            <tr key={category.slug}>
              <th scope="row">
                <a href={`/wiki#${category.slug}`} className={frame.link}>
                  {category.name}
                </a>
              </th>
              <td>
                {articles.map((article, i) => (
                  <span key={article.slug}>
                    {i > 0 ? <span className={styles.dot}> · </span> : null}
                    {article.slug === current ? (
                      <b>{article.title}</b>
                    ) : (
                      <a href={articleHref(article.slug)} className={frame.link}>
                        {article.title}
                      </a>
                    )}
                  </span>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </nav>
  );
}
