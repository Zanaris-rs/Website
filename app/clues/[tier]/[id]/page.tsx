import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ClueGuide } from "@/components/clues/ClueParts";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { ALL_CLUES, clueById, clueHref, clueLabel, TIER_NAMES, tierHref } from "@/lib/clues/clues";

export const dynamicParams = false;

export function generateStaticParams() {
  return ALL_CLUES.map((c) => ({ tier: c.tier, id: c.id }));
}

export async function generateMetadata({ params }: PageProps<"/clues/[tier]/[id]">): Promise<Metadata> {
  const { tier, id } = await params;
  const clue = clueById(tier, id);
  if (!clue) return { title: "Clue scrolls" };
  return {
    title: `${clueLabel(clue, 48)} · ${TIER_NAMES[clue.tier]} clue`,
    description: clue.answer,
    alternates: { canonical: clueHref(clue) },
  };
}

/** `/clues/<tier>/<id>` — one clue: its scroll and its answer. The id is the scroll's own name, less its tier. */
export default async function CluePage({ params }: PageProps<"/clues/[tier]/[id]">) {
  const { tier, id } = await params;
  const clue = clueById(tier, id);
  if (!clue) notFound();
  return (
    <>
      <TitleBox
        title={`${TIER_NAMES[clue.tier]} clue`}
        width="min(420px, 100%)"
        links={[
          { href: "/clues", text: "Find my clue" },
          { href: tierHref(clue.tier), text: `${TIER_NAMES[clue.tier]} clues` },
        ]}
      />
      <Panel align="left">
        <ClueGuide clue={clue} link={frame.link} heading="h2" />
      </Panel>
    </>
  );
}
