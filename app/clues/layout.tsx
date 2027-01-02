import type { ReactNode } from "react";

import styles from "@/components/public/Public.module.css";
import Frame from "@/components/site/Frame";

/** The chrome around the clue scroll pages, at the quest pages' width. */
export default function CluesLayout({ children }: { children: ReactNode }) {
  return (
    <Frame>
      <div className={styles.stack}>{children}</div>
    </Frame>
  );
}
