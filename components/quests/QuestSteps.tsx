"use client";

import { nextStep, readProgress, writeProgress } from "@/lib/quests/progress";
import { spotHref, spotText, type Step } from "@/lib/quests/quests";

import q from "./Quests.module.css";
import { saveProgress, useStoredProgress } from "./useQuestProgress";

/**
 * The walkthrough as a checklist: tick each step as you do it and the guide
 * remembers, in this browser, where you are. Every copy of the guide on the
 * page (the pane and a site page, two panes) follows the same ticks.
 */
export default function QuestSteps({ questId, steps, link }: { questId: string; steps: readonly Step[]; link: string }) {
  const raw = useStoredProgress(questId);
  const done = readProgress(raw, steps.length);
  const next = nextStep(done, steps.length);

  const tick = (i: number, ticked: boolean) => saveProgress(questId, writeProgress(done, i, ticked));

  const a = (href: string, text: string) => (
    <a href={href} className={link}>
      {text}
    </a>
  );

  return (
    <>
      <div className={q.progress} aria-live="polite">
        <span className={q.progressBar} aria-hidden="true">
          <span style={{ width: `${(done.size / Math.max(1, steps.length)) * 100}%` }} />
        </span>
        <span>{done.size === steps.length ? "All steps done" : `${done.size} of ${steps.length} steps done`}</span>
        {done.size ? (
          <button
            type="button"
            className={q.progressReset}
            onClick={() => saveProgress(questId, null)}
          >
            Start again
          </button>
        ) : null}
      </div>
      <ol className={q.steps}>
        {steps.map((step, i) => {
          const isDone = done.has(i);
          return (
            <li key={i} className={`${q.step} ${isDone ? q.stepDone : ""} ${i === next && done.size ? q.stepNext : ""}`}>
              <label className={q.stepCheck} title={isDone ? "Done: untick to undo" : "Tick when done"}>
                <input type="checkbox" checked={isDone} onChange={(e) => tick(i, e.target.checked)} aria-label={`Step ${i + 1} done: ${step.title}`} />
                <span aria-hidden="true">{isDone ? "✓" : i + 1}</span>
              </label>
              {step.shot ? (
                <a className={q.stepShot} href={`/img/quests/${step.shot}`} target="_blank" rel="noreferrer" title="Open the picture at full size">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a game capture at its own pixels */}
                  <img src={`/img/quests/${step.shot}`} alt={step.shotAlt ?? ""} width={512} height={334} loading="lazy" />
                </a>
              ) : null}
              <span className={q.stepTitle}>
                {step.title}
                {i === next && done.size ? <span className={q.nextTag}>Next</span> : null}
              </span>
              <p className={q.stepText}>{step.text}</p>
              {step.list?.length ? (
                <ul className={q.plain}>
                  {step.list.map((item, j) => (
                    <li key={j}>{item}</li>
                  ))}
                </ul>
              ) : null}
              {step.at ? <span className={q.where}>{a(spotHref(step.at), step.who ? `${step.who}, ${spotText(step.at)}` : `On the map, ${spotText(step.at)}`)}</span> : null}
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
          );
        })}
      </ol>
    </>
  );
}
