import { useEffect, useMemo, useState } from "react";

import type { MapQuery, Spot } from "@/lib/map/areas";
import type { Options, Route } from "@/lib/nav/route";
import type { Answer, Ask } from "@/lib/nav/worker";

/** `nowhere`'s `leg` is the first stop with no way on from it. */
export type RouteState = { kind: "none" } | { kind: "looking" } | { kind: "failed" } | { kind: "nowhere"; leg: number } | { kind: "found"; routes: readonly Route[] };

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, (answer: Answer) => void>();

function ask(question: Omit<Ask, "id">): Promise<Answer> {
  if (worker === null) {
    worker = new Worker(new URL("../../../lib/nav/worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<Answer>) => {
      waiting.get(event.data.id)?.(event.data);
      waiting.delete(event.data.id);
    };
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
      for (const [id, tell] of waiting) tell({ id, route: null, error: "stopped" });
      waiting.clear();
    };
  }
  const id = nextId++;
  const answer = new Promise<Answer>((done) => waiting.set(id, done));
  worker.postMessage({ id, ...question } satisfies Ask);
  return answer;
}

/** Legs already worked out, so one more stop asks only for the way to it. */
const known = new Map<string, Promise<Answer>>();
const KEEP = 200;

function legOf(from: Spot, to: Spot, options: Options): Promise<Answer> {
  const key = JSON.stringify([from, to, options]);
  const had = known.get(key);
  if (had) return had;
  const answer = ask({ from, to, options });
  if (known.size >= KEEP) known.delete(known.keys().next().value!);
  known.set(key, answer);
  void answer.then((got) => got.error && known.delete(key));
  return answer;
}

/** The way from each of the address's stops to the next, worked out off the page's thread. */
export function useRoute(query: MapQuery, levels: Options["levels"], tries: number): RouteState {
  const question = useMemo(() => {
    if (query.stops.length < 2) return null;
    const options: Options = {
      run: !query.off.includes("run"),
      members: !query.off.includes("members"),
      spells: !query.off.includes("spells"),
      jewellery: !query.off.includes("jewellery"),
      levels: query.off.includes("levels") ? {} : levels,
      avoid: [...query.avoid],
    };
    return JSON.stringify({ stops: query.stops, options });
  }, [query, levels]);
  const key = question === null ? null : `${tries} ${question}`;
  const [answer, setAnswer] = useState<{ key: string; state: RouteState } | null>(null);

  useEffect(() => {
    if (key === null || question === null) return;
    let live = true;
    const { stops, options } = JSON.parse(question) as { stops: Spot[]; options: Options };
    void Promise.all(stops.slice(1).map((to, i) => legOf(stops[i], to, options))).then((answers) => {
      if (!live) return;
      const leg = answers.findIndex((a) => !a.route);
      const routes = answers.flatMap((a) => a.route ?? []);
      setAnswer({ key, state: answers.some((a) => a.error) ? { kind: "failed" } : leg >= 0 ? { kind: "nowhere", leg } : { kind: "found", routes } });
    });
    return () => {
      live = false;
    };
  }, [key, question]);

  if (key === null) return { kind: "none" };
  return answer?.key === key ? answer.state : { kind: "looking" };
}
