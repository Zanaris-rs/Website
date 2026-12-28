/**
 * The content's text configs, read the way the route builder needs them:
 * blocks of `key=value` lines under a `[name]`, with repeats kept in order.
 * Shared by the worldnav and calculator generators.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export type Block = { name: string; file: string; keys: Map<string, string[]> };

export function walk(dir: string, ext: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // Cheats and debug scripts move players anywhere; they are not the game.
      if (entry.name !== "_test") walk(full, ext, out);
    } else if (entry.name.endsWith(ext)) {
      out.push(full);
    }
  }
  return out;
}

export function readBlocks(scripts: string, ext: string): Map<string, Block> {
  const blocks = new Map<string, Block>();
  for (const file of walk(scripts, ext)) {
    let block: Block | null = null;
    for (const raw of readFileSync(file, "utf8").split("\n")) {
      const line = raw.replace(/\r$/, "");
      if (line === "" || line.startsWith("//")) continue;
      const head = line.match(/^\[([^\]]+)\]/);
      if (head) {
        block = { name: head[1], file, keys: new Map() };
        blocks.set(head[1], block);
        continue;
      }
      const eq = line.indexOf("=");
      if (!block || eq === -1) continue;
      const key = line.slice(0, eq).trim();
      const list = block.keys.get(key) ?? [];
      list.push(line.slice(eq + 1).trim());
      block.keys.set(key, list);
    }
  }
  return blocks;
}

export function readConstants(scripts: string): Map<string, string> {
  const constants = new Map<string, string>();
  for (const file of walk(scripts, ".constant")) {
    for (const line of readFileSync(file, "utf8").split("\n")) {
      const m = line.match(/^\^([\w.+]+)\s*=\s*(.*?)\s*(?:\/\/.*)?$/);
      if (m) constants.set(m[1], m[2]);
    }
  }
  return constants;
}

/** `content/pack/<type>.pack`: id=name. */
export function readPack(content: string, type: string): string[] {
  const names: string[] = [];
  for (const line of readFileSync(path.join(content, "pack", `${type}.pack`), "utf8").split("\n")) {
    const eq = line.indexOf("=");
    if (eq > 0) names[Number(line.slice(0, eq))] = line.slice(eq + 1).trim();
  }
  return names;
}

export const first = (block: Block | undefined, key: string): string | null => block?.keys.get(key)?.[0] ?? null;

export function paramsOf(block: Block | undefined): Map<string, string> {
  const params = new Map<string, string>();
  for (const value of block?.keys.get("param") ?? []) {
    const comma = value.indexOf(",");
    params.set(value.slice(0, comma), value.slice(comma + 1));
  }
  return params;
}

export type Placed = { kind: "loc" | "npc"; name: string; x: number; z: number; level: number };

/** Everything the map files stand on the ground, but for items. */
export function* placed(content: string): Generator<Placed> {
  const names = { LOC: readPack(content, "loc"), NPC: readPack(content, "npc") };
  const maps = path.join(content, "maps");
  for (const file of readdirSync(maps).filter((f) => f.endsWith(".jm2")).sort()) {
    const [, mx, mz] = file.match(/^m(\d+)_(\d+)\.jm2$/)!.map(Number);
    const bridges = new Set<number>();
    let section = "";
    for (const line of readFileSync(path.join(maps, file), "utf8").split("\n")) {
      if (line.startsWith("====")) {
        section = line.replaceAll("=", "").trim();
        continue;
      }
      const m = line.match(/^(\d) (\d+) (\d+): (.*)$/);
      if (!m) continue;
      const [level, x, z] = [Number(m[1]), Number(m[2]), Number(m[3])];
      if (section === "MAP") {
        const flag = m[4].match(/(?:^| )f(\d+)/);
        if (level === 1 && flag && Number(flag[1]) & 2) bridges.add(x * 64 + z);
      } else if (section === "LOC" || section === "NPC") {
        const name = names[section][parseInt(m[4])];
        // A loc over a bridge is drawn, and walked, a floor down.
        const down = section === "LOC" && bridges.has(x * 64 + z) ? 1 : 0;
        if (name !== undefined) yield { kind: section === "LOC" ? "loc" : "npc", name, x: mx * 64 + x, z: mz * 64 + z, level: Math.max(0, level - down) };
      }
    }
  }
}
