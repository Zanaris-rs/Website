import { describe, expect, it } from "vitest";

import { readCoord, readScripts, scriptSpawns, type Spot } from "./spawned";

const placedNpcs: Record<string, Spot[]> = { vanstrom: [[3503, 3477, 0]], ghast: [[3401, 3361, 0], [3404, 3371, 0]], shadow: [[3474, 3280, 0]], jossik: [[2518, 4633, 0]] };
const placedLocs: Record<string, Spot[]> = { fire_door: [[2646, 9866, 0]], door: Array.from({ length: 20 }, (_, i): Spot => [i, i, 0]) };
const stands = (kind: "npc" | "loc", name: string) => (kind === "npc" ? placedNpcs : placedLocs)[name] ?? [];
const names: Record<string, string> = { vanstrom: "Vanstrom Klause", ghast: "Ghast", shadow: "Loar Shadow", jossik: "Jossik" };
const spawns = (files: string[], next: [string, string][] = []) => scriptSpawns(files, stands, next, (n) => !(n in placedNpcs), (n) => names[n] ?? null);

describe("where scripts bring npcs", () => {
  it("reads a square written in a script", () => {
    expect(readCoord("0_54_153_50_42")).toEqual([54 * 64 + 50, 153 * 64 + 42, 0]);
    expect(readCoord("coord")).toBeNull();
    const got = spawns(["[opnpc1,ghast]\nnpc_add(0_54_153_50_42, hellhound, 1000);"]);
    expect(got.get("hellhound")).toEqual({ at: [[3506, 9834, 0]], how: "spawns" });
  });

  it("puts one an npc changes into where that npc stands, through labels and procs", () => {
    const got = spawns([
      "[opnpc1,vanstrom]\nnpc_changetype(stranger, 50);",
      "[opnpcu,ghast]\n@pouch;\n[label,pouch]\n~shine;\n[proc,shine]\nmes(\"@dbl@ no label here\");\nnpc_changetype(ghast_vis, 500);",
    ]);
    expect(got.get("stranger")).toEqual({ at: [[3503, 3477, 0]], how: "changes", from: "Vanstrom Klause" });
    expect(got.get("ghast_vis")).toEqual({ at: placedNpcs.ghast, how: "changes", from: "Ghast" });
    expect(got.has("dbl")).toBe(false);
  });

  it("follows a config's next type, and chains of changes", () => {
    const got = spawns(["[ai_queue3,shade]\nnpc_changetype(shade_angry, 10);"], [["shadow", "shade"]]);
    expect(got.get("shade")).toMatchObject({ at: [[3474, 3280, 0]], from: "Loar Shadow" });
    expect(got.get("shade_angry")?.at).toEqual([[3474, 3280, 0]]);
  });

  it("puts one added beside a loc there, unless the loc is everywhere", () => {
    const got = spawns(["[oploc1,fire_door]\nnpc_add(map_findsquare(coord, 1, 3, ^x), warrior, 100);", "[oploc1,door]\nnpc_add(coord, ghost, 100);"]);
    expect(got.get("warrior")?.at).toEqual([[2646, 9866, 0]]);
    expect(got.has("ghost")).toBe(false);
  });

  it("places nothing a player's action alone brings, anywhere", () => {
    const got = spawns(["[opheld1,toad]\nnpc_add(coord, bloated_toad, 100);\n[ai_queue4,bloated_toad]\n~spawn_chompy(npc_coord);\n[proc,spawn_chompy](coord $c)\nnpc_add($c, chompy_bird, 100);"]);
    expect(got.size).toBe(0);
  });

  it("names no one as changing once the script acts on another npc", () => {
    const got = spawns(["[opnpc1,jossik]\nnpc_add(0_39_72_22_25, dagannoth, 100);\nnpc_changetype(dagannoth_big, 10);"]);
    expect(got.get("dagannoth_big")).toEqual({ at: [[2518, 4633, 0]], how: "changes" });
    expect(readScripts("[opnpc1,a]\n.npc_changetype(b, 1);")[0].changes).toEqual([{ name: "b", sure: false }]);
  });
});
