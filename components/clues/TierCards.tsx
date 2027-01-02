import ItemIcon from "@/components/game/ItemIcon";
import { TIERS, TIER_NAMES, cluesHref, kindsOf, rangeText } from "@/lib/clues/clues";

import c from "./Clues.module.css";

/**
 * The three tiers side by side: how long a trail runs, what it asks of you
 * and, in slots, the first things to pack. Each opens its tier's guide.
 */
export default function TierCards({ link }: { link: string }) {
  return (
    <div className={c.tiers}>
      {TIERS.map((t) => {
        const kit = t.groups.flatMap((g) => g.items).slice(0, 8);
        return (
          <div key={t.tier} className={c.tierCard}>
            <a href={cluesHref(t.tier)} className={`${link} ${c.tierName}`}>
              {TIER_NAMES[t.tier]} clues
            </a>
            <ul className={c.tierFacts}>
              <li>
                {t.count} clues, {rangeText(t.length)} to a trail
              </li>
              <li>
                {rangeText(t.rolls)} items a casket, rare 1/{t.rare} a roll
              </li>
              <li>{kindsOf(t.tier).map((k) => `${k.n} ${k.plural.toLowerCase()}`).join(", ")}</li>
            </ul>
            <div className={c.tierKit} aria-label="The first things to pack">
              {kit.map((item) => (
                <span key={item.id} className={c.rareSlot} title={item.name}>
                  <ItemIcon id={item.id} alt={item.name} />
                </span>
              ))}
            </div>
            <a href={cluesHref(t.tier)} className={link}>
              Load-out and every clue
            </a>
          </div>
        );
      })}
    </div>
  );
}
