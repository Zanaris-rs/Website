"use client";

import { useEffect, useState } from "react";

import { questTextUrl, type QuestText } from "@/lib/quests/quests";

/**
 * A quest's dialogue and story, fetched once a page the first time something
 * asks for it (the guide's "Full dialogue", the pane's story). They are too
 * big to ship with every guide, so they sit in `public/quest-text/<id>.json`.
 */
const cache = new Map<string, Promise<QuestText | null>>();

export function loadQuestText(id: string): Promise<QuestText | null> {
  let hit = cache.get(id);
  if (!hit) {
    hit = fetch(questTextUrl(id))
      .then((r) => (r.ok ? (r.json() as Promise<QuestText>) : null))
      .catch(() => null);
    hit.then((t) => {
      if (!t) cache.delete(id);
    });
    cache.set(id, hit);
  }
  return hit;
}

/** `undefined` while loading (or not asked for yet), `null` when it could not be had. */
export function useQuestText(id: string, wanted = true): QuestText | null | undefined {
  const [text, setText] = useState<{ id: string; text: QuestText | null } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    loadQuestText(id).then((t) => {
      if (live) setText({ id, text: t });
    });
    return () => {
      live = false;
    };
  }, [id, wanted]);
  return text?.id === id ? text.text : undefined;
}
