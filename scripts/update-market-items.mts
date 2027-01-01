/**
 * `npm run market:update` — rebuild `lib/market/tradeable.json`, the items a
 * player may list on `/market`: every object the game lets players trade,
 * as the ids the market stores (never a bank note; the site folds a note to
 * its item before it gets here).
 *
 *   CONTENT_DIR=../Content npm run market:update
 *
 * An object is listable when:
 *   - it is not a note (`cert_*`);
 *   - it has a name in `lib/items/names.json` (the client draws it);
 *   - its config does not say `tradeable=no` (or `false`) and has no
 *     `dummyitem` line — the rule `scripts/update-ground-items.mts` uses,
 *     which is the packer's;
 *   - it is not coins: a price is in coins, so coins for coins is no offer.
 *
 * Re-run after a content bump and commit the result. The output is sorted
 * and has no timestamp, so an unchanged content tree leaves `git status`
 * clean.
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const CONTENT_DIR = process.env.CONTENT_DIR ?? "../Content";
const OUT = process.env.OUT ?? "lib/market/tradeable.json";
const COINS = "coins";

const read = (file: string) => readFileSync(file, "utf8");

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

const names: Record<string, string> = JSON.parse(read("lib/items/names.json"));

const debugnames = new Map<number, string>();
for (const line of read(path.join(CONTENT_DIR, "pack/obj.pack")).split("\n")) {
  const match = /^(\d+)=(\S+)$/.exec(line.trim());
  if (match) debugnames.set(Number(match[1]), match[2]);
}
if (debugnames.size === 0) fail("obj.pack has no ids");

function objFiles(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) objFiles(full, found);
    else if (entry.name.endsWith(".obj")) found.push(full);
  }
  return found;
}

/** debugname -> whether its config lets players trade it. */
const tradeable = new Map<string, boolean>();
for (const file of objFiles(path.join(CONTENT_DIR, "scripts"))) {
  let current: string | null = null;
  for (const raw of read(file).split("\n")) {
    const line = raw.trim();
    const header = /^\[(\S+)\]$/.exec(line);
    if (header) {
      current = header[1];
      tradeable.set(current, true);
      continue;
    }
    if (current === null || line.startsWith("//")) continue;
    if (line === "tradeable=no" || line === "tradeable=false" || line.startsWith("dummyitem=")) {
      tradeable.set(current, false);
    }
  }
}

const ids: number[] = [];
let untradeable = 0;
for (const [id, debugname] of [...debugnames].sort((a, b) => a[0] - b[0])) {
  if (debugname.startsWith("cert_") || debugname === COINS) continue;
  if (names[String(id)] === undefined) continue;
  const ok = tradeable.get(debugname);
  if (ok === undefined) continue;
  if (!ok) {
    untradeable++;
    continue;
  }
  ids.push(id);
}

writeFileSync(OUT, `${JSON.stringify(ids)}\n`);
console.log(`listable: ${ids.length}; untradeable: ${untradeable}; wrote ${OUT}`);
