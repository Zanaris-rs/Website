import type { Metadata } from "next";

import styles from "@/components/public/Public.module.css";
import Frame from "@/components/site/Frame";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { GEAR, NPCS, SPELLS } from "@/lib/calc/combat";
import { formatNumber } from "@/lib/hiscores/format";

export const metadata: Metadata = {
  title: "Combat Calculator",
  description: "Max hits, accuracy, damage a second and time to kill for any gear against any Zanaris monster, by the game's own formulas.",
};

/** The calculator is the app's (`components/play/calc/CombatCalcView.tsx`); this page says what it is to what can't open it. */
export default function CombatCalculatorPage() {
  return (
    <Frame>
      <TitleBox title="Combat Calculator" links={[{ href: "/calculators/xp", text: "XP Calculator" }]} />
      <Panel width="min(100%, 760px)" align="left">
        <div className={styles.prose}>
          <p>
            Choose your levels, what you wear and what you fight: {formatNumber(GEAR.length)} pieces of gear, {formatNumber(SPELLS.length)} spells and {formatNumber(NPCS.length)} monsters, each with the
            stats the game gives it.
          </p>
          <p>It works out your max hit, how often you land it, damage a second, how long a kill takes, and which weapon you can wield does it quickest.</p>
        </div>
      </Panel>
    </Frame>
  );
}
