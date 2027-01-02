import { readFileSync } from "node:fs";
import path from "node:path";

import type { Metadata } from "next";
import { notFound } from "next/navigation";

import QuestStory from "@/components/quests/QuestStory";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { QUESTS, questById, questHref, storyHref, type QuestText } from "@/lib/quests/quests";

export function generateStaticParams() {
  return QUESTS.filter((q) => q.story).map((q) => ({ id: q.id }));
}

export const dynamicParams = false;

/** Read when the page is built: the file the pane fetches. */
function storyOf(id: string): QuestText["story"] {
  const file = path.join(process.cwd(), "public/quest-text", `${id}.json`);
  return (JSON.parse(readFileSync(file, "utf8")) as QuestText).story;
}

export async function generateMetadata({ params }: PageProps<"/quests/[id]/story">): Promise<Metadata> {
  const quest = questById((await params).id);
  if (!quest?.story) return { title: "Quest story" };
  return {
    title: `${quest.name}: the story`,
    description: `${quest.name} told as a story, from the game’s own dialogue. ${quest.summary ?? ""}`.trim(),
    alternates: { canonical: storyHref(quest) },
  };
}

/** `/quests/<id>/story` — the quest told as a story. */
export default async function QuestStoryPage({ params }: PageProps<"/quests/[id]/story">) {
  const quest = questById((await params).id);
  if (!quest?.story) notFound();
  const story = storyOf(quest.id);
  if (!story) notFound();
  return (
    <>
      <TitleBox title={story.title} width="min(480px, 100%)" links={[{ href: questHref(quest), text: `${quest.name} guide` }, { href: "/quests", text: "Every quest" }]} />
      <Panel align="left">
        <QuestStory quest={quest} story={story} link={frame.link} heading="h2" />
      </Panel>
    </>
  );
}
