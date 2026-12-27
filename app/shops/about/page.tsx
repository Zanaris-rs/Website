import type { Metadata } from "next";

import styles from "@/components/public/Public.module.css";
import PriceRules from "@/components/shops/PriceRules";
import shop from "@/components/shops/Shops.module.css";
import ShopsSections from "@/components/shops/ShopsSections";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";

export const metadata: Metadata = {
  title: "How shop prices work",
  description:
    "The exact arithmetic behind every Zanaris shop price, how stock refills and wears away, and where in the game's code each rule lives.",
};

/**
 * `/shops/about` — the rules every number on the other two pages comes from,
 * each with a link to the line of code that applies it (`PriceRules`, which
 * the app's Shops pane shows too).
 */
export default function ShopsAboutPage() {
  return (
    <>
      <ShopsSections current="about" />

      <Panel align="left">
        <div className={`${styles.prose}`}>
          <PriceRules c={{ heading: styles.blockTitle, formula: shop.formula, link: frame.link }} />
        </div>
      </Panel>
    </>
  );
}
