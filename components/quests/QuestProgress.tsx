"use client";

import q from "./Quests.module.css";
import { useQuestProgress } from "./useQuestProgress";

/**
 * How far through a quest you are, from the guide's checklist: at the top of
 * the guide in place of the step count, and beside the quest in the list.
 */
export function ProgressTerm({ questId, steps }: { questId: string; steps: number }) {
  const done = useQuestProgress(questId, steps);
  return (
    <span>
      <span className={q.termValue}>{done ? `${done}/${steps}` : steps}</span>
      <span className={q.termLabel}>{done === steps ? "steps, all done" : done ? "steps done" : "steps"}</span>
    </span>
  );
}

export function ProgressTag({ questId, steps }: { questId: string; steps: number }) {
  const done = useQuestProgress(questId, steps);
  if (!done || !steps) return null;
  return (
    <span className={`${q.progressTag} ${done === steps ? q.progressTagDone : ""}`} title={`${done} of ${steps} steps ticked in the guide`}>
      {done === steps ? "✓ all steps" : `${done}/${steps}`}
    </span>
  );
}
