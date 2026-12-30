import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { numberToc, splitLead, type TocEntry } from "@/lib/wiki/markup";
import { MAIN_PAGE, type WikiArticle } from "@/lib/wiki/parse";

import Navbox from "./Navbox";
import styles from "./Wiki.module.css";

/** Which worlds an article is about, said once at its head. */
function Hatnote({ world }: { world: WikiArticle["world"] }) {
  if (world === "zanaris") {
    return (
      <p className={styles.hatnote}>
        This is a change on the <b>zanaris.rs worlds</b>. The game content there is Lost City&apos;s,
        untouched.
      </p>
    );
  }
  if (world === "second-age") {
    return (
      <p className={styles.hatnote}>
        This is <a href="/wiki/second-age" className={frame.link}>Second Age</a> content, added by a
        plugin. It is <b>not on the zanaris.rs worlds</b>, which stay true to Lost City.
      </p>
    );
  }
  return null;
}

/**
 * The contents box, numbered the way a wiki numbers it: `1`, `1.1`, `2`.
 * Only drawn for an article with three sections or more.
 */
function Contents({ toc }: { toc: readonly TocEntry[] }) {
  if (toc.length < 3) return null;
  return (
    <nav className={styles.toc} aria-label="Contents">
      <div className={styles.tocTitle}>Contents</div>
      <ol>
        {numberToc(toc).map(({ entry, number }) => (
          <li key={entry.id} className={entry.depth === 3 ? styles.tocSub : undefined}>
            <a href={`#${entry.id}`} className={frame.link}>
              <span className={styles.tocNumber}>{number}</span> {entry.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * One wiki article: its title box, which worlds it is about, its contents,
 * the body, the category it is filed under, and the navbox of every article.
 * The body is wiki markup rendered at build time and not sanitised, like a
 * news post: articles are files committed to this repository.
 */
export default function Article({
  article,
  html,
  toc,
  all,
  children,
}: {
  article: WikiArticle;
  html: string;
  toc: readonly TocEntry[];
  all: readonly WikiArticle[];
  /** Drawn after the body: the main page's category lists. */
  children?: React.ReactNode;
}) {
  const main = article.slug === MAIN_PAGE;
  const { lead, rest } = splitLead(html);
  return (
    <>
      <TitleBox
        title={main ? "Wiki" : article.title}
        links={main ? [] : [{ href: "/wiki", text: "Wiki main page" }]}
      />

      <Panel align="left" width="100%">
        <article className={styles.article}>
          <h1 className={styles.heading}>{article.title}</h1>
          <Hatnote world={article.world} />
          {/* The lead, then the contents, then the rest, in one body so the
              infobox in the lead floats beside the contents box. */}
          <div className={styles.body}>
            <div dangerouslySetInnerHTML={{ __html: lead }} />
            <Contents toc={toc} />
            <div dangerouslySetInnerHTML={{ __html: rest }} />
          </div>
          {children}
          {main ? null : (
            <div className={styles.categories}>
              Category:{" "}
              <a href={`/wiki#${article.category.slug}`} className={frame.link}>
                {article.category.name}
              </a>
            </div>
          )}
        </article>
      </Panel>

      <Panel align="left" width="100%">
        <Navbox all={all} current={article.slug} />
      </Panel>
    </>
  );
}
