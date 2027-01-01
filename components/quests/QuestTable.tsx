import { needsText, questHref, type Quest } from "@/lib/quests/quests";

import { ProgressTag } from "./QuestProgress";
import q from "./Quests.module.css";

/**
 * Quests in rows: name, what they ask for, quest points. Used by `/quests`
 * and the Quests pane, each with its own table look.
 */
export default function QuestTable({ quests, link, table, caption }: { quests: readonly Quest[]; link: string; table: string; caption: string }) {
  if (quests.length === 0) return null;
  const points = quests.reduce((sum, quest) => sum + quest.points, 0);
  return (
    <table className={`${table} ${q.list}`}>
      <thead>
        <tr>
          <th>
            {caption} <span className={q.dim}>· {quests.length}</span>
          </th>
          <th>Needs</th>
          <th className={q.points} title={`${points} quest points between them`}>
            QP
          </th>
        </tr>
      </thead>
      <tbody>
        {quests.map((quest) => (
          <tr key={quest.id}>
            <td>
              <a href={questHref(quest)} className={link}>
                {quest.name}
              </a>
              {quest.summary ? null : <span className={q.soon}> · guide to come</span>}
              {quest.steps?.length ? <ProgressTag questId={quest.id} steps={quest.steps.length} /> : null}
            </td>
            <td className={q.dim}>{needsText(quest) || "–"}</td>
            <td className={q.points}>{quest.points}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
