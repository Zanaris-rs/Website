import type { ReactNode } from "react";

import styles from "@/components/public/Public.module.css";
import Frame from "@/components/site/Frame";

/** The chrome around the item pages, at the drop pages' width. */
export default function ItemsLayout({ children }: { children: ReactNode }) {
  return (
    <Frame>
      <div className={styles.stack}>{children}</div>
    </Frame>
  );
}
