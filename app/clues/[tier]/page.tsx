import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ClueTierGuide } from "@/components/clues/ClueParts";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { CLUE_TIERS, TIER_NAMES, tierByName, tierHref } from "@/lib/clues/clues";

export const dynamicParams = false;

export function generateStaticParams() {
  return CLUE_TIERS.map((tier) => ({ tier }));
}

export async function generateMetadata({ params }: PageProps<"/clues/[tier]">): Promise<Metadata> {
  const tier = tierByName((await params).tier);
  if (!tier) return { title: "Clue scrolls" };
  return {
    title: `${TIER_NAMES[tier.tier]} clue scrolls`,
    description: `All ${tier.clues.length} ${tier.tier} clues with their answers, what to bring, and what the casket holds, read from the game's own scripts.`,
    alternates: { canonical: tierHref(tier.tier) },
  };
}

/** `/clues/<tier>` — a tier's load-out, its casket, and every clue by type. */
export default async function ClueTierPage({ params }: PageProps<"/clues/[tier]">) {
  const tier = tierByName((await params).tier);
  if (!tier) notFound();
  return (
    <>
      <TitleBox title={`${TIER_NAMES[tier.tier]} clue scrolls`} width="min(420px, 100%)" links={[{ href: "/clues", text: "Find my clue" }]} />
      <Panel align="left">
        <ClueTierGuide tier={tier} link={frame.link} heading="h2" />
      </Panel>
    </>
  );
}
