import type { Metadata } from "next";
import { notFound } from "next/navigation";

import QuestGuide from "@/components/quests/QuestGuide";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { QUESTS, questById, questHref } from "@/lib/quests/quests";

export function generateStaticParams() {
  return QUESTS.map((q) => ({ id: q.id }));
}

export async function generateMetadata({ params }: PageProps<"/quests/[id]">): Promise<Metadata> {
  const quest = questById((await params).id);
  if (!quest) return { title: "Quest guide" };
  return {
    title: `${quest.name} quest guide`,
    description: quest.summary ?? `A guide to ${quest.name} in Zanaris.`,
    alternates: { canonical: questHref(quest) },
  };
}

/** `/quests/<id>` — one quest's guide. The id is the quest tab's own name for it. */
export default async function QuestPage({ params }: PageProps<"/quests/[id]">) {
  const quest = questById((await params).id);
  if (!quest) notFound();
  return (
    <>
      <TitleBox title={quest.name} width="min(420px, 100%)" links={[{ href: "/quests", text: "Every quest" }]} />
      <Panel align="left">
        <QuestGuide quest={quest} link={frame.link} heading="h2" />
      </Panel>
    </>
  );
}
