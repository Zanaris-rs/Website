import ItemIcon from "@/components/game/ItemIcon";
import q from "@/components/quests/Quests.module.css";
import { SEXTANT_STEPS, TELEPORTS, TIER_NAMES, chanceText, clueMapHref, rangeText, runSeconds, type Tier } from "@/lib/clues/clues";

import c from "./Clues.module.css";

/** A stack's count as the inventory draws it. */
function stackText(n: number): string {
  return n < 100_000 ? String(n) : `${Math.floor(n / 1000)}K`;
}

/** The weights the run table shows: nothing, the boots' worth, then a kit at a time. */
const WEIGHTS = [0, 10, 20, 30, 45, 64];

/**
 * One tier's guide: the trail at a glance, the load-out to take (each item
 * in an inventory slot), tips, the run table, the sextant kit for the tiers
 * that need it, the monsters that drop the clue and the casket's rare
 * rewards. Drawn the same on `/clues/<tier>` and in the Clues pane.
 */
export default function TierGuide({ tier, link, heading = "h3" }: { tier: Tier; link: string; heading?: "h2" | "h3" | "h4" }) {
  const H = heading;
  const a = (href: string, text: string) => (
    <a href={href} className={link}>
      {text}
    </a>
  );
  const droppers = [...tier.droppers].sort((x, y) => y.n / y.d - x.n / x.d || x.level - y.level);
  const seen = new Set<string>();
  const shown = droppers.filter((d) => (seen.has(d.name) ? false : (seen.add(d.name), true)));
  const sextant = tier.groups.some((g) => g.items.some((i) => i.name === "Sextant"));

  return (
    <div className={c.guide}>
      <div className={q.terms}>
        <span>
          <span className={q.termValue}>{tier.count}</span>
          <span className={q.termLabel}>different clues</span>
        </span>
        <span>
          <span className={q.termValue}>{rangeText(tier.length)}</span>
          <span className={q.termLabel}>clues a trail</span>
        </span>
        <span>
          <span className={q.termValue}>{rangeText(tier.rolls)}</span>
          <span className={q.termLabel}>items a casket</span>
        </span>
        <span>
          <span className={q.termValue}>1/{tier.rare}</span>
          <span className={q.termLabel}>rolls rare</span>
        </span>
      </div>

      <p className={q.summary}>{tier.summary}</p>

      <H className={q.head}>What to take</H>
      {tier.groups.map((g) => (
        <div key={g.title}>
          <p className={q.para}>
            <b>{g.title}</b>
            {g.note ? <span className={c.dim}> — {g.note}</span> : null}
          </p>
          <ul className={`${q.items} ${c.kit}`}>
            {g.items.map((item) => (
              <li key={`${g.title}-${item.id}`}>
                <span className={q.slot}>
                  <ItemIcon id={item.id} alt="" />
                  {item.count > 1 ? <span className={q.stack}>{stackText(item.count)}</span> : null}
                </span>
                <span>
                  <span className={q.itemName}>{item.name}</span>
                  {item.note ? <span className={q.itemNote}>{item.note}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}

      <H className={q.head}>Tips</H>
      <ul className={q.plain}>
        {tier.tips.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>

      <H className={q.head}>Nearest teleports</H>
      <p className={q.para}>How many of the {tier.count} {TIER_NAMES[tier.tier].toLowerCase()} clues each way is the nearest to, of the ways anyone can use:</p>
      <ul className={q.plain}>
        {tier.bestTeleports.slice(0, 8).map((b) => {
          const t = TELEPORTS.get(b.id);
          return t ? (
            <li key={b.id}>
              {t.name}
              {t.level ? <span className={c.dim}> (Magic {t.level})</span> : null}: <b>{b.n}</b>
            </li>
          ) : null;
        })}
      </ul>

      <H className={q.head}>Weight and running</H>
      <p className={q.para}>
        Every tick you run costs energy, and more the heavier you are, up to 64 kg. Weight below nothing does not help, so boots of lightness only pay while you
        carry something. Standing or walking gives it back.
      </p>
      <table className={c.runTable}>
        <thead>
          <tr>
            <th scope="col">Carrying</th>
            {WEIGHTS.map((w) => (
              <th key={w} scope="col">
                {w} kg
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">A full run lasts</th>
            {WEIGHTS.map((w) => (
              <td key={w}>{Math.round(runSeconds(w))} s</td>
            ))}
          </tr>
        </tbody>
      </table>

      {sextant ? (
        <>
          <H className={q.head}>Getting the sextant, watch and chart</H>
          <ol className={c.steps}>
            {SEXTANT_STEPS.map((s, i) => (
              <li key={i}>
                {s.text} {a(clueMapHref(s.at), "Map")}
              </li>
            ))}
          </ol>
        </>
      ) : null}

      <H className={q.head}>Where to get one</H>
      <p className={q.para}>
        {shown.length} kinds of monster drop a {TIER_NAMES[tier.tier].toLowerCase()} clue, most likely first:
      </p>
      <ul className={c.droppers}>
        {shown.map((d) => (
          <li key={d.id}>
            {a(`/drops/${d.id}`, d.name)} <span className={c.dim}>level {d.level}</span> {chanceText(d.n, d.d)}
          </li>
        ))}
      </ul>

      <H className={q.head}>Rare rewards</H>
      <p className={q.para}>
        A casket rolls {rangeText(tier.rolls)} times; each roll is rare one time in {tier.rare}, and a rare roll is one of these:
      </p>
      <div className={c.rare}>
        {tier.rareItems.map((item, i) => (
          <span key={`${item.id}-${i}`} className={c.rareSlot} title={item.name}>
            <ItemIcon id={item.id} alt={item.name} />
          </span>
        ))}
      </div>
    </div>
  );
}
