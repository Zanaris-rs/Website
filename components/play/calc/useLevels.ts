import { useCallback, useEffect, useState } from "react";

import type { CombatStat, Stats } from "@/lib/calc/levels";
import { COMBAT_STATS } from "@/lib/calc/levels";
import { SKILLS, type SkillKey } from "@/lib/calc/query";
import type { PlayerResponse } from "@/lib/hiscores/api";
import type { PlayAccount } from "@/lib/play/account";

type Skills = PlayerResponse["skills"];
type Read = { kind: "found"; skills: Skills } | { kind: "none" } | { kind: "failed" };

/** Two panes on the same player ask once; a minute later they ask again. */
const FRESH = 60_000;
const reads = new Map<string, { at: number; read: Promise<Read> }>();

async function fetchLevels(name: string, again: boolean): Promise<Read> {
  try {
    const response = await fetch(`/api/hiscores/player/${encodeURIComponent(name)}?profile=main`, { cache: again ? "reload" : "default" });
    if (response.status === 404 || response.status === 400) return { kind: "none" };
    if (!response.ok) return { kind: "failed" };
    return { kind: "found", skills: ((await response.json()) as PlayerResponse).skills };
  } catch {
    return { kind: "failed" };
  }
}

function levelsOf(name: string, again: boolean): Promise<Read> {
  const had = reads.get(name);
  if (had && !again && Date.now() - had.at < FRESH) return had.read;
  const read = fetchLevels(name, again);
  reads.set(name, { at: Date.now(), read });
  void read.then((r) => r.kind === "failed" && reads.get(name)?.read === read && reads.delete(name));
  return read;
}

const stored = (name: string) => name.trim().toLowerCase().replaceAll(" ", "_");

export type Levels = {
  /** Whose they are, in stored form; null when nobody is signed in and nobody was named. */
  who: string | null;
  /** They are the signed-in player's own. */
  own: boolean;
  state: "nobody" | "looking" | Read["kind"];
  xp: (skill: SkillKey) => number | null;
  /** Null until they are known. A skill too low for the hiscores is taken as its first level. */
  level: ((skill: SkillKey) => number) | null;
  stats: Stats | null;
  /** Reads them again. */
  again: () => void;
};

/**
 * Whose levels a tool works from: the player its address names, or else the
 * one who is signed in, read as soon as there is one. Logging in, or
 * reloading, is all it takes.
 */
export function useLevels(account: PlayAccount | null, named: string): Levels {
  const mine = account?.username ?? null;
  const who = named ? stored(named) : mine;
  const [tries, setTries] = useState(0);
  const [got, setGot] = useState<{ who: string; read: Read } | null>(null);

  useEffect(() => {
    if (who === null) return;
    let live = true;
    void levelsOf(who, tries > 0).then((read) => live && setGot({ who, read }));
    return () => {
      live = false;
    };
  }, [who, tries]);

  const again = useCallback(() => setTries((n) => n + 1), []);
  const read = who !== null && got?.who === who ? got.read : null;
  // Off the hiscores altogether is a new player, when it is your own name.
  const skills = read?.kind === "found" ? read.skills : read?.kind === "none" && who === mine ? [] : null;
  const row = (skill: SkillKey) => skills?.find((k) => k.category === SKILLS.find(([key]) => key === skill)![2]);
  const level = skills === null ? null : (skill: SkillKey) => Math.min(99, Math.max(skill === "hitpoints" ? 10 : 1, row(skill)?.level ?? 1));
  return {
    who,
    own: who !== null && who === mine,
    state: who === null ? "nobody" : (read?.kind ?? "looking"),
    xp: (skill) => row(skill)?.xp ?? null,
    level,
    stats: level === null ? null : (Object.fromEntries(COMBAT_STATS.map((stat) => [stat, level(stat)])) as Record<CombatStat, number>),
    again,
  };
}
