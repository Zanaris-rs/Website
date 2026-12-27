import { loadGraph, type Graph, type Tile } from "./graph";
import { findRoute, type Options, type Route } from "./route";

/** One question at a time, off the page's thread: a long route looks at a million tiles. */
export type Ask = { id: number; from: Tile; to: Tile; options: Options };
export type Answer = { id: number; route: Route | null; error?: string };

let graph: Promise<Graph> | null = null;

self.onmessage = async (event: MessageEvent<Ask>) => {
  const { id, from, to, options } = event.data;
  try {
    graph ??= loadGraph();
    const answer: Answer = { id, route: findRoute(await graph, from, to, options) };
    self.postMessage(answer);
  } catch (error) {
    // The next question tries the download again.
    graph = null;
    self.postMessage({ id, route: null, error: error instanceof Error ? error.message : "unknown" } satisfies Answer);
  }
};
