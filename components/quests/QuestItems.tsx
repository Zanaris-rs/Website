"use client";

import ItemIcon from "@/components/game/ItemIcon";
import { bestWayText } from "@/lib/items/best";
import { readCarried, writeCarried } from "@/lib/quests/progress";
import type { QuestItem } from "@/lib/quests/quests";

import q from "./Quests.module.css";
import { saveCarried, useStoredCarried } from "./useQuestProgress";

/** A stack's count as the inventory draws it: whole up to 99,999, then K, then M. */
function stackText(n: number): string {
  if (n < 100_000) return String(n);
  if (n < 10_000_000) return `${Math.floor(n / 1000)}K`;
  return `${Math.floor(n / 1_000_000)}M`;
}

/** Everyone has coins: a guide names how many, not where to get them. */
const COINS = 995;

/**
 * The items a quest needs, as a shopping list: each says the quickest way to
 * get it and links to every way; tick what you already carry and the rest is
 * what is left to get, and where. The ticks are kept in this browser, like
 * the walkthrough's, and every copy of the guide follows them.
 */
export default function QuestItems({ questId, items, link }: { questId: string; items: readonly QuestItem[]; link: string }) {
  const carried = readCarried(useStoredCarried(questId), items.map((i) => i.id));
  const left = items.filter((i) => !carried.has(i.id));
  const tick = (id: number, ticked: boolean) => saveCarried(questId, writeCarried(carried, id, ticked));

  return (
    <>
      <p className={q.carry} aria-live="polite">
        {carried.size === 0 ? (
          <span className={q.dim}>Tick what you already carry: the rest is your shopping list.</span>
        ) : left.length === 0 ? (
          <span>Everything is in your pack.</span>
        ) : (
          <span>
            {left.length} of {items.length} still to get
          </span>
        )}
        {carried.size ? (
          <button type="button" className={q.progressReset} onClick={() => saveCarried(questId, null)}>
            Clear
          </button>
        ) : null}
      </p>
      <ul className={q.items}>
        {items.map((item) => {
          const have = carried.has(item.id);
          const name = `${item.count > 1 ? `${item.count.toLocaleString("en-GB")} × ` : ""}${item.name}`;
          return (
            <li key={`${item.id}-${item.note ?? ""}`} className={have ? q.itemHave : undefined}>
              <label className={q.have} title={have ? "In your pack: untick to undo" : "Tick when you carry it"}>
                <input type="checkbox" checked={have} onChange={(e) => tick(item.id, e.target.checked)} aria-label={`Carrying ${item.name}`} />
                <span aria-hidden="true">{have ? "✓" : ""}</span>
              </label>
              <span className={q.slot} title={item.name}>
                <ItemIcon id={item.id} alt="" />
                {item.count > 1 ? <span className={q.stack}>{stackText(item.count)}</span> : null}
              </span>
              <span>
                <span className={q.itemName}>
                  {item.slug ? (
                    <a href={`/items/${item.slug}`} className={link} title="Every way to get it">
                      {name}
                    </a>
                  ) : (
                    name
                  )}
                </span>
                {item.note ? <span className={q.itemNote}>{item.note}</span> : null}
                {have ? null : item.get ? (
                  <span className={q.itemGet}>
                    <a href={item.get.href} className={link}>
                      {bestWayText(item.get)}
                    </a>
                  </span>
                ) : item.id !== COINS ? (
                  <span className={`${q.itemGet} ${q.dim}`}>No shop, monster or spot has it.</span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
