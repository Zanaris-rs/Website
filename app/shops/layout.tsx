import type { ReactNode } from "react";

import styles from "@/components/public/Public.module.css";
import Frame from "@/components/site/Frame";

/**
 * The chrome around the shop pages, at the census's width (`.stack` sets
 * `--panel-max` for every panel inside), because a stock table with a price
 * curve under it is the same kind of page as the economy's.
 */
export default function ShopsLayout({ children }: { children: ReactNode }) {
  return (
    <Frame>
      <div className={styles.stack}>{children}</div>
    </Frame>
  );
}
