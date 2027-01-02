import type { Metadata } from "next";

import { ItemHits } from "@/components/items/ItemWays";
import styles from "@/components/public/Public.module.css";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { searchItems } from "@/lib/items/sources";

export const metadata: Metadata = {
  title: "Find an item",
  description: "Every way to get an item in Zanaris: the shops that sell it, the market, the monsters that drop it and where it lies on the ground.",
};

/**
 * `/items?q=` — find an item by name, or by its id, and go to every way to
 * get it. The list is read on the server from the tables the shops, drops
 * and ground items pages read.
 */
export default async function ItemsPage({ searchParams }: PageProps<"/items">) {
  const raw = (await searchParams).q;
  const q = ((Array.isArray(raw) ? raw[0] : raw) ?? "").trim().slice(0, 64);
  const hits = searchItems(q);

  return (
    <>
      <TitleBox title="Find an item" width="min(420px, 100%)" />
      <Panel>
        <form action="/items" className={styles.search}>
          <div className={frame.stone}>
            <b>Find an item</b>
            <br />
            <input type="text" name="q" size={24} maxLength={64} defaultValue={q} autoComplete="off" aria-label="Item name or ID" />
            <br />
            <input className={styles.searchButton} type="submit" value="Search" />
          </div>
        </form>
      </Panel>
      <Panel align="left">
        {hits.length ? <div className={styles.blockTitle}>{`${hits.length} ${hits.length === 1 ? "item" : "items"} matching “${q}”`}</div> : null}
        <ItemHits hits={hits} q={q} link={frame.link} />
      </Panel>
    </>
  );
}
