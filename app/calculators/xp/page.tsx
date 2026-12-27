import type { Metadata } from "next";

import styles from "@/components/public/Public.module.css";
import Frame from "@/components/site/Frame";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { actionsFor } from "@/lib/calc/actions";
import { SKILLS } from "@/lib/calc/query";

export const metadata: Metadata = {
  title: "XP Calculator",
  description: "How many of anything it takes to reach a level in Zanaris, with every XP amount read from the game's own content.",
};

const TRAINED = SKILLS.filter(([key]) => !["attack", "strength", "defence", "hitpoints", "ranged"].includes(key));

/**
 * The calculator itself is the app's (`components/play/calc/XpCalcView.tsx`),
 * which any browser visiting this address gets. This page is for what reads
 * pages rather than opening the app: what each action pays.
 */
export default function XpCalculatorPage() {
  return (
    <Frame>
      <TitleBox title="XP Calculator" links={[{ href: "/calculators/combat", text: "Combat Calculator" }]} />
      <Panel width="min(100%, 760px)" align="left">
        <div className={styles.prose}>
          {TRAINED.map(([key, name]) => (
            <section key={key}>
              <h2 className={styles.blockTitle}>{name}</h2>
              <ul>
                {actionsFor(key).map((a, i) => (
                  <li key={i}>
                    {a.name}: level {a.level}, {a.xp / 10} XP
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Panel>
    </Frame>
  );
}
