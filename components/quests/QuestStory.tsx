import { questHref, readingTime, type Quest, type QuestText } from "@/lib/quests/quests";

import q from "./Quests.module.css";

/**
 * A quest told as a story, chapter by chapter, drawn the same on
 * `/quests/<id>/story` and in the Quests pane. The chapters are our own
 * Markdown (`content/quests/stories/<id>.md`), turned to HTML when the guides
 * are built, and the build refuses any HTML written into them, so it is safe
 * to set as it is.
 */
export default function QuestStory({ quest, story, link, heading = "h3" }: { quest: Quest; story: NonNullable<QuestText["story"]>; link: string; heading?: "h2" | "h3" | "h4" }) {
  const H = heading;
  const many = story.chapters.length > 1;
  return (
    <article className={q.story}>
      <p className={`${q.storyMeta} ${q.dim}`}>
        {story.chapters.length} {many ? "chapters" : "chapter"} · {readingTime(story.words)} · told from the game’s own dialogue ·{" "}
        <a href={questHref(quest)} className={link}>
          the guide
        </a>
      </p>
      {many ? (
        <ol className={q.storyToc}>
          {story.chapters.map((c, i) => (
            <li key={i}>
              <a href={`#chapter-${i + 1}`} className={link}>
                {c.title}
              </a>
            </li>
          ))}
        </ol>
      ) : null}
      {story.chapters.map((c, i) => (
        <section key={i} id={`chapter-${i + 1}`}>
          <H className={q.storyChapter}>{c.title}</H>
          <div className={q.storyBody} dangerouslySetInnerHTML={{ __html: c.html }} />
        </section>
      ))}
      <p className={`${q.storyEnd} ${q.dim}`}>
        The end. To play it yourself, follow{" "}
        <a href={questHref(quest)} className={link}>
          the {quest.name} guide
        </a>
        .
      </p>
    </article>
  );
}
