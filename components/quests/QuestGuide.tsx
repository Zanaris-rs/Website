import ItemIcon from "@/components/game/ItemIcon";
import SkillIcon from "@/components/game/SkillIcon";
import { chainOf, questById, questHref, questMapLink, readingTime, scriptLink, skillName, skillStat, spotText, stepMapHref, storyHref, unlocks, type Quest } from "@/lib/quests/quests";

import q from "./Quests.module.css";
import { ProgressTerm } from "./QuestProgress";
import QuestSteps from "./QuestSteps";

/** A stack's count as the inventory draws it: whole up to 99,999, then K, then M. */
function stackText(n: number): string {
  if (n < 100_000) return String(n);
  if (n < 10_000_000) return `${Math.floor(n / 1000)}K`;
  return `${Math.floor(n / 1_000_000)}M`;
}

/**
 * One quest's guide, top to bottom, laid out like a wiki's quest page: what it
 * is, a details table (where it starts, the items to bring, what it needs,
 * what you fight), the walkthrough, and what it gives. Drawn the same on `/quests/<id>` and in
 * the Quests pane; each passes its own link class, and the pane's link
 * handler picks the links up as it does everywhere else.
 */
export default function QuestGuide({ quest, link, heading = "h3" }: { quest: Quest; link: string; heading?: "h2" | "h3" | "h4" }) {
  const H = heading;
  const steps = quest.steps ?? [];
  const chain = chainOf(quest.id);
  const prepCount = steps.filter((s) => s.prep).length;
  const opens = unlocks(quest.id);
  const a = (href: string, text: string) => (
    <a href={href} className={link}>
      {text}
    </a>
  );

  return (
    <div className={q.guide}>
      <div className={q.terms}>
        <span>
          <span className={q.termValue}>{quest.points}</span>
          <span className={q.termLabel}>{quest.points === 1 ? "quest point" : "quest points"}</span>
        </span>
        <span>
          <span className={q.termValue}>{quest.members ? "Members" : "Free"}</span>
          <span className={q.termLabel}>{quest.members ? "members' worlds only" : "any world"}</span>
        </span>
        {steps.length ? <ProgressTerm questId={quest.id} steps={steps.length} /> : null}
      </div>

      {!quest.summary ? (
        <p className={q.soon}>The guide to this quest is still being written.</p>
      ) : (
        <>
          <p className={q.summary}>{quest.summary}</p>
          {quest.story ? (
            <p className={q.para}>
              <a href={storyHref(quest)} className={`${link} ${q.storyLink}`}>
                Read the quest as a story
              </a>{" "}
              <span className={q.dim}>
                {quest.story.chapters} {quest.story.chapters === 1 ? "chapter" : "chapters"}, {readingTime(quest.story.words)}, told from the game’s own dialogue
              </span>
            </p>
          ) : null}

          <table className={q.details}>
            <tbody>
              <tr>
                <th scope="row">Start point</th>
                <td>
                  {quest.start?.shot ? (
                    <a className={q.stepShot} href={`/img/quests/${quest.start.shot}`} target="_blank" rel="noreferrer" title="Open the picture at full size">
                      {/* eslint-disable-next-line @next/next/no-img-element -- a game capture at its own pixels */}
                      <img src={`/img/quests/${quest.start.shot}`} alt={`Where ${quest.name} starts, seen in the game`} width={512} height={334} loading="lazy" />
                    </a>
                  ) : null}
                  {quest.start?.text}
                  {quest.start?.at ? (
                    <span className={q.where}>
                      {a(stepMapHref(quest, 0, quest.start.at), `On the map, ${spotText(quest.start.at)}`)}
                      {quest.steps?.some((step) => step.at) ? <> · {a(questMapLink(quest), "every step on the map")}</> : null}
                    </span>
                  ) : null}
                </td>
              </tr>
              <tr>
                <th scope="row">Items required</th>
                <td>
                  {prepCount && quest.items?.length ? (
                    <p className={q.prepNote}>
                      Fetch {prepCount === 1 ? "it" : "them"} first: {prepCount === 1 ? "step 1" : `steps 1–${prepCount}`} of the walkthrough, before the quest starts.
                    </p>
                  ) : null}
                  {quest.items?.length ? (
                    <ul className={q.items}>
                      {quest.items.map((item) => (
                        <li key={`${item.id}-${item.note ?? ""}`}>
                          <span className={q.slot} title={item.name}>
                            <ItemIcon id={item.id} alt="" />
                            {item.count > 1 ? <span className={q.stack}>{stackText(item.count)}</span> : null}
                          </span>
                          <span>
                            <span className={q.itemName}>
                              {item.count > 1 ? `${item.count.toLocaleString("en-GB")} × ` : ""}
                              {item.name}
                            </span>
                            {item.note ? <span className={q.itemNote}>{item.note}</span> : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className={q.dim}>Nothing: everything you need is handed to you or found on the way.</span>
                  )}
                </td>
              </tr>
              <tr>
                <th scope="row">Requirements</th>
                <td>
                  {!quest.skills?.length && !quest.quests?.length && !quest.other?.length ? <span className={q.dim}>None: anyone can do it.</span> : null}
                  {quest.skills?.length ? (
                    <ul className={q.skills}>
                      {quest.skills.map((s) => (
                        <li key={s.skill}>
                          <SkillIcon stat={skillStat(s.skill)} size={20} alt="" />
                          <span>
                            <span className={q.count}>{s.level}</span> {skillName(s.skill)}
                            {s.note ? <span className={q.dim}> · {s.note}</span> : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {quest.quests?.length ? (
                    <p className={q.para}>
                      Finished first:{" "}
                      {quest.quests.map((id, i) => (
                        <span key={id}>
                          {i ? ", " : ""}
                          {a(questHref({ id }), questById(id)?.name ?? id)}
                        </span>
                      ))}
                      {chain.length > quest.quests.length ? (
                        <span className={q.dim}>
                          {" "}
                          · {chain.length} quests in all, counting what those need:{" "}
                          {chain
                            .filter((c) => !quest.quests!.includes(c.id))
                            .map((c, i) => (
                              <span key={c.id}>
                                {i ? ", " : ""}
                                {a(questHref(c), c.name)}
                              </span>
                            ))}
                        </span>
                      ) : null}
                    </p>
                  ) : null}
                  {quest.other?.length ? (
                    <ul className={q.plain}>
                      {quest.other.map((o) => (
                        <li key={o}>{o}</li>
                      ))}
                    </ul>
                  ) : null}
                </td>
              </tr>
              {quest.recommended?.length ? (
                <tr>
                  <th scope="row">Recommended</th>
                  <td>
                    <ul className={q.plain}>
                      {quest.recommended.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  </td>
                </tr>
              ) : null}
              {quest.enemies?.length ? (
                <tr>
                  <th scope="row">Enemies to defeat</th>
                  <td>
                    <ul className={q.plain}>
                      {quest.enemies.map((e, i) => (
                        <li key={i}>
                          {e.calc ? a(`/drops/${e.calc}`, e.name) : e.name}
                          {e.level ? ` (level ${e.level})` : ""}
                          {e.note ? <span className={q.dim}> · {e.note}</span> : null}
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>

          <H className={q.head}>Walkthrough</H>
          <QuestSteps questId={quest.id} steps={steps} link={link} noPrep={quest.noPrep} />

          <H className={q.head}>Rewards</H>
          <div className={q.rewards}>
            <span className={q.rewardsTitle}>Quest complete!</span>
            <span className={q.rewardsPoints}>
              {quest.points} {quest.points === 1 ? "Quest point" : "Quest points"}
            </span>
            {quest.rewards?.length ? (
              <ul className={q.rewardsList}>
                {quest.rewards.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            ) : null}
          </div>
          {opens.length ? (
            <p className={q.para}>
              Needed for:{" "}
              {opens.map((o, i) => (
                <span key={o.id}>
                  {i ? ", " : ""}
                  {a(questHref(o), o.name)}
                </span>
              ))}
            </p>
          ) : null}

          {quest.notes?.length ? (
            <>
              <H className={q.head}>Good to know</H>
              <ul className={q.plain}>
                {quest.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </>
          ) : null}

          {quest.sources?.length ? (
            <p className={q.dim}>
              Written from the quest’s own scripts:{" "}
              {quest.sources.map((src, i) => (
                <span key={src}>
                  {i ? ", " : ""}
                  {a(scriptLink(src), src.replace(/:\d+$/, "").split("/").pop()!)}
                </span>
              ))}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
