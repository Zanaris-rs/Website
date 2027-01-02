/**
 * Where the npcs no map file places turn up, read from the content's own
 * scripts (`scripts/update-npcs.mts` feeds it the `.rs2` files).
 *
 * A script brings an npc into the world in one of three ways:
 *
 * - `npc_add(0_54_153_50_42, skeleton_hellhound, …)`: at a square written
 *   in the script (level_mx_mz_lx_lz).
 * - `npc_add(coord, …)` or `npc_add(map_findsquare(coord, …), …)`: beside
 *   whoever the script runs for, so where the npc or loc that started it
 *   stands.
 * - `npc_changetype(canafis_stranger, …)`: the npc the script runs for
 *   becomes this one, where it stands; a config's
 *   `param=next_npc_type,shade_level1` does the same.
 *
 * Who a script runs for is its trigger's subject (`[opnpc1,ghast]`,
 * `[ai_queue3,ghast]`, `[oploc1,door]`), or, for a label, proc, queue or
 * timer, whoever runs for each script that calls it (`@label`, `~proc`,
 * `gosub(proc)`, `queue(name, …)`, `settimer(name, …)`). A script only a
 * player's own action reaches (an item dropped anywhere, a timer that fires
 * wherever they are) places nothing: it could be anywhere.
 *
 * Pure: the caller reads the files.
 */

export type Spot = readonly [number, number, number];

/** How an npc comes to be somewhere: spawned by a script, or another npc changing into it. */
export type How = "spawns" | "changes";

export type Turned = { at: Spot[]; how: How; from?: string };

type Subject = { kind: "npc" | "loc"; name: string };

type Script = {
  trigger: string;
  subject: string;
  /** What it calls, as `kind:name` (`label:x`, `proc:x`, `queue:x`, `timer:x`). */
  calls: string[];
  /** `sure` when the npc changing is surely the one the script runs for. */
  changes: { name: string; sure: boolean }[];
  adds: { name: string; at: Spot | null }[];
};

/** A loc on more squares than this is too common to say where a script beside it happened. */
const MAX_LOC_SPOTS = 8;

const NPC_TRIGGER = /^(?:(?:op|ap)npc[1-5u]?|ai_\w+)$/;
const LOC_TRIGGER = /^(?:op|ap)loc[1-5u]?$/;
const CALLABLE: Record<string, string> = { label: "label", proc: "proc", queue: "queue", longqueue: "queue", weakqueue: "queue", strongqueue: "queue", timer: "timer", softtimer: "timer" };

/** `0_54_153_50_42` as a square. */
export function readCoord(text: string): Spot | null {
  const m = text.trim().match(/^(\d)_(\d+)_(\d+)_(\d+)_(\d+)$/);
  return m ? [Number(m[2]) * 64 + Number(m[4]), Number(m[3]) * 64 + Number(m[5]), Number(m[1])] : null;
}

/** Each script of a `.rs2` file, with what it calls, changes into and adds. */
export function readScripts(text: string): Script[] {
  const scripts: Script[] = [];
  let at: Script | null = null;
  // Once a script adds or finds another npc, that one is the npc it acts on: a change after it may not be its subject's.
  let switched = false;
  for (const raw of text.split("\n")) {
    // Strings and comments hold words that only look like calls: "@dbl@".
    const line = raw.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/\/\/.*$/, "");
    const head = line.match(/^\[(\w+),([^\]\s]+)\]/);
    if (head) {
      at = { trigger: head[1], subject: head[2], calls: [], changes: [], adds: [] };
      scripts.push(at);
      switched = false;
    }
    if (!at) continue;
    const body = head ? line.slice(head[0].length) : line;
    for (const m of body.matchAll(/@([a-z]\w*)/g)) at.calls.push(`label:${m[1]}`);
    for (const m of body.matchAll(/~([a-z]\w*)/g)) at.calls.push(`proc:${m[1]}`);
    for (const m of body.matchAll(/\bgosub\(([a-z]\w*)\)/g)) at.calls.push(`proc:${m[1]}`);
    for (const m of body.matchAll(/\b(?:long|weak|strong)?queue\(([a-z]\w*)/g)) at.calls.push(`queue:${m[1]}`);
    for (const m of body.matchAll(/\bsettimer\(([a-z]\w*)/g)) at.calls.push(`timer:${m[1]}`);
    for (const m of body.matchAll(/(\.?)npc_changetype\(([a-z]\w*)/g)) at.changes.push({ name: m[2], sure: !switched && m[1] === "" });
    for (const m of body.matchAll(/\bnpc_add\(((?:[^(),]|\([^()]*\))+),\s*([a-z]\w*)/g)) at.adds.push({ name: m[2], at: readCoord(m[1]) });
    if (/\bnpc_(?:add|find\w*|huntnext)\(/.test(body)) switched = true;
  }
  return scripts;
}

/**
 * Where each npc `wanted` says yes to turns up, for those the scripts place
 * anywhere. `stands` gives where the map files place an npc or loc; `next`
 * the config's `next_npc_type` pairs, [from, to]; `named` an npc's name, for
 * saying who changes into it.
 */
export function scriptSpawns(
  files: readonly string[],
  stands: (kind: "npc" | "loc", name: string) => readonly Spot[],
  next: readonly (readonly [string, string])[],
  wanted: (name: string) => boolean,
  named: (name: string) => string | null = () => null,
): Map<string, Turned> {
  const scripts = files.flatMap(readScripts);

  // Who each callable script runs for, from whoever calls it, until nothing new turns up.
  const callers = new Map<string, Script[]>();
  for (const s of scripts) for (const call of s.calls) callers.set(call, [...(callers.get(call) ?? []), s]);
  const runsFor = new Map<Script, Subject[]>();
  const direct = (s: Script): Subject[] =>
    s.subject.startsWith("_") ? [] : NPC_TRIGGER.test(s.trigger) ? [{ kind: "npc", name: s.subject }] : LOC_TRIGGER.test(s.trigger) ? [{ kind: "loc", name: s.subject }] : [];
  for (const s of scripts) runsFor.set(s, direct(s));
  for (let changed = true; changed; ) {
    changed = false;
    for (const s of scripts) {
      const kind = CALLABLE[s.trigger];
      if (!kind) continue;
      const have = runsFor.get(s)!;
      for (const caller of callers.get(`${kind}:${s.subject}`) ?? []) {
        for (const who of runsFor.get(caller)!) {
          if (!have.some((h) => h.kind === who.kind && h.name === who.name)) {
            have.push(who);
            changed = true;
          }
        }
      }
    }
  }

  // Every way each npc comes about.
  type Way = { how: How; subject?: Subject; at?: Spot; sure?: boolean };
  const ways = new Map<string, Way[]>();
  const add = (name: string, way: Way) => ways.set(name, [...(ways.get(name) ?? []), way]);
  for (const s of scripts) {
    const who = runsFor.get(s)!;
    for (const { name, sure } of s.changes) for (const subject of who) if (subject.name !== name) add(name, { how: "changes", subject, sure });
    for (const { name, at } of s.adds) {
      if (at) add(name, { how: "spawns", at });
      else for (const subject of who) add(name, { how: "spawns", subject });
    }
  }
  for (const [from, to] of next) add(to, { how: "changes", subject: { kind: "npc", name: from }, sure: true });

  const found = new Map<string, Turned | null>();
  const key = (s: Spot) => s.join(",");
  const where = (name: string, seen: Set<string>): Turned | null => {
    if (found.has(name)) return found.get(name)!;
    if (seen.has(name)) return null;
    seen.add(name);
    const at = new Map<string, Spot>();
    let how: How | null = null;
    let from: string | undefined;
    for (const way of ways.get(name) ?? []) {
      let spots: readonly Spot[] = [];
      if (way.at) spots = [way.at];
      else if (way.subject?.kind === "loc") {
        const locs = stands("loc", way.subject.name);
        spots = locs.length <= MAX_LOC_SPOTS ? locs : [];
      } else if (way.subject) {
        const placed = stands("npc", way.subject.name);
        spots = placed.length ? placed : (where(way.subject.name, seen)?.at ?? []);
      }
      if (spots.length === 0) continue;
      for (const s of spots) at.set(key(s), s);
      // Said once: a change from someone named is the likelier story than a spawn.
      if (!how || (way.how === "changes" && how === "spawns")) {
        how = way.how;
        from = way.how === "changes" && way.sure && way.subject ? (named(way.subject.name) ?? undefined) : undefined;
      }
    }
    seen.delete(name);
    const result = how ? { at: [...at.values()], how, ...(from ? { from } : {}) } : null;
    found.set(name, result);
    return result;
  };

  const out = new Map<string, Turned>();
  for (const name of ways.keys()) {
    if (!wanted(name)) continue;
    const got = where(name, new Set());
    if (got) out.set(name, got);
  }
  return out;
}
