import type { Metadata } from "next";
import { notFound } from "next/navigation";

import ClueList from "@/components/clues/ClueList";
import TierGuide from "@/components/clues/TierGuide";
import styles from "@/components/public/Public.module.css";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { TIER_IDS, TIER_NAMES, cluesHref, cluesOf, isTier, kindsOf, tierById } from "@/lib/clues/clues";

export function generateStaticParams() {
  return TIER_IDS.map((tier) => ({ tier }));
}

export async function generateMetadata({ params }: PageProps<"/clues/[tier]">): Promise<Metadata> {
  const { tier } = await params;
  if (!isTier(tier)) return { title: "Clue scrolls" };
  return {
    title: `${TIER_NAMES[tier]} clue scrolls`,
    description: tierById(tier)?.summary,
    alternates: { canonical: cluesHref(tier) },
  };
}

/** `/clues/<tier>` — what to take on a tier's trail, then every clue of it, by kind. */
export default async function TierPage({ params }: PageProps<"/clues/[tier]">) {
  const { tier: id } = await params;
  const tier = isTier(id) ? tierById(id) : null;
  if (!tier) notFound();
  const kinds = kindsOf(tier.tier);

  return (
    <>
      <TitleBox title={`${TIER_NAMES[tier.tier]} clues`} width="min(420px, 100%)" links={[{ href: "/clues", text: "Every tier" }]} />
      <Panel align="left">
        <TierGuide tier={tier} link={frame.link} heading="h2" />
      </Panel>
      <Panel align="left">
        <div className={styles.blockTitle}>Every {TIER_NAMES[tier.tier].toLowerCase()} clue</div>
        <p className={styles.blockNote}>
          {kinds.map((k, i) => (
            <span key={k.kind}>
              {i ? " - " : ""}
              <a href={`#kind-${k.kind}`} className={frame.link}>
                {k.plural}
              </a>{" "}
              ({k.n})
            </span>
          ))}
        </p>
        <ClueList clues={cluesOf(tier.tier)} link={frame.link} heading="h3" />
      </Panel>
    </>
  );
}
