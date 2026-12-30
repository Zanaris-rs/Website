/**
 * The world map's place names, for finding a place from outside the map.
 *
 *   lib/map/labels.json   each name the client letters on the map, where
 *
 * Read from `public/worldmap.jag` (its `labels.dat`) with the client's own
 * reader. The map pane letters the same names from the same file in its
 * worker (`worker.ts`); this list is what Go to searches, without starting it.
 * Run by ../update-worldmap.sh after it packs the jag, under bun.
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const client = path.resolve(process.env.CLIENT_DIR ?? ".cache/Client-TS");
const { default: JagFile } = await import(path.join(client, "src/io/JagFile.ts"));
const { default: Packet } = await import(path.join(client, "src/io/Packet.ts"));

const jag = new JagFile(new Uint8Array(readFileSync("public/worldmap.jag")));
const data = jag.read("labels.dat");
if (!data) throw new Error("public/worldmap.jag has no labels.dat");
const p = new Packet(data);

/** `near`: where a small place is, in words ("near Varrock", "in the Wilderness, level 23"). */
type Label = { name: string; x: number; z: number; size: number; near?: string };
const read: Label[] = [];
const count = p.g2();
for (let i = 0; i < count; i++) {
  // A "/" is where the client breaks the name onto a second line.
  const name = p.gjstr().replaceAll("/", " ").replace(/\s+/g, " ").trim();
  read.push({ name, x: p.g2(), z: p.g2(), size: p.g1() });
}
// "(due Jan-2005)" is a note under a name, not a place.
const labels = read.filter((l) => l.name !== "" && !l.name.startsWith("("));

// A small place says where it is: in the Wilderness, or near the nearest
// name lettered in the middle size, so two Chaos Temples are two places.
// Nothing when no town is close.
const towns = labels.filter((l) => l.size === 1);
// From the second level up: a name lettered on the ditch (Black Knights' Fortress) is south of it.
const wild = (l: Label) => l.x >= 2944 && l.x < 3392 && l.z >= 3528 && l.z < 3968;
const apart = (a: Label, b: Label) => Math.hypot(a.x - b.x, a.z - b.z);
for (const l of labels) {
  if (l.size !== 0) continue;
  if (wild(l)) {
    l.near = `in the Wilderness, level ${Math.floor((l.z - 3520) / 8) + 1}`;
    continue;
  }
  const town = towns.reduce<Label | null>((a, b) => (a === null || apart(b, l) < apart(a, l) ? b : a), null);
  if (town && apart(town, l) <= 160) l.near = `near ${town.name}`;
}
labels.sort((a, b) => a.name.localeCompare(b.name) || a.x - b.x || a.z - b.z);
writeFileSync("lib/map/labels.json", `[\n${labels.map((l) => JSON.stringify(l)).join(",\n")}\n]\n`);
console.log(`wrote    lib/map/labels.json (${labels.length} names)`);
