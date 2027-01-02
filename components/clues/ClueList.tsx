import { KINDS, type Clue } from "@/lib/clues/clues";

import ClueCard from "./ClueCard";
import c from "./Clues.module.css";

/**
 * Clue cards: grouped under a heading for each kind, as a tier's page lists
 * them, or in one run (a search), with each card saying its tier.
 */
export default function ClueList({ clues, link, grouped = true, heading = "h3" }: { clues: readonly Clue[]; link: string; grouped?: boolean; heading?: "h2" | "h3" | "h4" }) {
  const H = heading;
  if (!grouped) return clues.map((clue) => <ClueCard key={clue.id} clue={clue} link={link} tierTag />);
  return KINDS.map((k) => {
    const these = clues.filter((clue) => clue.kind === k.kind);
    if (!these.length) return null;
    return (
      <section key={k.kind} id={`kind-${k.kind}`}>
        <H className={c.kindHead}>
          {k.plural} <span className={c.dim}>({these.length})</span>
        </H>
        {these.map((clue) => (
          <ClueCard key={clue.id} clue={clue} link={link} />
        ))}
      </section>
    );
  });
}
