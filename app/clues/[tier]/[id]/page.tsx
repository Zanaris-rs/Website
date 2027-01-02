import type { Metadata } from "next";
import { notFound } from "next/navigation";

import ClueCard from "@/components/clues/ClueCard";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { CLUES, TIER_NAMES, clueById, clueHref, cluesHref, kindName } from "@/lib/clues/clues";

export function generateStaticParams() {
  return CLUES.map((c) => ({ tier: c.tier, id: c.id }));
}

function clueOf(tier: string, id: string) {
  const clue = clueById(id);
  return clue && clue.tier === tier ? clue : null;
}

export async function generateMetadata({ params }: PageProps<"/clues/[tier]/[id]">): Promise<Metadata> {
  const { tier, id } = await params;
  const clue = clueOf(tier, id);
  if (!clue) return { title: "Clue scrolls" };
  return {
    title: `${TIER_NAMES[clue.tier]} clue: ${clue.lines.length ? clue.lines.join(" ").slice(0, 60) : "a map"}`,
    description: clue.answer ?? `A ${TIER_NAMES[clue.tier].toLowerCase()} ${kindName(clue.kind).toLowerCase()} clue in Zanaris, solved.`,
    alternates: { canonical: clueHref(clue) },
  };
}

/** `/clues/<tier>/<id>` — one clue, solved: to link to, or to keep open while you do it. */
export default async function CluePage({ params }: PageProps<"/clues/[tier]/[id]">) {
  const { tier, id } = await params;
  const clue = clueOf(tier, id);
  if (!clue) notFound();
  return (
    <>
      <TitleBox
        title={`${TIER_NAMES[clue.tier]} clue`}
        width="min(420px, 100%)"
        links={[
          { href: cluesHref(clue.tier), text: `Every ${TIER_NAMES[clue.tier].toLowerCase()} clue` },
          { href: "/clues", text: "Every tier" },
        ]}
      />
      <Panel align="left">
        <ClueCard clue={clue} link={frame.link} />
      </Panel>
    </>
  );
}
