import ItemIcon from "@/components/game/ItemIcon";
import SkillIcon from "@/components/game/SkillIcon";
import { chainOf, questById, questHref, scriptLink, skillName, skillStat, spotHref, spotText, unlocks, type Quest } from "@/lib/quests/quests";

import q from "./Quests.module.css";

/**
 * One quest's guide, top to bottom: what it is, where it starts, what it asks
 * for, the steps, and what it gives. Drawn the same on `/quests/<id>` and in
 * the Quests pane; each passes its own link class, and the pane's link
 * handler picks the links up as it does everywhere else.
 */
export default function QuestGuide({ quest, link, heading = "h3" }: { quest: Quest; link: string; heading?: "h2" | "h3" | "h4" }) {
  const H = heading;
  const steps = quest.steps ?? [];
  const chain = chainOf(quest.id);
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
        {steps.length ? (
          <span>
            <span className={q.termValue}>{steps.length}</span>
            <span className={q.termLabel}>steps</span>
          </span>
        ) : null}
      </div>

      {!quest.summary ? (
        <p className={q.soon}>The guide to this quest is still being written.</p>
      ) : (
        <>
          <p className={q.summary}>{quest.summary}</p>

          <H className={q.head}>Starting out</H>
          <p className={q.para}>
            {quest.start?.text}
            {quest.start?.at ? (
              <>
                {" "}
                <span className={q.where}>({a(spotHref(quest.start.at), `on the map, ${spotText(quest.start.at)}`)})</span>
              </>
            ) : null}
          </p>

          {quest.start?.shot ? (
            // eslint-disable-next-line @next/next/no-img-element -- a game capture at its own pixels
            <img className={q.shot} src={`/img/quests/${quest.start.shot}`} alt={`Where ${quest.name} starts, seen in the game`} width={512} height={334} loading="lazy" />
          ) : null}

          <H className={q.head}>Requirements</H>
          {!quest.skills?.length && !quest.quests?.length && !quest.other?.length ? <p className={q.para}>None: anyone can do it.</p> : null}
          {quest.skills?.length ? (
            <ul className={q.needs}>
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

          {quest.items?.length ? (
            <>
              <H className={q.head}>Items to bring</H>
              <ul className={q.needs}>
                {quest.items.map((item) => (
                  <li key={`${item.id}-${item.note ?? ""}`}>
                    <ItemIcon id={item.id} size={24} alt="" />
                    <span>
                      {item.count > 1 ? <span className={q.count}>{item.count} × </span> : null}
                      {item.name}
                      {item.note ? <span className={q.dim}> · {item.note}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          {quest.recommended?.length ? (
            <>
              <H className={q.head}>Worth having</H>
              <ul className={q.plain}>
                {quest.recommended.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </>
          ) : null}

          {quest.enemies?.length ? (
            <>
              <H className={q.head}>What you will fight</H>
              <ul className={q.plain}>
                {quest.enemies.map((e, i) => (
                  <li key={i}>
                    {e.calc ? a(`/drops/${e.calc}`, e.name) : e.name}
                    {e.level ? ` (level ${e.level})` : ""}
                    {e.note ? <span className={q.dim}> · {e.note}</span> : null}
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          <H className={q.head}>The quest, step by step</H>
          <ol className={q.steps}>
            {steps.map((step, i) => (
              <li key={i} className={q.step}>
                <span className={q.stepTitle}>{step.title}</span>
                <p className={q.stepText}>{step.text}</p>
                {step.list?.length ? (
                  <ul className={q.plain}>
                    {step.list.map((item, j) => (
                      <li key={j}>{item}</li>
                    ))}
                  </ul>
                ) : null}
                {step.shot ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a game capture at its own pixels
                  <img className={q.shot} src={`/img/quests/${step.shot}`} alt={step.shotAlt ?? ""} loading="lazy" />
                ) : null}
                {step.at ? (
                  <span className={q.where}>
                    {a(spotHref(step.at), step.who ? `${step.who}, ${spotText(step.at)}` : `On the map, ${spotText(step.at)}`)}
                  </span>
                ) : null}
                {step.places?.length ? (
                  <span className={q.where}>
                    {step.places.map((p, j) => (
                      <span key={j}>
                        {j ? " · " : ""}
                        {a(spotHref(p.at), `${p.label}, ${spotText(p.at)}`)}
                      </span>
                    ))}
                  </span>
                ) : null}
                {step.anywhere ? <span className={`${q.where} ${q.dim}`}>Anywhere: done from your pack.</span> : null}
              </li>
            ))}
          </ol>

          <H className={q.head}>Rewards</H>
          <ul className={q.plain}>
            <li className={q.reward}>
              {quest.points} {quest.points === 1 ? "Quest point" : "Quest points"}
            </li>
            {(quest.rewards ?? []).map((r) => (
              <li key={r} className={q.reward}>
                {r}
              </li>
            ))}
          </ul>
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
