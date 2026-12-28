/**
 * What a kill is worth on average, worked out by following the monster's own
 * death script (`ai_queue3`): every roll is played out for each number it can
 * land on, and what falls is priced at the item's cost in its config.
 *
 * It follows what a member who has done no quests would get. Clue scrolls are
 * left out: they have no price.
 */

import { readFileSync } from "node:fs";

import { first, paramsOf, walk, type Block } from "./worldnav/configs";

type Value = number | string | boolean | null;
type Drop = [item: string, count: number];
type Statement =
  | { do: "if"; when: string; yes: Statement[]; no: Statement[] }
  | { do: "switch"; on: string; cases: { keys: string[]; body: Statement[] }[] }
  | { do: "line"; text: string };
type World = {
  scripts: string;
  objs: ReadonlyMap<string, Block>;
  npcs: ReadonlyMap<string, Block>;
};

/** Splits at commas outside brackets. */
function args(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth--;
    else if (text[i] === "," && depth === 0) {
      out.push(text.slice(from, i).trim());
      from = i + 1;
    }
  }
  out.push(text.slice(from).trim());
  return out.filter((x) => x !== "");
}

function parse(source: string): Statement[] {
  let at = 0;
  const space = () => {
    while (/\s/.test(source[at] ?? "")) at++;
  };
  /** The text inside the brackets that open here. */
  const bracket = () => {
    space();
    let depth = 0;
    const from = at + 1;
    do {
      if (source[at] === "(") depth++;
      else if (source[at] === ")") depth--;
      at++;
    } while (depth > 0 && at < source.length);
    return source.slice(from, at - 1).trim();
  };
  const word = (w: RegExp) => {
    space();
    const m = source.slice(at).match(w);
    if (!m || m.index !== 0) return null;
    at += m[0].length;
    return m[0];
  };
  const body = (): Statement[] => {
    space();
    if (source[at] !== "{") return one();
    at++;
    const out: Statement[] = [];
    for (space(); at < source.length && source[at] !== "}"; space()) out.push(...one());
    at++;
    return out;
  };
  const one = (): Statement[] => {
    space();
    if (source[at] === ";") {
      at++;
      return [];
    }
    if (word(/if\b/)) {
      const when = bracket();
      const yes = body();
      return [{ do: "if", when, yes, no: word(/else\b/) ? body() : [] }];
    }
    if (word(/while\b/)) {
      bracket();
      body();
      return [];
    }
    if (word(/switch_\w+/)) {
      const on = bracket();
      space();
      at++;
      const cases: { keys: string[]; body: Statement[] }[] = [];
      for (space(); at < source.length && source[at] !== "}"; space()) {
        if (!word(/case\b/)) throw new Error(`a switch with no case: ${source.slice(at, at + 40)}`);
        const colon = source.indexOf(":", at);
        const keys = args(source.slice(at, colon));
        at = colon + 1;
        const inner: Statement[] = [];
        for (space(); at < source.length && source[at] !== "}" && !/^case\b/.test(source.slice(at, at + 5)); space()) inner.push(...(source[at] === "{" ? body() : one()));
        cases.push({ keys, body: inner });
      }
      at++;
      return [{ do: "switch", on, cases }];
    }
    let depth = 0;
    let quoted = false;
    const from = at;
    for (; at < source.length; at++) {
      if (source[at] === '"') quoted = !quoted;
      if (quoted) continue;
      if (source[at] === "(") depth++;
      else if (source[at] === ")") depth--;
      else if (source[at] === ";" && depth === 0) break;
    }
    at++;
    return [{ do: "line", text: source.slice(from, at - 1).trim() }];
  };
  const out: Statement[] = [];
  for (space(); at < source.length; space()) out.push(...one());
  return out;
}

export function lootOf({ scripts, objs, npcs }: World): (npc: string) => number {
  const bodies = new Map<string, string>();
  for (const file of walk(scripts, ".rs2")) {
    const text = readFileSync(file, "utf8").replace(/\/\/.*$/gm, "");
    const heads = [...text.matchAll(/^\[(\w+),([^\]]+)\](?:\([^)\n]*\))*/gm)];
    heads.forEach((h, i) => bodies.set(`${h[1]},${h[2]}`, text.slice(h.index + h[0].length, heads[i + 1]?.index)));
  }
  const parsed = new Map<string, Statement[]>();
  const script = (key: string) => {
    const body = bodies.get(key);
    if (body === undefined) return null;
    if (!parsed.has(key)) parsed.set(key, parse(body));
    return parsed.get(key)!;
  };
  const price = (item: string) => {
    const obj = objs.get(item.replace(/^cert_/, ""));
    if (!obj && item !== "null") throw new Error(`a drop that is no item: ${item}`);
    return Number(first(obj, "cost") ?? "1");
  };

  type Env = ReadonlyMap<string, Value>;
  /** A script's ending: what it dropped, and what it returned. */
  type Result = { worth: number; stop: boolean };

  return (npc) => {
    const config = npcs.get(npc);
    const params = paramsOf(config);

    const value = (text: string, env: Env): Value => {
      const t = text.trim();
      if (/^-?\d+$/.test(t)) return Number(t);
      if (t.startsWith("$")) return env.get(t) ?? null;
      if (t === "^true" || t === "true") return true;
      if (t === "^false" || t === "false") return false;
      if (t === "map_members") return true;
      if (t === "npc_findhero") return true;
      const call = t.match(/^(?:~)?(\w+)\s*\(([\s\S]*)\)$/);
      if (call) {
        const given = args(call[2]);
        if (call[1] === "npc_param") return params.get(given[0]) ?? (given[0] === "death_drop" ? "bones" : null);
        if (call[1] === "calc") return sum(given[0], env);
        // The middle of the numbers it can be; only ever a count.
        if (call[1] === "random_range") return (Number(value(given[0], env)) + Number(value(given[1], env))) / 2;
        if (call[1] === "random") return (Number(value(given[0], env)) - 1) / 2;
        if (call[1] === "add") return Number(value(given[0], env)) + Number(value(given[1], env));
        return null;
      }
      return /^[\w+]+$/.test(t) ? t : null;
    };
    const sum = (text: string, env: Env): number => {
      const parts = text.split(/\+(?![^(]*\))/);
      return parts.reduce((total, part) => total + (Number(value(part, env)) || 0), 0);
    };

    const holds = (text: string, env: Env): boolean => {
      const t = text.trim();
      for (const [mark, join] of [["|", (a: boolean, b: boolean) => a || b], ["&", (a: boolean, b: boolean) => a && b]] as const) {
        let depth = 0;
        for (let i = 0; i < t.length; i++) {
          if (t[i] === "(") depth++;
          else if (t[i] === ")") depth--;
          else if (t[i] === mark && depth === 0) return join(holds(t.slice(0, i), env), holds(t.slice(i + 1), env));
        }
      }
      if (t.startsWith("(") && t.endsWith(")")) return holds(t.slice(1, -1), env);
      const m = t.match(/^([\s\S]+?)\s*(<=|>=|<|>|=|!)\s*([\s\S]+)$/);
      if (!m) return false;
      const [a, b] = [value(m[1], env), value(m[3], env)];
      // A quest's progress, what you wear: not known, so not so.
      if (a === null || b === null) return false;
      switch (m[2]) {
        case "=":
          return a === b;
        case "!":
          return a !== b;
        case "<":
          return a < b;
        case ">":
          return a > b;
        case "<=":
          return a <= b;
        default:
          return a >= b;
      }
    };

    /** What a proc that returns an item and a count gives, on average, in coins. */
    const given = new Map<string, number>();
    const returned = (proc: string): number => {
      if (!given.has(proc)) {
        const body = script(`proc,${proc}`);
        if (!body) throw new Error(`${npc} drops from ~${proc}, which is not there`);
        given.set(proc, run(body, new Map()).worth);
      }
      return given.get(proc)!;
    };
    const drop = (what: string[], env: Env): number => {
      if (what[0]?.startsWith("~")) return returned(what[0].match(/^~(\w+)/)![1]);
      const [item, count]: Drop = [String(value(what[0], env)), Number(value(what[1] ?? "1", env) ?? 1)];
      if (item === "null" || /^trail_|clue/.test(item)) return 0;
      return price(item) * count;
    };

    function run(body: readonly Statement[], env: Env): Result {
      let worth = 0;
      for (let i = 0; i < body.length; i++) {
        const s = body[i];
        if (s.do === "if") {
          const r = run([...(holds(s.when, env) ? s.yes : s.no), ...body.slice(i + 1)], env);
          return { ...r, worth: worth + r.worth };
        }
        if (s.do === "switch") {
          const rolls = s.on.match(/^random\((\d+)\)$/);
          const on = rolls ? null : value(s.on, env);
          const pick = (v: Value) => s.cases.find((c) => c.keys.includes(String(v))) ?? s.cases.find((c) => c.keys.includes("default"));
          const rest = body.slice(i + 1);
          const options = rolls ? Array.from({ length: Number(rolls[1]) }, (_, n) => pick(n)) : [pick(on)];
          return { stop: false, worth: worth + options.reduce((t, c) => t + run([...(c?.body ?? []), ...rest], env).worth, 0) / options.length };
        }
        const roll = s.text.match(/^(?:def_int\s+)?(\$\w+)\s*=\s*random\((\d+)\)$/);
        if (roll) {
          const rest = body.slice(i + 1);
          const n = Number(roll[2]);
          let total = 0;
          for (let v = 0; v < n; v++) total += run(rest, new Map(env).set(roll[1], v)).worth;
          return { stop: false, worth: worth + total / n };
        }
        const set = s.text.match(/^(?:def_\w+\s+)?(\$\w+)\s*=\s*([\s\S]+)$/);
        if (set) {
          env = new Map(env).set(set[1], value(set[2], env));
          continue;
        }
        const add = s.text.match(/^(?:obj_add|obj_addall)\s*\(([\s\S]*)\)$/);
        if (add) {
          worth += drop(args(add[1]).slice(1), env);
          continue;
        }
        const back = s.text.match(/^return\s*(?:\(([\s\S]*)\))?$/);
        if (back) return { stop: true, worth: worth + (back[1] ? drop(args(back[1]), env) : 0) };
        const jump = s.text.match(/^@(\w+)/);
        if (jump) return { stop: true, worth: worth + run(script(`label,${jump[1]}`) ?? [], env).worth };
        const call = s.text.match(/^(?:~(\w+)|gosub\((\w+)\))/);
        const proc = call?.[1] ?? call?.[2];
        // Only what drops things: the rest is messages, quests and clue scrolls.
        if (proc && !/^trail_/.test(proc) && /obj_add/.test(bodies.get(`proc,${proc}`) ?? "")) worth += run(script(`proc,${proc}`)!, env).worth;
      }
      return { stop: false, worth };
    }

    const category = first(config, "category");
    const body = script(`ai_queue3,${npc}`) ?? script(`ai_queue3,_${category}`) ?? script("ai_queue3,_");
    return Math.round(run(body ?? [], new Map()).worth);
  };
}
