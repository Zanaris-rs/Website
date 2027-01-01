/**
 * What a kill drops, worked out by following the monster's own death script
 * (`ai_queue3`): every roll is played out for each number it can land on, with
 * its exact chance (`dropsOf`, behind the drop tables), and what falls can be
 * priced at the item's cost in its config (`lootOf`, behind the combat
 * calculator's loot).
 *
 * It follows what a member who has done no quests would get.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { first, paramsOf, walk, type Block } from "./worldnav/configs";

type Value = number | string | boolean | null;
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

/** A chance, kept exact: every roll in the scripts is a whole number of ways. */
export type Chance = readonly [n: number, d: number];

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
function chance(n: number, d: number): Chance {
  if (n === 0) return [0, 1];
  const g = gcd(n, d);
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d)) throw new Error(`a chance too fine to keep exact: ${n}/${d}`);
  return [n / g, d / g];
}
const ONE: Chance = [1, 1];
const NONE: Chance = [0, 1];
const times = (a: Chance, b: Chance) => chance(a[0] * b[0], a[1] * b[1]);
const plus = (a: Chance, b: Chance) => {
  const d = (a[1] / gcd(a[1], b[1])) * b[1];
  return chance(a[0] * (d / a[1]) + b[0] * (d / b[1]), d);
};
const not = (a: Chance) => chance(a[1] - a[0], a[1]);

/**
 * One thing a kill can leave: `lo` to `hi` of `item` (every count between
 * equally likely), with chance `p`. `via` names the shared table it came
 * through (`randomherb`, `randomjewel`, `ultrarare_getitem`), `tertiary` for
 * a clue scroll's roll of its own, or null for the monster's own table. A
 * clue scroll is `@clue:easy`, `@clue:medium` or `@clue:hard`: which of them
 * is its own roll again.
 *
 * `again` counts the piles just like it that the same kill has already left:
 * an imp always leaves ashes, and now and then a second pile from its table.
 * Rows with the same `again` come from rolls that rule each other out, so
 * their chances add up; a second pile's chance is its own row.
 */
export type DropRow = { item: string; lo: number; hi: number; p: Chance; via: string | null; again: number };
/**
 * Its rows, the chance of each shared table being rolled on at all, the
 * chance of each item dropping at all (any count, any pile), and where its
 * death script starts in the content (`scripts/…rs2:line`), or null when it
 * has none.
 */
export type Drops = { rows: DropRow[]; tables: Record<string, Chance>; any: Record<string, Chance>; src: string | null };

/** What a kill gives, gathered row by row. */
class Haul {
  readonly rows = new Map<string, DropRow>();
  readonly tables = new Map<string, Chance>();
  readonly any = new Map<string, Chance>();
  add(item: string, lo: number, hi: number, p: Chance, via: string | null, again: number) {
    if (p[0] === 0) return;
    const key = `${item}|${lo}|${hi}|${via}|${again}`;
    const had = this.rows.get(key);
    this.rows.set(key, { item, lo, hi, via, again, p: had ? plus(had.p, p) : p });
  }
  table(name: string, p: Chance) {
    this.tables.set(name, plus(this.tables.get(name) ?? NONE, p));
  }
  /** The first pile of `item` on a way through the script: its chance of dropping at all. */
  first(item: string, p: Chance) {
    if (p[0] > 0) this.any.set(item, plus(this.any.get(item) ?? NONE, p));
  }
}

/** What one way through a script has dropped so far, kept with its variables: `#row:` piles like one, `#item:` any of an item. */
const rowKey = (item: string, lo: number, hi: number, via: string | null) => `#row:${item}|${lo}|${hi}|${via}`;

const CLUE_ITEM = /^trail_clue_(easy|medium|hard)/;
const CLUE_GIVEN = /^trail_get(easy|medium|hard)clue$/;
const CLUE_ROLL = /^~trail_(easy|medium|hard)cluedrop\s*\(\s*(\d+)/;

/**
 * What a kill gives, worked out by following the monster's own death script
 * (`ai_queue3`): every roll is played out for each number it can land on,
 * with its exact chance, and the rows that come to the same thing are added
 * up. `lootOf` prices the same rows.
 *
 * It follows what a member who has done no quests would get, wearing nothing
 * special and holding no clue scroll: anything the script can't know, it
 * takes as not so.
 */
export function dropsOf({ scripts, objs, npcs }: World): (npc: string) => Drops {
  const bodies = new Map<string, string>();
  const starts = new Map<string, string>();
  for (const file of walk(scripts, ".rs2")) {
    const text = readFileSync(file, "utf8").replace(/\/\/.*$/gm, "");
    const heads = [...text.matchAll(/^\[(\w+),([^\]]+)\](?:\([^)\n]*\))*/gm)];
    const where = path.relative(path.dirname(scripts), file);
    heads.forEach((h, i) => {
      bodies.set(`${h[1]},${h[2]}`, text.slice(h.index + h[0].length, heads[i + 1]?.index));
      starts.set(`${h[1]},${h[2]}`, `${where}:${text.slice(0, h.index).split("\n").length}`);
    });
  }
  const parsed = new Map<string, Statement[]>();
  const script = (key: string) => {
    const body = bodies.get(key);
    if (body === undefined) return null;
    if (!parsed.has(key)) parsed.set(key, parse(body));
    return parsed.get(key)!;
  };

  type Env = ReadonlyMap<string, Value>;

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
      if (t === "p_finduid(uid)") return true;
      const call = t.match(/^(?:~)?(\w+)\s*\(([\s\S]*)\)$/);
      if (call) {
        const given = args(call[2]);
        if (call[1] === "npc_param") return params.get(given[0]) ?? (given[0] === "death_drop" ? "bones" : null);
        if (call[1] === "add" || call[1] === "calc") {
          const [lo, hi] = count(t, env);
          if (lo === hi) return lo;
        }
        return null;
      }
      return /^[\w+]+$/.test(t) ? t : null;
    };

    /** How many can drop: the least and the most, every count between as likely. */
    const count = (text: string, env: Env): [number, number] => {
      const t = text.trim();
      const parts: string[] = [];
      let depth = 0;
      let from = 0;
      for (let i = 0; i < t.length; i++) {
        if (t[i] === "(") depth++;
        else if (t[i] === ")") depth--;
        else if (t[i] === "+" && depth === 0) {
          parts.push(t.slice(from, i));
          from = i + 1;
        }
      }
      parts.push(t.slice(from));
      if (parts.length > 1) return parts.map((p) => count(p, env)).reduce(([a, b], [c, d]) => [a + c, b + d]);
      const call = t.match(/^(?:~)?(\w+)\s*\(([\s\S]*)\)$/);
      if (call) {
        const given = args(call[2]);
        if (call[1] === "calc") return count(given[0], env);
        if (call[1] === "add") return given.map((g) => count(g, env)).reduce(([a, b], [c, d]) => [a + c, b + d]);
        if (call[1] === "random") return [0, Number(value(given[0], env)) - 1];
        if (call[1] === "randominc") return [0, Number(value(given[0], env))];
        if (call[1] === "random_range") return [Number(value(given[0], env)), Number(value(given[1], env))];
      }
      const v = value(t, env);
      if (typeof v !== "number") throw new Error(`${npc}: a count that is not a number: ${t}`);
      return [v, v];
    };

    /** The chance a condition holds. A roll in it is its own, so two rolls are apart. */
    const likely = (text: string, env: Env): Chance => {
      const t = text.trim();
      for (const mark of ["|", "&"] as const) {
        let depth = 0;
        for (let i = 0; i < t.length; i++) {
          if (t[i] === "(") depth++;
          else if (t[i] === ")") depth--;
          else if (t[i] === mark && depth === 0) {
            const [a, b] = [likely(t.slice(0, i), env), likely(t.slice(i + 1), env)];
            return mark === "&" ? times(a, b) : not(times(not(a), not(b)));
          }
        }
      }
      if (t.startsWith("(") && t.endsWith(")")) return likely(t.slice(1, -1), env);
      const m = t.match(/^([\s\S]+?)\s*(<=|>=|<|>|=|!)\s*([\s\S]+)$/);
      if (!m) return NONE;
      const test = (a: Value, b: Value) => {
        switch (m[2]) {
          case "=":
            return a === b;
          case "!":
            return a !== b;
          case "<":
            return a! < b!;
          case ">":
            return a! > b!;
          case "<=":
            return a! <= b!;
          default:
            return a! >= b!;
        }
      };
      for (const [side, other, flip] of [[m[1], m[3], false], [m[3], m[1], true]] as const) {
        const roll = side.trim().match(/^random\((\d+)\)$/);
        if (!roll) continue;
        const k = value(other, env);
        if (typeof k !== "number") return NONE;
        const n = Number(roll[1]);
        let ways = 0;
        for (let v = 0; v < n; v++) if (flip ? test(k, v) : test(v, k)) ways++;
        return chance(ways, n);
      }
      const [a, b] = [value(m[1], env), value(m[3], env)];
      // A quest's progress, what you wear: not known, so not so.
      if (a === null || b === null) return NONE;
      return test(a, b) ? ONE : NONE;
    };

    /** What a proc that returns an item and a count gives, with the chance of each. */
    const given = new Map<string, Haul>();
    const returned = (proc: string): Haul => {
      if (!given.has(proc)) {
        const haul = new Haul();
        const clue = proc.match(CLUE_GIVEN);
        if (clue) {
          haul.add(`@clue:${clue[1]}`, 1, 1, ONE, null, 0);
          haul.first(`@clue:${clue[1]}`, ONE);
        }
        else {
          const body = script(`proc,${proc}`);
          if (!body) throw new Error(`${npc} drops from ~${proc}, which is not there`);
          run(body, new Map(), ONE, haul);
        }
        given.set(proc, haul);
      }
      return given.get(proc)!;
    };
    /** One pile, on this way through: counted, so a second like it is a row of its own. */
    const pile = (item: string, lo: number, hi: number, p: Chance, via: string | null, env: Env, haul: Haul): Env => {
      const key = rowKey(item, lo, hi, via);
      haul.add(item, lo, hi, p, via, Number(env.get(key) ?? 0));
      if (!env.has(`#item:${item}`)) haul.first(item, p);
      return new Map(env).set(key, Number(env.get(key) ?? 0) + 1).set(`#item:${item}`, true);
    };
    const drop = (what: string[], env: Env, p: Chance, haul: Haul): Env => {
      if (what[0]?.startsWith("~")) {
        const proc = what[0].match(/^~(\w+)/)![1];
        const table = /^trail_/.test(proc) ? null : proc;
        if (table) haul.table(table, p);
        // What the proc gives is one pile of one of its rows, and which one
        // is not known after it: this way through counts none of them.
        const gives = returned(proc);
        for (const row of gives.rows.values()) {
          const via = table ?? row.via;
          haul.add(row.item, row.lo, row.hi, times(p, row.p), via, Number(env.get(rowKey(row.item, row.lo, row.hi, via)) ?? 0) + row.again);
        }
        for (const [item, q] of gives.any) if (!env.has(`#item:${item}`)) haul.first(item, times(p, q));
        return env;
      }
      let item = String(value(what[0], env));
      if (item === "null") return env;
      const clue = item.match(CLUE_ITEM);
      if (clue) item = `@clue:${clue[1]}`;
      else if (!objs.has(item.replace(/^cert_/, ""))) throw new Error(`a drop that is no item: ${item}`);
      const [lo, hi] = count(what[1] ?? "1", env);
      return pile(item, lo, hi, p, null, env, haul);
    };

    function run(body: readonly Statement[], env: Env, p: Chance, haul: Haul): void {
      for (let i = 0; i < body.length; i++) {
        const s = body[i];
        const rest = body.slice(i + 1);
        if (s.do === "if") {
          const c = likely(s.when, env);
          if (c[0] > 0) run([...s.yes, ...rest], env, times(p, c), haul);
          if (c[0] < c[1]) run([...s.no, ...rest], env, times(p, not(c)), haul);
          return;
        }
        if (s.do === "switch") {
          const rolls = s.on.match(/^random\((\d+)\)$/);
          const pick = (v: Value) => s.cases.find((c) => c.keys.includes(String(v))) ?? s.cases.find((c) => c.keys.includes("default"));
          if (!rolls) {
            run([...(pick(value(s.on, env))?.body ?? []), ...rest], env, p, haul);
            return;
          }
          const n = Number(rolls[1]);
          for (let v = 0; v < n; v++) run([...(pick(v)?.body ?? []), ...rest], env, times(p, [1, n]), haul);
          return;
        }
        const roll = s.text.match(/^(?:def_int\s+)?(\$\w+)\s*=\s*random\((\d+)\)$/);
        if (roll) {
          const n = Number(roll[2]);
          for (let v = 0; v < n; v++) run(rest, new Map(env).set(roll[1], v), times(p, [1, n]), haul);
          return;
        }
        const set = s.text.match(/^(?:def_\w+\s+)?(\$\w+)\s*=\s*([\s\S]+)$/);
        if (set) {
          env = new Map(env).set(set[1], value(set[2], env));
          continue;
        }
        const add = s.text.match(/^(?:obj_add|obj_addall)\s*\(([\s\S]*)\)$/);
        if (add) {
          env = drop(args(add[1]).slice(1), env, p, haul);
          continue;
        }
        const back = s.text.match(/^return\s*(?:\(([\s\S]*)\))?$/);
        if (back) {
          if (back[1]) drop(args(back[1]), env, p, haul);
          return;
        }
        const jump = s.text.match(/^@(\w+)/);
        if (jump) {
          run(script(`label,${jump[1]}`) ?? [], env, p, haul);
          return;
        }
        const clue = s.text.match(CLUE_ROLL);
        if (clue) {
          // Its own roll: on this way through it may not have dropped, so nothing is counted.
          pile(`@clue:${clue[1]}`, 1, 1, times(p, [1, Number(clue[2])]), "tertiary", env, haul);
          continue;
        }
        const call = s.text.match(/^(?:~(\w+)|gosub\((\w+)\))/);
        const proc = call?.[1] ?? call?.[2];
        // Only what drops things: the rest is messages and quests.
        if (proc && !/^trail_/.test(proc) && /obj_add/.test(bodies.get(`proc,${proc}`) ?? "")) run(script(`proc,${proc}`)!, env, p, haul);
      }
    }

    const category = first(config, "category");
    const key = [`ai_queue3,${npc}`, `ai_queue3,_${category}`, "ai_queue3,_"].find((k) => bodies.has(k)) ?? null;
    const haul = new Haul();
    run(key ? script(key)! : [], new Map(), ONE, haul);
    return { rows: [...haul.rows.values()], tables: Object.fromEntries(haul.tables), any: Object.fromEntries(haul.any), src: key ? starts.get(key)! : null };
  };
}

/**
 * What a kill is worth on average, in coins: each row at the item's cost in
 * its config, times its chance and its middle count. Clue scrolls have no
 * price, so they count for nothing.
 */
export function lootOf(world: World): (npc: string) => number {
  const drops = dropsOf(world);
  const price = (item: string) => Number(first(world.objs.get(item.replace(/^cert_/, "")), "cost") ?? "1");
  return (npc) =>
    Math.round(
      drops(npc).rows.reduce((sum, row) => (row.item.startsWith("@") || /^trail_|clue/.test(row.item) ? sum : sum + (price(row.item) * ((row.lo + row.hi) / 2) * row.p[0]) / row.p[1]), 0),
    );
}
