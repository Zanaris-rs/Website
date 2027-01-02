import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import ItemIcon from "@/components/game/ItemIcon";
import ItemWays from "@/components/items/ItemWays";
import styles from "@/components/public/Public.module.css";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { itemOfSlug } from "@/lib/items/href";
import { itemName } from "@/lib/items/names";
import { loadItem } from "@/lib/items/sources";

export async function generateMetadata({ params }: PageProps<"/items/[slug]">): Promise<Metadata> {
  const found = itemOfSlug((await params).slug);
  if (!found) return { title: "Item" };
  const name = itemName(found.id);
  return {
    title: `${name}: how to get it`,
    description: `Every way to get ${name} in Zanaris: the shops that sell it, the market, the monsters that drop it and where it lies.`,
    alternates: { canonical: `/items/${found.slug}` },
  };
}

/**
 * `/items/<slug>` — one item and every way to get it. The slug is the
 * market's (words, then the id); other words, or a note's id, go to the
 * item's own address. It reads the market's live offers, so it renders per
 * request.
 */
export default async function ItemPage({ params }: PageProps<"/items/[slug]">) {
  const { slug } = await params;
  const item = await loadItem(slug);
  if (!item) notFound();
  if (item.slug !== slug) redirect(`/items/${item.slug}`);
  return (
    <>
      <TitleBox title={item.name} width="min(420px, 100%)" links={[{ href: "/items", text: "Find an item" }]} />
      <Panel align="left">
        <div className={styles.blockTitle}>
          <ItemIcon id={item.id} alt="" /> Every way to get it
        </div>
        <ItemWays item={item} link={frame.link} table={styles.table} heading="h2" />
      </Panel>
    </>
  );
}
