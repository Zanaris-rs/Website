"use client";

import { useState, type ReactNode } from "react";

import { nextStep, readProgress, writeProgress } from "@/lib/quests/progress";
import { spotHref, spotText, stepMapHref, type Step } from "@/lib/quests/quests";

import q from "./Quests.module.css";
import { saveProgress, useStoredProgress } from "./useQuestProgress";
import { useQuestText } from "./useQuestText";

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
            <li key={i} id={`step-${i + 1}`} className={`${q.step} ${isDone ? q.stepDone : ""} ${i === next && done.size ? q.stepNext : ""}`}>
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
              {step.warn ? (
                <p className={q.warn}>
                  <span className={q.warnMark} aria-hidden="true">
                    !
                  </span>
                  <span className={q.hidden}>Careful: </span>
                  {step.warn}
                </p>
              ) : null}
              <p className={q.stepText}>{clicks(step.text)}</p>
              {step.options?.length ? (
                <ol className={q.picks} aria-label="Pick, in order">
                  {step.options.map((o, j) => (
                    <li key={j}>{o}</li>
                  ))}
                </ol>
              ) : null}
              {step.after ? <p className={q.stepText}>{step.after}</p> : null}
              {step.talk ? <Dialogue questId={questId} index={i} lines={step.talk} options={step.options ?? []} /> : null}
              {step.list?.length ? (
                <ul className={q.plain}>
                  {step.list.map((item, j) => (
                    <li key={j}>{item}</li>
                  ))}
                </ul>
              ) : null}
              {step.at ? <span className={q.where}>{a(stepMapHref({ id: questId }, i + 1, step.at), `Show on map · ${step.who ? `${step.who}, ` : ""}${spotText(step.at)}`)}</span> : null}
              {step.places?.length ? (
                <span className={q.where}>
                  Show on map:{" "}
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

/**
 * "Right-click the Bookcase and choose Search", picked out: an action that is not the left-click
 * option is the one people miss.
 */
const RIGHT_CLICK = /(right-click\b.*?\bchoose [A-Z][\w'-]*(?: (?:in|on|at|up|down|through|to|from))?)/gi;
export function clicks(text: string): ReactNode {
  const parts = text.split(RIGHT_CLICK);
  if (parts.length === 1) return text;
  return parts.map((part, i) =>
    i % 2 ? (
      <strong key={i} className={q.click}>
        {part}
      </strong>
    ) : (
      part
    ),
  );
}

/** A pick and the line said for it, compared without case or punctuation. */
const loose = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * The step's whole conversation, folded away: most people only want the picks. It is fetched
 * the first time any step's is opened, with the rest of the quest's.
 */
function Dialogue({ questId, index, lines, options }: { questId: string; index: number; lines: number; options: readonly string[] }) {
  const [open, setOpen] = useState(false);
  const text = useQuestText(questId, open);
  const said = text?.steps[index] ?? null;
  const picked = new Set(options.map(loose));
  return (
    <details className={q.talk} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Full dialogue ({lines} {lines === 1 ? "line" : "lines"})</summary>
      {!open ? null : text === undefined ? (
        <p className={q.dim}>Loading…</p>
      ) : !said ? (
        <p className={q.dim}>The dialogue could not be loaded.</p>
      ) : (
        <div className={q.talkLines}>
          {said.map((line, j) =>
            // A pick the player then says in other words: the menu choice, then the line.
            line.by === "you" && picked.has(loose(line.say)) && said[j + 1]?.by === "you" ? (
              <p key={j} className={`${q.line} ${q.lineChoice}`}>
                <span className={q.lineBy}>You pick:</span> <mark className={q.linePick}>{line.say}</mark>
              </p>
            ) : line.by ? (
              <p key={j} className={line.by === "you" ? `${q.line} ${q.lineYou}` : q.line}>
                <span className={q.lineBy}>{line.by === "you" ? "You" : line.by}:</span>{" "}
                {line.by === "you" && picked.has(loose(line.say)) ? <mark className={q.linePick}>{line.say}</mark> : line.say}
              </p>
            ) : (
              <p key={j} className={`${q.line} ${q.lineBox}`}>
                {line.say}
              </p>
            ),
          )}
        </div>
      )}
    </details>
  );
}
