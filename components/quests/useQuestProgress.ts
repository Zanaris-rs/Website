"use client";

import { useSyncExternalStore } from "react";

import { itemsKey, progressKey, readProgress } from "@/lib/quests/progress";

/** Told when this page ticks a step; another tab's ticks arrive as `storage`. */
export const PROGRESS_CHANGED = "zanaris:quest-steps";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(PROGRESS_CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(PROGRESS_CHANGED, onChange);
  };
}

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function useStored(key: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => stored(key),
    () => null,
  );
}

/** What is stored for a quest's ticks: null on the server and before any tick. */
export function useStoredProgress(questId: string): string | null {
  return useStored(progressKey(questId));
}

/** What is stored for the items of a quest you carry: null on the server and before any tick. */
export function useStoredCarried(questId: string): string | null {
  return useStored(itemsKey(questId));
}

/** How many of a quest's steps are ticked. */
export function useQuestProgress(questId: string, stepCount: number): number {
  return readProgress(useStoredProgress(questId), stepCount).size;
}

function save(key: string, value: string | null) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Storage refused (private mode): the tick just does not stick.
  }
  window.dispatchEvent(new Event(PROGRESS_CHANGED));
}

/** Stores a quest's ticks (null clears them) and tells every copy of the guide. */
export function saveProgress(questId: string, value: string | null) {
  save(progressKey(questId), value);
}

/** Stores which of a quest's items you carry (null clears them) and tells every copy of the guide. */
export function saveCarried(questId: string, value: string | null) {
  save(itemsKey(questId), value);
}
