/**
 * A small RuneScript interpreter that answers one question: if a player at
 * this tile uses this thing, where can they end up, after how many ticks, and
 * what did the script check on the way?
 *
 * It is not the engine's. Commands that move the player, read the world or do
 * arithmetic are carried out; anything else (sounds, messages, animations)
 * does nothing. The player it runs is one with every level at 99, so a script
 * never turns them away for a level: each level check passed is written down
 * as a requirement instead. The same goes for quests, which are run twice:
 * all done, and none started. Where the game itself would wait on the player
 * (a menu, whether they carry coins) the run forks, and every fork is tried.
 */

export type Coord = number;
export const packCoord = (level: number, x: number, z: number): Coord => level * 0x10000000 + x * 0x4000 + z;
export const levelOf = (c: Coord) => Math.floor(c / 0x10000000);
export const xOf = (c: Coord) => Math.floor(c / 0x4000) & 0x3fff;
export const zOf = (c: Coord) => c % 0x4000;

const COORD = /^\d_\d+_\d+_\d+_\d+$/;
export function parseCoord(text: string): Coord {
  const [l, mx, mz, lx, lz] = text.split("_").map(Number);
  return packCoord(l, mx * 64 + lx, mz * 64 + lz);
}

/* --- parsing -------------------------------------------------------------- */

type Tok = { t: "num" | "str" | "id" | "const" | "var" | "local" | "proc" | "label" | "op"; v: string };

export type Expr =
  | { k: "num"; v: number }
  | { k: "str"; v: string }
  | { k: "const" | "var" | "local" | "id"; v: string }
  | { k: "call"; kind: "cmd" | "proc" | "label"; name: string; args: Expr[]; more: Expr[] }
  | { k: "bin"; op: string; a: Expr; b: Expr }
  | { k: "calc"; e: Expr };

export type Stmt =
  | { s: "expr"; e: Expr }
  | { s: "set"; to: { k: "var" | "local"; v: string }[]; from: Expr[] }
  | { s: "if"; c: Expr; a: Stmt[]; b: Stmt[] }
  | { s: "while"; c: Expr; a: Stmt[] }
  | { s: "switch"; e: Expr; cases: { on: Expr[] | null; body: Stmt[] }[] }
  | { s: "return"; e: Expr[] };

export type Script = { trigger: string; name: string; params: string[]; body: Stmt[]; file: string };

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const word = /[A-Za-z0-9_.]/;
  // `:` and `+` belong to a name only inside one: `multi2:com_1`, `banner+stand`.
  const take = (joined = false) => {
    const from = i;
    while (i < src.length && (word.test(src[i]) || (joined && i > from && /[:+]/.test(src[i]) && /[A-Za-z_0-9]/.test(src[i + 1] ?? "")))) i++;
    return src.slice(from, i);
  };
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) i++;
    else if (src.startsWith("//", i)) {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (src.startsWith("/*", i)) {
      const end = src.indexOf("*/", i);
      i = end === -1 ? src.length : end + 2;
    } else if (c === '"') {
      // `<…>` inside a string is code and may hold its own quotes.
      let depth = 0;
      const from = ++i;
      while (i < src.length && (src[i] !== '"' || depth > 0)) {
        if (src[i] === "\\") i++;
        else if (src[i] === "<") depth++;
        else if (src[i] === ">" && depth > 0) depth--;
        i++;
      }
      out.push({ t: "str", v: src.slice(from, i++) });
    } else if (c === "^") { i++; out.push({ t: "const", v: take() }); }
    else if (c === "$") { i++; out.push({ t: "local", v: take() }); }
    else if (c === "~") { i++; out.push({ t: "proc", v: take() }); }
    else if (c === "@") { i++; out.push({ t: "label", v: take() }); }
    else if (c === "%") {
      // A variable, or modulo inside calc().
      if (/[A-Za-z_]/.test(src[i + 1] ?? "")) { i++; out.push({ t: "var", v: take() }); }
      else { i++; out.push({ t: "op", v: "%" }); }
    } else if (c === "." && src[i + 1] === "%") { i += 2; out.push({ t: "var", v: `.${take()}` }); }
    else if (word.test(c)) {
      // A bare number ends at its last digit; `case 1:return` is not a name.
      const digits = /^\d+(?![A-Za-z0-9_.])/.exec(src.slice(i, i + 24))?.[0];
      const v = digits ?? take(true);
      if (digits) i += digits.length;
      if (/^\d+$/.test(v) || /^0x[0-9a-f]+$/i.test(v)) out.push({ t: "num", v });
      else out.push({ t: "id", v });
    } else {
      const two = src.slice(i, i + 2);
      if (two === "<=" || two === ">=") { i += 2; out.push({ t: "op", v: two }); }
      else { i++; out.push({ t: "op", v: c }); }
    }
  }
  return out;
}

class Parser {
  i = 0;
  constructor(readonly toks: Tok[]) {}
  is(v: string, at = 0) {
    const tok = this.toks[this.i + at];
    return tok !== undefined && tok.t === "op" && tok.v === v;
  }
  eat(v: string) {
    if (!this.is(v)) throw new Error(`expected ${v}, found ${this.toks[this.i]?.v} (token ${this.i})`);
    this.i++;
  }
  opt(v: string) {
    if (!this.is(v)) return false;
    this.i++;
    return true;
  }
  word(at = 0) {
    const tok = this.toks[this.i + at];
    return tok?.t === "id" ? tok.v : null;
  }

  block(): Stmt[] {
    if (this.opt("{")) {
      const body: Stmt[] = [];
      while (!this.opt("}")) body.push(...this.stmt());
      return body;
    }
    return this.stmt();
  }

  stmt(): Stmt[] {
    if (this.opt(";")) return [];
    if (this.is("{")) return this.block();
    const w = this.word();
    if (w === "if" || w === "while") {
      this.i++;
      this.eat("(");
      const c = this.cond();
      this.eat(")");
      const a = this.block();
      if (w === "while") return [{ s: "while", c, a }];
      let b: Stmt[] = [];
      if (this.word() === "else") { this.i++; b = this.block(); }
      return [{ s: "if", c, a, b }];
    }
    if (w === "return") {
      this.i++;
      const e: Expr[] = this.is("(") ? this.args() : [];
      this.opt(";");
      return [{ s: "return", e }];
    }
    if (w?.startsWith("switch_")) {
      this.i++;
      this.eat("(");
      const e = this.expr();
      this.eat(")");
      this.eat("{");
      const cases: { on: Expr[] | null; body: Stmt[] }[] = [];
      while (!this.opt("}")) {
        if (this.word() !== "case") throw new Error(`expected case, found ${this.toks[this.i]?.v}`);
        this.i++;
        let on: Expr[] | null = [];
        if (this.word() === "default") { this.i++; on = null; }
        else do on.push(this.expr()); while (this.opt(","));
        this.eat(":");
        const body: Stmt[] = [];
        while (this.word() !== "case" && !this.is("}")) body.push(...this.stmt());
        cases.push({ on, body });
      }
      return [{ s: "switch", e, cases }];
    }
    if (w?.startsWith("def_")) {
      this.i++;
      const v = this.toks[this.i++].v;
      if (this.is("(")) { this.args(); this.opt(";"); }
      else if (this.opt("=")) {
        const from = [this.expr()];
        this.eat(";");
        return [{ s: "set", to: [{ k: "local", v }], from }];
      } else this.opt(";");
      return [{ s: "set", to: [{ k: "local", v }], from: [] }];
    }
    const tok = this.toks[this.i];
    if (tok.t === "local" || tok.t === "var") {
      const to: { k: "var" | "local"; v: string }[] = [];
      do {
        const target = this.toks[this.i++];
        if (this.is("(")) this.args();
        to.push({ k: target.t as "var" | "local", v: target.v });
      } while (this.opt(","));
      this.eat("=");
      const from: Expr[] = [];
      do from.push(this.expr()); while (this.opt(","));
      this.eat(";");
      return [{ s: "set", to, from }];
    }
    const e = this.expr();
    this.opt(";");
    return [{ s: "expr", e }];
  }

  args(): Expr[] {
    this.eat("(");
    const out: Expr[] = [];
    while (!this.opt(")")) {
      out.push(this.expr());
      this.opt(",");
    }
    return out;
  }

  cond(): Expr {
    let a = this.and();
    while (this.opt("|")) a = { k: "bin", op: "|", a, b: this.and() };
    return a;
  }
  and(): Expr {
    let a = this.compare();
    while (this.opt("&")) a = { k: "bin", op: "&", a, b: this.compare() };
    return a;
  }
  compare(): Expr {
    if (this.opt("(")) {
      const e = this.cond();
      this.eat(")");
      return e;
    }
    const a = this.expr();
    for (const op of ["<=", ">=", "=", "!", "<", ">"]) {
      if (this.opt(op)) return { k: "bin", op, a, b: this.expr() };
    }
    return a;
  }

  arith(level = 0): Expr {
    const levels = [["|"], ["&"], ["+", "-"], ["*", "/", "%"]];
    if (level === levels.length) {
      if (this.opt("(")) {
        const e = this.arith();
        this.eat(")");
        return e;
      }
      return this.expr();
    }
    let a = this.arith(level + 1);
    for (;;) {
      const op = levels[level].find((o) => this.is(o));
      if (!op) return a;
      this.i++;
      a = { k: "bin", op: `calc${op}`, a, b: this.arith(level + 1) };
    }
  }

  expr(): Expr {
    const tok = this.toks[this.i++];
    if (!tok) throw new Error("unexpected end");
    if (tok.t === "num") return { k: "num", v: Number(tok.v) };
    if (tok.t === "str") return { k: "str", v: tok.v };
    if (tok.t === "op" && tok.v === "-") return { k: "num", v: -Number(this.toks[this.i++].v) };
    if (tok.t === "op" && tok.v === "(") {
      const e = this.cond();
      this.eat(")");
      return e;
    }
    if (tok.t === "const" || tok.t === "var" || tok.t === "local") {
      if (tok.t !== "const" && this.is("(")) this.args();
      return { k: tok.t, v: tok.v };
    }
    if (tok.t === "id" && tok.v === "calc" && this.is("(")) {
      this.eat("(");
      const e = this.arith();
      this.eat(")");
      return { k: "calc", e };
    }
    if (tok.t === "proc" || tok.t === "label" || tok.t === "id") {
      // `queue*(name, delay)(args)`
      if (this.is("*") && this.is("(", 1)) this.i++;
      const called = this.is("(");
      const args = called ? this.args() : [];
      const more = called && this.is("(") ? this.args() : [];
      if (tok.t === "id") return called ? { k: "call", kind: "cmd", name: tok.v, args, more } : { k: "id", v: tok.v };
      return { k: "call", kind: tok.t, name: tok.v, args, more };
    }
    throw new Error(`unexpected ${tok.v}`);
  }
}

export function parseScripts(src: string, file: string): { scripts: Script[]; errors: string[] } {
  const scripts: Script[] = [];
  const errors: string[] = [];
  const heads = [...src.matchAll(/^\[([a-z0-9_]+),([^\]]+)\]/gm)];
  for (let h = 0; h < heads.length; h++) {
    const from = heads[h].index + heads[h][0].length;
    let body = src.slice(from, h + 1 < heads.length ? heads[h + 1].index : src.length);
    const params: string[] = [];
    // Up to two lists: the arguments, then the return types.
    const lists = body.match(/^(\([^)]*\))?(\([^)]*\))?/)!;
    for (const m of (lists[1] ?? "").matchAll(/\$([\w.]+)/g)) params.push(m[1]);
    body = body.slice(lists[0].length);
    try {
      const parser = new Parser(lex(body));
      const stmts: Stmt[] = [];
      while (parser.i < parser.toks.length) stmts.push(...parser.stmt());
      scripts.push({ trigger: heads[h][1], name: heads[h][2], params, body: stmts, file });
    } catch (error) {
      errors.push(`${file} [${heads[h][1]},${heads[h][2]}]: ${(error as Error).message}`);
    }
  }
  return { scripts, errors };
}

/* --- running -------------------------------------------------------------- */

/** A value that carries where it came from, so a comparison can be recorded. */
class Tagged {
  constructor(
    readonly kind: "stat" | "inv" | "quest" | "wild" | "unknown" | "random" | "members",
    readonly name: string,
    readonly n: number,
  ) {}
}
const UNKNOWN = new Tagged("unknown", "", 0);
const unknown = (name: string) => new Tagged("unknown", name, 0);
type Value = number | string | boolean | null | Tagged;

export type Needs = {
  stats: Record<string, number>;
  items: Record<string, number>;
  /** Quest variable -> true when it must be done, false when it must not. */
  quests: Record<string, boolean>;
  members: boolean;
  /** Works only up to this wilderness level. */
  wildMax: number | null;
  /** Rests on something the interpreter could not know. */
  unsure: boolean;
  /** What it could not know. */
  why?: string;
};

/** `became` is what the loc turned into, when it did: a manhole with its cover off. */
export type Outcome = { at: Coord; ticks: number; opened: boolean; became: string | null; needs: Needs };

export type Active = {
  loc?: { name: string; coord: Coord; angle: number; shape: number };
  npc?: { name: string; coord: Coord };
  /** The item used on it. */
  item?: string;
};

export type World = {
  scripts: Map<string, Script>;
  constants: Map<string, string>;
  config(kind: "loc" | "npc" | "obj", name: string): { category: string | null; params: Map<string, string>; name: string | null } | null;
  paramDefault(name: string): string | null;
  dbrow(name: string): Map<string, string[]> | null;
  /** Rows of a table whose column starts with a value. */
  dbfind(table: string, column: string, value: Coord | string): string[];
  blocked(c: Coord): boolean;
  /** Quest variable -> the value it holds once the quest is done. */
  questDone: Map<string, number>;
  /** The same, for quests with something left to do after: the scroll read, the barrier opened. */
  questAfter: Map<string, number>;
};

/** How far along the player is with every quest. */
export type Stage = "fresh" | "done" | "after";

const JUMPS = new Set(["p_telejump", "p_teleport", "p_walk", "p_exactmove"]);
const MOVES = new Set([...JUMPS, "loc_del", "loc_change"]);
const SHAPES = ["wall_straight", "wall_diagonalcorner", "wall_l", "wall_squarecorner", "walldecor_straight_nooffset", "walldecor_straight_offset", "walldecor_diagonal_offset", "walldecor_diagonal_nooffset", "walldecor_diagonal_both", "wall_diagonal", "centrepiece_straight", "centrepiece_diagonal"];

class Return extends Error {
  constructor(readonly values: Value[]) {
    super();
  }
}
class Jump extends Error {}
class Dead extends Error {}

/** Procs that ask about what is worn or carried, answered for a player who came prepared. */
const PREPARED: Record<string, { value: Value; item?: string }> = {
  slash_checker: { value: "knife", item: "knife" },
  pickaxe_checker: { value: "bronze_pickaxe", item: "bronze_pickaxe" },
  woodcutting_axe_checker: { value: "bronze_axe", item: "bronze_axe" },
  inv_slotspace: { value: true },
};

const MAX_STEPS = 6000;
const MAX_RUNS = 1500;
/** Across every fork of one script; past it, what was found stands. */
const MAX_TOTAL = 60_000;

export class Interpreter {
  private moving = new Map<string, boolean>();
  private jumping = new Map<string, boolean>();
  private pausing = new Map<string, boolean>();
  private buttons = new Map<string, Script[]>();
  readonly unknownCommands = new Map<string, number>();
  truncated = new Set<string>();

  constructor(readonly world: World) {
    for (const script of world.scripts.values()) {
      if (script.trigger !== "if_button") continue;
      const face = script.name.split(":")[0];
      this.buttons.set(face, [...(this.buttons.get(face) ?? []), script]);
    }
  }

  /** Whether a script can move the player, itself or through what it calls. */
  moves(script: Script, seen = new Set<Script>()): boolean {
    return this.reaches(script, this.moving, (name) => MOVES.has(name), seen);
  }
  /** Whether it can move the player, leaving aside what it does to locs. */
  jumps(script: Script): boolean {
    return this.reaches(script, this.jumping, (name) => JUMPS.has(name), new Set());
  }
  private pauses(script: Script): boolean {
    return this.reaches(script, this.pausing, (name) => name === "p_pausebutton" || name === "p_countdialog", new Set());
  }

  private reaches(script: Script, memo: Map<string, boolean>, hit: (name: string) => boolean, seen: Set<Script>): boolean {
    const key = `${script.trigger},${script.name}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    if (seen.has(script)) return false;
    seen.add(script);
    let found = false;
    const visit = (e: Expr): void => {
      if (found) return;
      if (e.k === "calc") visit(e.e);
      else if (e.k === "bin") { visit(e.a); visit(e.b); }
      else if (e.k === "id") {
        // A bare word may be a label handed to a menu.
        const label = this.world.scripts.get(`label,${e.v}`);
        if (hit(e.v) || (label && this.reaches(label, memo, hit, seen))) found = true;
      } else if (e.k === "call") {
        if (e.kind === "cmd" && hit(e.name)) found = true;
        if (e.kind === "cmd" && e.name === "if_openmain" && e.args[0]?.k === "id") {
          for (const button of this.buttons.get(e.args[0].v) ?? []) if (this.reaches(button, memo, hit, seen)) found = true;
        }
        if (e.kind === "cmd" && /queue$/.test(e.name) && e.args[0]?.k === "id") {
          const queued = this.world.scripts.get(`queue,${e.args[0].v}`);
          if (queued && this.reaches(queued, memo, hit, seen)) found = true;
        }
        if (e.kind !== "cmd") {
          const callee = this.world.scripts.get(`${e.kind},${e.name}`);
          if (callee && this.reaches(callee, memo, hit, seen)) found = true;
        }
        e.args.forEach(visit);
        e.more.forEach(visit);
      }
    };
    const each = (list: Stmt[]): void => {
      for (const st of list) {
        if (found) return;
        if (st.s === "expr") visit(st.e);
        else if (st.s === "set") st.from.forEach(visit);
        else if (st.s === "return") st.e.forEach(visit);
        else if (st.s === "if") { visit(st.c); each(st.a); each(st.b); }
        else if (st.s === "while") { visit(st.c); each(st.a); }
        else st.cases.forEach((c) => each(c.body));
      }
    };
    each(script.body);
    // A negative found while a caller was still being visited may be the cycle's, not the script's.
    if (found || seen.size === 1) memo.set(key, found);
    return found;
  }

  /** Every way `script` can end for a player standing at `from`. */
  explore(script: Script, from: Coord, active: Active, stage: Stage): Outcome[] {
    const outcomes = new Map<string, Outcome>();
    let plan: number[] = [];
    let total = 0;
    for (let run = 0; run < MAX_RUNS && total < MAX_TOTAL; run++) {
      const state = new Run(this, from, active, stage, plan);
      const outcome = state.go(script);
      total += state.steps;
      if (outcome) {
        const key = `${outcome.at}|${outcome.opened}|${outcome.became}|${JSON.stringify(outcome.needs)}`;
        const seen = outcomes.get(key);
        if (!seen || seen.ticks > outcome.ticks) outcomes.set(key, outcome);
      }
      // The next plan: the last fork that still has an untried way.
      const taken = state.taken;
      while (taken.length > 0 && taken[taken.length - 1].pick + 1 >= taken[taken.length - 1].of) taken.pop();
      if (taken.length === 0) return [...outcomes.values()];
      plan = taken.map((f) => f.pick);
      plan[plan.length - 1]++;
    }
    this.truncated.add(`${script.trigger},${script.name}`);
    return [...outcomes.values()];
  }

  /** The items an item-on-thing script names. */
  usedItems(script: Script): string[] {
    const found = new Set<string>();
    const isUsed = (e: Expr) => e.k === "id" && e.v === "last_useitem";
    const visit = (e: Expr): void => {
      if (e.k !== "bin") return;
      if (e.op === "=" && isUsed(e.a) && e.b.k === "id") found.add(e.b.v);
      visit(e.a);
      visit(e.b);
    };
    const each = (list: Stmt[]): void => {
      for (const st of list) {
        if (st.s === "if") { visit(st.c); each(st.a); each(st.b); }
        else if (st.s === "switch") {
          if (isUsed(st.e)) for (const c of st.cases) for (const on of c.on ?? []) if (on.k === "id") found.add(on.v);
          for (const c of st.cases) each(c.body);
        }
      }
    };
    each(script.body);
    found.delete("null");
    return [...found];
  }

  buttonsOf(face: string) {
    return this.buttons.get(face) ?? [];
  }
  isPausing(script: Script) {
    return this.pauses(script);
  }
}

class Run {
  taken: { pick: number; of: number }[] = [];
  steps = 0;
  private at: Coord;
  private ticks = 0;
  private opened = false;
  private became: string | null = null;
  private vars = new Map<string, Value>();
  private carried = new Map<string, boolean>();
  private rows: string[] = [];
  private opensFace: string | null = null;
  private queued: { script: Script; args: Value[]; delay: number }[] = [];
  private needs: Needs = { stats: {}, items: {}, quests: {}, members: false, wildMax: null, unsure: false };

  constructor(
    readonly own: Interpreter,
    from: Coord,
    readonly active: Active,
    readonly stage: Stage,
    readonly plan: number[],
  ) {
    this.at = from;
  }

  private doubt(...values: Value[]) {
    this.needs.unsure = true;
    for (const v of values) if (v instanceof Tagged && v.kind === "unknown") this.needs.why ??= v.name;
  }

  private fork(of: number): number {
    if (of <= 1) return 0;
    const pick = this.plan[this.taken.length] ?? 0;
    this.taken.push({ pick, of });
    return pick;
  }

  go(script: Script): Outcome | null {
    const from = this.at;
    try {
      this.start(script, []);
      if (this.opensFace && this.at === from) {
        const buttons = this.own.buttonsOf(this.opensFace).filter((b) => this.own.moves(b));
        if (buttons.length > 0) {
          this.ticks++;
          this.start(buttons[this.fork(buttons.length)], []);
        }
      }
      for (const q of this.queued) {
        this.ticks += q.delay;
        this.start(q.script, q.args);
      }
    } catch (error) {
      if (error instanceof Dead) return null;
      throw error;
    }
    if (this.at === from && !this.opened) return null;
    return { at: this.at, ticks: this.ticks, opened: this.opened, became: this.became, needs: this.needs };
  }

  private start(script: Script, args: Value[]) {
    try {
      this.call(script, args);
    } catch (error) {
      if (!(error instanceof Jump)) throw error;
    }
  }

  private call(script: Script, args: Value[]): Value[] {
    if (++this.steps > MAX_STEPS) throw new Dead();
    const locals = new Map<string, Value>();
    script.params.forEach((p, i) => locals.set(p, args[i] ?? null));
    try {
      this.run(script.body, locals);
    } catch (error) {
      if (error instanceof Return) return error.values;
      throw error;
    }
    return [];
  }

  private run(body: Stmt[], locals: Map<string, Value>) {
    for (const st of body) {
      if (++this.steps > MAX_STEPS) throw new Dead();
      switch (st.s) {
        case "expr":
          this.evalAll(st.e, locals, true);
          break;
        case "return":
          throw new Return(st.e.flatMap((e) => this.evalAll(e, locals)));
        case "set": {
          const values = st.from.flatMap((e) => this.evalAll(e, locals));
          st.to.forEach((to, i) => {
            const value = st.from.length === 0 ? 0 : i < values.length ? values[i] : unknown(`nothing for ${to.v}`);
            if (to.k === "local") locals.set(to.v, value);
            else this.vars.set(to.v, value);
          });
          break;
        }
        case "if": {
          const c = this.test(st.c, locals, () => this.matters(st.a) || this.matters(st.b));
          this.run(c ? st.a : st.b, locals);
          break;
        }
        case "while": {
          let guard = 0;
          while (guard++ < 200 && this.test(st.c, locals, () => false)) this.run(st.a, locals);
          break;
        }
        case "switch": {
          const value = this.eval(st.e, locals);
          let chosen: Stmt[] | null = null;
          if (value instanceof Tagged && value.kind === "unknown") {
            this.doubt(value);
            const pick = this.fork(st.cases.length);
            chosen = st.cases[pick]?.body ?? null;
          } else {
            for (const c of st.cases) {
              if (c.on?.some((e) => this.compare("=", value, this.eval(e, locals)))) {
                chosen = c.body;
                break;
              }
            }
            chosen ??= st.cases.find((c) => c.on === null)?.body ?? null;
          }
          if (chosen) this.run(chosen, locals);
          break;
        }
      }
    }
  }

  /** Whether skipping these statements could change where the player ends up. */
  private matters(body: Stmt[]): boolean {
    const visit = (e: Expr): boolean => {
      if (e.k === "calc") return visit(e.e);
      if (e.k === "bin") return visit(e.a) || visit(e.b);
      if (e.k !== "call") return false;
      if (e.kind === "label") return true;
      if (e.kind === "cmd" && (MOVES.has(e.name) || e.name === "jump")) return true;
      const callee = e.kind === "proc" ? this.own.world.scripts.get(`proc,${e.name}`) : undefined;
      return (callee !== undefined && this.own.moves(callee)) || e.args.some(visit);
    };
    return body.some((st) => {
      if (st.s === "return" || st.s === "set") return true;
      if (st.s === "expr") return visit(st.e);
      if (st.s === "if") return visit(st.c) || this.matters(st.a) || this.matters(st.b);
      if (st.s === "while") return this.matters(st.a);
      return st.cases.some((c) => this.matters(c.body));
    });
  }

  private test(e: Expr, locals: Map<string, Value>, worth: () => boolean): boolean {
    if (e.k === "bin" && e.op === "&") return this.test(e.a, locals, worth) && this.test(e.b, locals, worth);
    if (e.k === "bin" && e.op === "|") return this.test(e.a, locals, worth) || this.test(e.b, locals, worth);
    if (e.k === "bin") {
      const a = this.eval(e.a, locals);
      const b = this.eval(e.b, locals);
      if ((a instanceof Tagged && a.kind === "unknown") || (b instanceof Tagged && b.kind === "unknown")) {
        if (!worth()) return false;
        this.doubt(a, b);
        return this.fork(2) === 1;
      }
      return this.compare(e.op, a, b);
    }
    const v = this.eval(e, locals);
    return v === true || v === 1;
  }

  private compare(op: string, a: Value, b: Value): boolean {
    if (b instanceof Tagged && !(a instanceof Tagged)) {
      const flip: Record<string, string> = { "<": ">", ">": "<", "<=": ">=", ">=": "<=" };
      return this.compare(flip[op] ?? op, b, a);
    }
    const plain = (v: Value): number | string | null => (v instanceof Tagged ? v.n : v === true ? 1 : v === false ? 0 : v);
    const decide = (x: number | string | null, y: number | string | null): boolean => {
      // `null` is -1 to the engine.
      const l = x === null || x === "null" ? -1 : x;
      const r = y === null || y === "null" ? -1 : y;
      if (op === "=") return l === r;
      if (op === "!") return l !== r;
      const [m, n] = [Number(l), Number(r)];
      return op === "<" ? m < n : op === ">" ? m > n : op === "<=" ? m <= n : m >= n;
    };
    if (!(a instanceof Tagged)) return decide(plain(a), plain(b));
    const n = Number(plain(b) ?? 0);
    switch (a.kind) {
      case "stat": {
        // 99 passes; what it had to pass is the requirement.
        const need = op === "<" || op === ">=" ? n : op === "<=" || op === ">" ? n + 1 : 0;
        if (need > 1 && a.name !== "hitpoints" && need <= 99) this.needs.stats[a.name] = Math.max(this.needs.stats[a.name] ?? 1, need);
        return decide(99, n);
      }
      case "inv": {
        let has = this.carried.get(a.name);
        if (has === undefined) {
          has = this.fork(2) === 1;
          this.carried.set(a.name, has);
        }
        const need = op === "<" || op === ">=" ? n : op === "=" && n > 0 ? n : n + 1;
        if (has) this.needs.items[a.name] = Math.max(this.needs.items[a.name] ?? 0, need);
        return decide(has ? (op === "=" && n > 0 ? n : 0x7fffff) : 0, n);
      }
      case "quest": {
        const whenDone = decide(this.finished(a.name), n);
        const whenFresh = decide(0, n);
        const now = this.stage === "fresh" ? whenFresh : whenDone;
        if (whenDone !== whenFresh) this.needs.quests[a.name] = this.stage !== "fresh";
        return now;
      }
      case "wild": {
        if (op === ">" || op === ">=") this.needs.wildMax = Math.min(this.needs.wildMax ?? 99, op === ">" ? n : n - 1);
        return decide(0, n);
      }
      case "random":
        // The usual roll: not the one-in-n.
        return op === "!" ? true : op === "=" ? false : op === ">" || op === ">=";
      case "members": {
        this.needs.members = true;
        return decide(1, n);
      }
      default:
        this.doubt(a);
        return this.fork(2) === 1;
    }
  }

  private eval(e: Expr, locals: Map<string, Value>): Value {
    return this.evalAll(e, locals)[0] ?? null;
  }

  private literal(text: string): Value {
    if (COORD.test(text)) return parseCoord(text);
    if (/^-?\d+$/.test(text)) return Number(text);
    if (/^0x[0-9a-f]+$/i.test(text)) return Number(text);
    if (text === "true" || text === "yes") return true;
    if (text === "false" || text === "no") return false;
    if (text === "null") return null;
    if (text.startsWith("^")) return this.constant(text.slice(1));
    return text;
  }

  private constant(name: string): Value {
    const text = this.own.world.constants.get(name);
    if (text === undefined) return unknown(`^${name}`);
    return this.literal(text.replace(/^"(.*)"$/, "$1"));
  }

  private finished(quest: string): number {
    const { questDone, questAfter } = this.own.world;
    return (this.stage === "after" ? questAfter.get(quest) : undefined) ?? questDone.get(quest) ?? 0;
  }

  private readVar(name: string): Value {
    const key = name.replace(/^\./, "");
    const set = this.vars.get(key);
    if (set !== undefined) return set;
    if (this.own.world.questDone.has(key)) return new Tagged("quest", key, this.stage === "fresh" ? 0 : this.finished(key));
    return 0;
  }

  private evalAll(e: Expr, locals: Map<string, Value>, statement = false): Value[] {
    switch (e.k) {
      case "num":
        return [e.v];
      case "str":
        return [e.v];
      case "const":
        return [this.constant(e.v)];
      case "var":
        return [this.readVar(e.v)];
      case "local":
        return [locals.get(e.v) ?? null];
      case "calc":
        return [this.eval(e.e, locals)];
      case "id":
        if (COORD.test(e.v) || /^(true|false|null)$/.test(e.v)) return [this.literal(e.v)];
        return this.command(e.v, [], [], locals, true);
      case "bin": {
        if (!e.op.startsWith("calc")) return [this.test(e, locals, () => true)];
        return [this.arith(e.op[4], this.eval(e.a, locals), this.eval(e.b, locals))];
      }
      case "call": {
        if (e.kind === "cmd") return this.command(e.name, e.args, e.more, locals, false);
        const key = e.name.replace(/^\./, "");
        const script = this.own.world.scripts.get(`${e.kind},${e.name}`) ?? this.own.world.scripts.get(`${e.kind},${key}`);
        const choice = e.kind === "proc" && /^p_choice\d/.test(e.name);
        const args = e.args.flatMap((a) => this.evalAll(a, locals));
        if (choice) {
          this.ticks++;
          const picks = args.filter((a): a is number => typeof a === "number");
          return [picks[this.fork(picks.length)] ?? UNKNOWN];
        }
        if (e.kind === "proc" && e.name === "wilderness_level") return [new Tagged("wild", "", 0)];
        const ready = e.kind === "proc" ? PREPARED[e.name] : undefined;
        if (ready) {
          if (ready.item) this.needs.items[ready.item] = 1;
          return [ready.value];
        }
        if (!script) return [unknown(`~${e.name}`)];
        if (e.kind === "label") {
          this.call(script, args);
          throw new Jump();
        }
        // Talk, sound and dress: nothing that moves anyone. A box to click past is a tick.
        if (statement && !this.own.moves(script)) {
          if (this.own.isPausing(script)) this.ticks++;
          return [];
        }
        return this.call(script, args);
      }
    }
  }

  private arith(op: string, a: Value, b: Value): Value {
    const num = (v: Value) => (v instanceof Tagged ? (v.kind === "stat" ? 99 : v.kind === "unknown" ? NaN : v.n) : v === true ? 1 : v === false ? 0 : Number(v ?? -1));
    const [x, y] = [num(a), num(b)];
    if (Number.isNaN(x) || Number.isNaN(y)) return UNKNOWN;
    switch (op) {
      case "+":
        return x + y;
      case "-":
        return x - y;
      case "*":
        return x * y;
      case "/":
        return y === 0 ? UNKNOWN : Math.trunc(x / y);
      case "%":
        return y === 0 ? UNKNOWN : x % y;
      case "&":
        return x & y;
      default:
        return x | y;
    }
  }

  private move(to: Value) {
    if (typeof to !== "number" || to < 0) {
      // Somewhere this can't work out: the run says nothing.
      throw new Dead();
    }
    this.at = to;
  }

  private command(raw: string, argExprs: Expr[], more: Expr[], locals: Map<string, Value>, bare: boolean): Value[] {
    const name = raw.replace(/^\./, "");
    const { loc, npc } = this.active;
    const world = this.own.world;

    // Loops over what is on a tile: nothing found, so the loop is passed by.
    if (/^(loc|npc|obj|huntnext|hunt|player)_?find(next|allzone|all|allany)?$/.test(name) && /next|all/.test(name)) return [false];

    const args = argExprs.flatMap((a) => this.evalAll(a, locals));
    const n = (i: number) => args[i];
    const config = (kind: "loc" | "npc" | "obj", id: Value) => (typeof id === "string" ? world.config(kind, id) : null);
    const param = (kind: "loc" | "npc" | "obj", id: Value, key: Value): Value => {
      const own = config(kind, id)?.params.get(String(key));
      const text = own ?? world.paramDefault(String(key));
      return text === null || text === undefined ? null : this.literal(text);
    };

    const lost = unknown(name);
    switch (name) {
      case "coord":
        return [this.at];
      case "loc_coord":
        return [loc?.coord ?? lost];
      case "loc_angle":
        return [loc?.angle ?? lost];
      case "loc_shape":
        return [loc ? (SHAPES[loc.shape] ?? `shape_${loc.shape}`) : lost];
      case "loc_type":
        return [loc?.name ?? lost];
      case "loc_category":
        return [loc ? (world.config("loc", loc.name)?.category ?? null) : lost];
      case "loc_param":
        return [loc ? param("loc", loc.name, n(0)) : lost];
      case "npc_coord":
        return [npc?.coord ?? lost];
      case "npc_type":
        return [npc?.name ?? lost];
      case "npc_category":
        return [npc ? (world.config("npc", npc.name)?.category ?? null) : lost];
      case "npc_param":
        return [npc ? param("npc", npc.name, n(0)) : lost];
      case "lc_param":
        return [param("loc", n(0), n(1))];
      case "nc_param":
        return [param("npc", n(0), n(1))];
      case "oc_param":
        return [param("obj", n(0), n(1))];
      case "lc_category":
        return [config("loc", n(0))?.category ?? null];
      case "oc_category":
        return [config("obj", n(0))?.category ?? null];

      case "movecoord": {
        const [c, dx, dy, dz] = args;
        if ([c, dx, dy, dz].some((v) => typeof v !== "number")) return [lost];
        const base = c as number;
        const level = levelOf(base) + (dy as number);
        if (level < 0 || level > 3) return [lost];
        return [packCoord(level, xOf(base) + (dx as number), zOf(base) + (dz as number))];
      }
      case "coordx":
        return [typeof n(0) === "number" ? xOf(n(0) as number) : lost];
      case "coordz":
        return [typeof n(0) === "number" ? zOf(n(0) as number) : lost];
      case "coordy":
        return [typeof n(0) === "number" ? levelOf(n(0) as number) : lost];
      case "distance": {
        const [a, b] = args;
        if (typeof a !== "number" || typeof b !== "number") return [lost];
        return [Math.max(Math.abs(xOf(a) - xOf(b)), Math.abs(zOf(a) - zOf(b)))];
      }
      case "inzone": {
        const [a, b, c] = args;
        if (typeof a !== "number" || typeof b !== "number" || typeof c !== "number") return [lost];
        const within = (f: (v: Coord) => number) => f(c) >= f(a) && f(c) <= f(b);
        return [within(levelOf) && within(xOf) && within(zOf)];
      }
      case "map_blocked":
        return [typeof n(0) === "number" ? world.blocked(n(0) as number) : lost];
      case "map_findsquare":
        // A spot near the square named: the square is as good a guess as any.
        return [n(0)];
      case "map_members":
        return [new Tagged("members", "", 1)];
      case "map_clock":
        return [1_000_000];

      case "add":
        return [this.arith("+", n(0), n(1))];
      case "sub":
        return [this.arith("-", n(0), n(1))];
      case "multiply":
        return [this.arith("*", n(0), n(1))];
      case "divide":
        return [this.arith("/", n(0), n(1))];
      case "modulo":
        return [this.arith("%", n(0), n(1))];
      case "scale":
        return [this.arith("/", this.arith("*", n(0), n(2)), n(1))];
      case "min":
      case "max":
        if (typeof n(0) !== "number" || typeof n(1) !== "number") return [lost];
        return [Math[name](n(0) as number, n(1) as number)];
      case "abs":
        return [typeof n(0) === "number" ? Math.abs(n(0) as number) : lost];
      case "testbit": {
        const v = n(0);
        const bit = Number(n(1));
        if (v instanceof Tagged) return [v.kind === "quest" ? ((v.n >> bit) & 1) === 1 : lost];
        return [typeof v === "number" ? ((v >> bit) & 1) === 1 : lost];
      }
      case "string_length":
        return [typeof n(0) === "string" ? (n(0) as string).length : 0];

      case "stat":
      case "stat_base":
        return [new Tagged("stat", String(n(0)), 99)];
      case "stat_random":
        return [true];
      case "random":
      case "randominc":
        // A roll worth trying again (a blade on a web) goes both ways; a rare one is not planned for.
        return typeof n(0) === "number" && (n(0) as number) <= 4 && name === "random" ? [this.fork(n(0) as number)] : [new Tagged("random", "", 1)];
      case "inv_total":
        return [new Tagged("inv", String(n(1)), 0)];
      case "inv_totalcat":
        // Of a kind of item: weapons at Entrana's dock. Nothing of the sort is carried.
        return [0];
      case "map_playercount":
        return [0];
      case "npc_range":
        return [1];
      case "getbit_range": {
        const v = n(0) instanceof Tagged ? (n(0) as Tagged).n : n(0);
        const [lo, hi] = [Number(n(1)), Number(n(2))];
        return [typeof v === "number" ? Math.floor(v / 2 ** lo) % 2 ** (hi - lo + 1) : lost];
      }
      case "last_useitem":
        return [this.active.item ?? lost];
      case "inv_freespace":
        return [28];
      case "inv_getobj":
        return [null];
      case "last_item":
        return [lost];
      case "gender":
        return [0];

      case "p_finduid":
      case "finduid":
      case "npc_find":
      case "npc_finduid":
      case "loc_find":
        return [true];
      case "npc_findexact":
        return [true];

      case "db_find": {
        const [table, column] = String(n(0)).split(":");
        this.rows = world.dbfind(table, column, n(1) as string | number);
        return [this.rows.length];
      }
      case "db_findnext":
        return [this.rows.shift() ?? null];
      case "db_getfieldcount": {
        const column = String(n(1)).split(":")[1];
        return [world.dbrow(String(n(0)))?.get(column)?.length ?? 0];
      }
      case "db_getfield": {
        const column = String(n(1)).split(":")[1];
        const row = world.dbrow(String(n(0)))?.get(column)?.[Number(n(2) ?? 0)];
        return row === undefined ? [null] : row.split(",").map((v) => this.literal(v.trim()));
      }

      case "p_telejump":
      case "p_teleport":
        this.move(n(0));
        return [];
      case "p_walk":
        // Walked, not jumped: the ticks are the tiles.
        if (typeof n(0) === "number") {
          const to = n(0) as number;
          this.ticks += Math.max(Math.abs(xOf(to) - xOf(this.at)), Math.abs(zOf(to) - zOf(this.at)));
        }
        this.move(n(0));
        return [];
      case "p_exactmove":
        this.move(n(1));
        return [];
      case "p_delay":
        this.ticks += (typeof n(0) === "number" ? (n(0) as number) : 0) + 1;
        return [];
      case "loc_del":
      case "loc_change":
        if (loc && !raw.startsWith(".")) {
          this.opened = true;
          if (name === "loc_change" && typeof n(0) === "string") this.became = n(0) as string;
        }
        return [];

      case "jump": {
        const label = world.scripts.get(`label,${String(n(0))}`);
        if (label) this.call(label, more.flatMap((m) => this.evalAll(m, locals)));
        throw new Jump();
      }
      case "gosub": {
        const proc = world.scripts.get(`proc,${String(n(0))}`);
        return proc ? this.call(proc, more.flatMap((m) => this.evalAll(m, locals))) : [];
      }
      case "queue":
      case "strongqueue":
      case "longqueue":
      case "weakqueue": {
        const script = world.scripts.get(`queue,${String(n(0))}`);
        if (script && this.own.moves(script)) {
          this.queued.push({ script, args: more.flatMap((m) => this.evalAll(m, locals)), delay: typeof n(1) === "number" ? (n(1) as number) : 0 });
        }
        return [];
      }
      case "if_openmain":
        if (typeof n(0) === "string") this.opensFace = n(0) as string;
        return [];
      case "p_logout":
        throw new Dead();
    }

    if (bare) {
      // A name: of an item, a label, a category. Only commands above are known to be values.
      return /^(last_|npc_|loc_|uid|self|displayname|afk_event|playercount)/.test(name) && !world.scripts.has(`label,${name}`) ? [unknown(name)] : [raw];
    }
    this.own.unknownCommands.set(name, (this.own.unknownCommands.get(name) ?? 0) + 1);
    return [unknown(name)];
  }
}
