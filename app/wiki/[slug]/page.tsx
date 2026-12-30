import { notFound } from "next/navigation";

import type { Metadata } from "next";

import Frame from "@/components/site/Frame";
import Article from "@/components/wiki/Article";
import { articleBySlug, readAllArticles, renderArticle } from "@/lib/wiki";
import { MAIN_PAGE } from "@/lib/wiki/parse";

export const dynamicParams = false;

export function generateStaticParams() {
  return readAllArticles()
    .filter((article) => article.slug !== MAIN_PAGE)
    .map((article) => ({ slug: article.slug }));
}

export async function generateMetadata({ params }: PageProps<"/wiki/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const article = articleBySlug(slug);
  return article ? { title: `${article.title} - Wiki`, description: article.summary } : { title: "Wiki" };
}

export default async function WikiArticlePage({ params }: PageProps<"/wiki/[slug]">) {
  const { slug } = await params;
  const article = slug === MAIN_PAGE ? null : articleBySlug(slug);
  if (!article) notFound();
  const { html, toc } = renderArticle(article);

  return (
    <Frame>
      <Article article={article} html={html} toc={toc} all={readAllArticles()} />
    </Frame>
  );
}
