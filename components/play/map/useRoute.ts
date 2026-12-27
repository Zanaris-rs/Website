import { useEffect, useMemo, useState } from "react";

import type { MapQuery } from "@/lib/map/areas";
import type { Options, Route } from "@/lib/nav/route";
import type { Answer, Ask } from "@/lib/nav/worker";

export type RouteState = { kind: "none" } | { kind: "looking" } | { kind: "failed" } | { kind: "nowhere" } | { kind: "found"; route: Route };

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, (answer: Answer) => void>();

function ask(question: Omit<Ask, "id">, done: (answer: Answer) => void): () => void {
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
  waiting.set(id, done);
  worker.postMessage({ id, ...question } satisfies Ask);
  return () => waiting.delete(id);
}

/** The route the address asks for, worked out off the page's thread. */
export function useRoute(query: MapQuery, levels: Options["levels"], tries: number): RouteState {
  const question = useMemo(
    () =>
      query.from && query.to
        ? JSON.stringify({
            from: query.from,
            to: query.to,
            options: {
              run: !query.off.includes("run"),
              members: !query.off.includes("members"),
              spells: !query.off.includes("spells"),
              jewellery: !query.off.includes("jewellery"),
              levels,
              avoid: query.avoid,
            },
          })
        : null,
    [query, levels],
  );
  const key = question === null ? null : `${tries} ${question}`;
  const [answer, setAnswer] = useState<{ key: string; state: RouteState } | null>(null);

  useEffect(() => {
    if (key === null || question === null) return;
    return ask(JSON.parse(question) as Omit<Ask, "id">, ({ route, error }) =>
      setAnswer({ key, state: error ? { kind: "failed" } : route ? { kind: "found", route } : { kind: "nowhere" } }),
    );
  }, [key, question]);

  if (key === null) return { kind: "none" };
  return answer?.key === key ? answer.state : { kind: "looking" };
}
