/**
 * What the calculators know about the game, read from the content's configs:
 *
 *   lib/calc/xp.json     what each action in each skill pays, and its level
 *   lib/calc/gear.json   everything worn or wielded, with its bonuses
 *   lib/calc/npcs.json   everything that can be attacked: its stats, where it
 *                        stands and what it drops on average (./loot.ts)
 *   lib/calc/spells.json combat spells: level, max hit, base XP
 *   lib/drops/drops.json every monster's drop table, with the exact chance of
 *                        each drop (./loot.ts), keyed by the ids in npcs.json
 *
 * The formulas are in lib/calc/combat.ts; the check at the end fails if the
 * scripts they were copied from have changed since.
 *
 *   npm run calculators:update      CONTENT_DIR defaults to ../Content
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

import { dropsOf, lootOf, type Drops } from "./loot";
import { first, paramsOf, placed, readBlocks, readConstants, readPack, walk, type Block } from "./worldnav/configs";

const CONTENT = path.resolve(process.env.CONTENT_DIR ?? "../Content");
const SCRIPTS = path.join(CONTENT, "scripts");

const objs = readBlocks(SCRIPTS, ".obj");
const npcs = readBlocks(SCRIPTS, ".npc");
const rows = readBlocks(SCRIPTS, ".dbrow");
const structs = readBlocks(SCRIPTS, ".struct");
const constants = readConstants(SCRIPTS);
const objIds = new Map(readPack(CONTENT, "obj").map((name, id) => [name, id]));
const names = JSON.parse(readFileSync("lib/items/names.json", "utf8")) as Record<string, string>;

const nameOf = (obj: string) => first(objs.get(obj), "name") ?? obj;
const idOf = (obj: string) => {
  const id = objIds.get(obj);
  if (id === undefined) throw new Error(`no such item: ${obj}`);
  return id;
};
const members = (obj: string | undefined) => first(objs.get(obj ?? ""), "members") === "yes";
const data = (row: Block, column: string) => {
  const line = (row.keys.get("data") ?? []).find((d) => d.startsWith(`${column},`));
  return line === undefined ? null : line.slice(column.length + 1);
};
const table = (name: string) => [...rows.values()].filter((row) => first(row, "table") === name);
const number = (value: string | null | undefined, what: string) => {
  const n = Number(value);
  if (value == null || !Number.isFinite(n)) throw new Error(`${what}: not a number: ${value}`);
  return n;
};
const source = (file: string) => readFileSync(path.join(SCRIPTS, file), "utf8");

/* --- XP ------------------------------------------------------------------- */

/** XP is in tenths, as the scripts count it. */
type Action = { name: string; item: number | null; level: number; xp: number; members: boolean; group?: string; at?: [number, number] };
const xp: Record<string, Action[]> = {};
const add = (skill: string, a: { name: string; item?: string; level: number; xp: number; members?: boolean; group?: string; at?: [number, number] }) => {
  if (!(a.xp > 0)) return;
  (xp[skill] ??= []).push({
    name: a.name,
    item: a.item ? idOf(a.item) : null,
    level: Math.max(1, a.level),
    xp: a.xp,
    members: a.members ?? (a.item ? members(a.item) : false),
    ...(a.group ? { group: a.group } : {}),
    ...(a.at ? { at: a.at } : {}),
  });
};

for (const row of table("woodcutting_trees")) {
  if (row.name === "jungle_tree_table" || row.name === "burnt_tree_table") continue;
  const product = data(row, "product")!;
  const tree = row.name.replace(/_tree_table$/, "").replaceAll("_", " ");
  add("woodcutting", { name: `${tree[0].toUpperCase()}${tree.slice(1)} tree`, item: product, level: number(data(row, "levelrequired"), row.name), xp: number(data(row, "productexp"), row.name) });
}
for (const [name, obj] of objs) {
  const p = paramsOf(obj);
  if (p.has("funeral_pyre_struct") && p.has("productexp")) add("firemaking", { name: nameOf(name), item: name, level: number(p.get("levelrequire") ?? "1", name), xp: number(p.get("productexp"), name), group: "Fires" });
  if (p.has("bone_exp")) add("prayer", { name: nameOf(name), item: name, level: 1, xp: number(p.get("bone_exp"), name), group: "Burying" });
  if (p.has("identified_herb_exp")) add("herblore", { name: `Identify ${nameOf(name).toLowerCase()}`, item: name, level: number(p.get("identified_herb_level") ?? p.get("levelrequire") ?? "3", name), xp: number(p.get("identified_herb_exp"), name), members: true, group: "Identifying" });
}
for (const row of table("mining_table")) {
  const ore = data(row, "rock_output");
  if (!ore || nameOf(ore) === "Rock") continue;
  add("mining", { name: nameOf(ore), item: ore, level: number(data(row, "rock_level"), row.name), xp: number(data(row, "rock_exp"), row.name) });
}

// A spot's first fish needs the level the spot asks for; the second is only
// rolled above a level of its own.
const fishLevels = new Map<string, number>();
for (const file of walk(path.join(SCRIPTS, "skill_fishing/scripts/fishing_spots"), ".rs2")) {
  for (const label of readFileSync(file, "utf8").split(/^(?=\[)/m)) {
    let spot = 1;
    let second = 0;
    for (const m of label.matchAll(/stat\(fishing\) (<|>|>=) (\d+)|fish_roll(?:_loc)?\((\w+), (\w+)/g)) {
      if (m[1] === "<") spot = Number(m[2]);
      else if (m[1]) second = Number(m[2]) + (m[1] === ">" ? 1 : 0);
      else {
        fishLevels.set(m[3], Math.max(fishLevels.get(m[3]) ?? 1, spot));
        if (m[4] !== "null") {
          if (!second) throw new Error(`${m[4]}: no level for the second fish`);
          fishLevels.set(m[4], second);
        }
      }
    }
  }
}
// The rest are written another way: these lines, or the build stops.
const wrote = (file: string, ...text: string[]) => {
  const flat = source(file).replace(/\s+/g, " ");
  for (const t of text) if (!flat.includes(t)) throw new Error(`${file} no longer says: ${t}`);
};
const SPOTS = "skill_fishing/scripts/fishing_spots";
wrote(`${SPOTS}/lavafish.rs2`, "if (stat(fishing) < 53)");
fishLevels.set("raw_lava_eel", 53);
wrote(`${SPOTS}/memberfish.rs2`, "if (stat(fishing) < 16)", "if ($level < 23)", "if ($level < 46)", "stat_advance(fishing, 200)", "stat_advance(fishing, 450)", "stat_advance(fishing, 1000)");
add("fishing", { name: "Raw mackerel", item: "raw_mackerel", level: 16, xp: 200 });
add("fishing", { name: "Raw cod", item: "raw_cod", level: 23, xp: 450 });
add("fishing", { name: "Raw bass", item: "raw_bass", level: 46, xp: 1000 });
wrote(`${SPOTS}/tbwt.rs2`, "if (stat(fishing) < 65)", "stat_advance(fishing, 50)", "stat_advance(fishing, 1050)");
add("fishing", { name: "Raw karambwanji", item: "tbwt_raw_karambwanji", level: 5, xp: 50 });
add("fishing", { name: "Raw karambwan", item: "tbwt_raw_karambwan", level: 65, xp: 1050 });

// A whole lap, bonus and all, with nothing fallen off.
const COURSES = "skill_agility/scripts";
wrote(`${COURSES}/gnome_course.rs2`, "agility_climb_up(50", "stat_advance(agility, 390)", "%gnome_course_progress = 7");
add("agility", { name: "Gnome Stronghold course, one lap", level: 1, xp: 5 * 75 + 2 * 50 + 390, members: true, group: "Courses" });
wrote(`${COURSES}/barbarian_course.rs2`, "stat(agility) < 35", "stat_advance(agility, 420)", "%barbarian_course_progress = 5");
add("agility", { name: "Barbarian Outpost course, one lap", level: 35, xp: 200 + 125 + 75 + 200 + 3 * 125 + 420, members: true, group: "Courses" });
wrote(`${COURSES}/wilderness_course.rs2`, "stat(agility) < 52", "stat_advance(agility, 4989)", "%wilderness_course_progress = 5");
add("agility", { name: "Wilderness course, one lap", level: 52, xp: 125 + 3 * 200 + 4989, members: true, group: "Courses" });

for (const [fish, level] of fishLevels) {
  const struct = structs.get(paramsOf(objs.get(fish)).get("fishing_struct") ?? "");
  add("fishing", { name: nameOf(fish), item: fish, level, xp: number(paramsOf(struct).get("productexp"), fish) });
}

for (const row of table("cooking_generic")) add("cooking", { name: nameOf(data(row, "cooked")!), item: data(row, "cooked")!, level: number(data(row, "levelrequired") ?? "1", row.name), xp: number(data(row, "experience") ?? "0", row.name) });

for (const [name, struct] of structs) {
  const p = paramsOf(struct);
  const level = number(p.get("levelrequired") ?? p.get("levelrequire") ?? "1", name);
  const product = p.get("product");
  if (name.startsWith("smelting_")) add("smithing", { name: nameOf(product!), item: product!, level, xp: number(p.get("productexp"), name), group: "Smelting" });
  const crafting: [string, string][] = [
    ["/glass/", "Glass"],
    ["/jewellery/", "Jewellery"],
    ["/battlestaves/", "Battlestaves"],
    ["/studded/", "Leather"],
    ["/spinning/", "Spinning"],
  ];
  if (struct.file.includes("skill_crafting") && product && p.has("productexp")) {
    for (const [dir, group] of crafting) if (struct.file.includes(dir)) add("crafting", { name: nameOf(product), item: product, level, xp: number(p.get("productexp"), name), group });
  }
  if (struct.file.includes("/pottery/") && product) add("crafting", { name: `${nameOf(product)} (shaped and fired)`, item: product, level, xp: number(p.get("processexp"), name) + number(p.get("productexp"), name), group: "Pottery" });
  if (p.has("brew_potion_exp")) add("herblore", { name: nameOf(p.get("brew_potion_mixture")!), item: p.get("brew_potion_mixture")!, level: number(p.get("brew_potion_level") ?? "3", name), xp: number(p.get("brew_potion_exp"), name), members: true, group: "Potions" });
  if (struct.file.includes("/pizza/") && product) add("cooking", { name: `${nameOf(product)} (topping)`, item: product, level, xp: number(p.get("productexp"), name) });
}
for (const row of table("craft_leather_table")) add("crafting", { name: nameOf(data(row, "product")!), item: data(row, "product")!, level: number(data(row, "levelrequired"), row.name), xp: number(data(row, "productexp"), row.name), group: "Leather" });
for (const row of table("gem_cutting_table")) add("crafting", { name: `Cut ${nameOf(data(row, "cut_gem")!).toLowerCase()}`, item: data(row, "cut_gem")!, level: number(data(row, "level"), row.name), xp: number(data(row, "experience"), row.name), group: "Gems" });

const barXp = new Map<string, number>();
for (const [name, struct] of structs) if (name.startsWith("smithing_")) barXp.set(paramsOf(struct).get("namedobj")!, number(paramsOf(struct).get("xpperbar"), name));
for (const row of table("smithing")) {
  const bars = number(data(row, "bar_amount"), row.name);
  const per = barXp.get(data(row, "bar")!);
  if (per === undefined) continue;
  const made = number(data(row, "product_amount") ?? "1", row.name);
  const product = data(row, "product")!;
  add("smithing", { name: `${nameOf(product)}${made > 1 ? ` ×${made}` : ""} (${bars} bar${bars > 1 ? "s" : ""})`, item: product, level: number(data(row, "levelrequired"), row.name), xp: bars * per, group: nameOf(data(row, "bar")!).replace(/ bar$/i, "") });
}

for (const row of table("fletch_bow_table")) {
  const log = data(row, "log")!;
  if (data(row, "shafts")) add("fletching", { name: `Arrow shafts ×${data(row, "shafts")}`, item: "arrow_shaft", level: 1, xp: 5 * number(data(row, "shafts"), row.name), members: true, group: "Cutting" });
  for (const bow of ["shortbow", "longbow"]) {
    const [product, level, amount] = (data(row, bow) ?? "").split(",");
    if (product) add("fletching", { name: `Cut ${nameOf(product).toLowerCase()} from ${nameOf(log).toLowerCase()}`, item: product, level: number(level, row.name), xp: number(amount, row.name), members: true, group: "Cutting" });
  }
}
for (const row of table("fletching_table")) {
  const [product, count] = data(row, "product")!.split(",");
  const group = row.name.startsWith("stringing") ? "Stringing" : row.name.includes("dart") ? "Darts" : row.name.includes("arrow") ? "Arrows" : "Bolts";
  // Cutting tips pays once for the lot; heads, darts and bolt tips pay for each.
  const once = group === "Stringing" || row.name.endsWith("_tips");
  add("fletching", { name: `${nameOf(product)}${once && Number(count) > 1 ? ` ×${count}` : ""}`, item: product, level: number(data(row, "level"), row.name), xp: number(data(row, "experience"), row.name), members: true, group });
}
for (const row of table("runecraft_table")) add("runecraft", { name: nameOf(data(row, "rune")!), item: data(row, "rune")!, level: number(data(row, "level"), row.name), xp: number(data(row, "experience"), row.name), members: true });

const npcName = (npc: string) => first(npcs.get(npc), "name") ?? npc;
for (const row of table("pickpocket")) add("thieving", { name: npcName(data(row, "npc")!), level: number(data(row, "level"), row.name), xp: number(data(row, "experience"), row.name), members: true, group: "Pickpocketing" });
for (const row of table("stealing")) {
  const stall = data(row, "stall")!;
  add("thieving", { name: `${stall[0].toUpperCase()}${stall.slice(1)}`, level: number(data(row, "level"), row.name), xp: number(data(row, "experience"), row.name), members: true, group: "Stalls" });
}


/* --- the less usual ways ---------------------------------------------------
   Written into scripts rather than tables, so each is checked against the
   lines it was read from. Quest rewards and steps done once are left out. */

const where = new Map<string, [number, number]>();
for (const p of placed(CONTENT)) if (p.kind === "loc" && !where.has(p.name)) where.set(p.name, [p.x, p.z]);

/** Doors have no names of their own: the place the world map gives each. */
const DOORS: Readonly<Record<string, string>> = {
  loc_2550: "Door in East Ardougne",
  loc_2551: "Door in East Ardougne",
  loc_2556: "Door in East Ardougne",
  loc_2554: "Door north of East Ardougne",
  east_ardy_sewer_gate_north: "Gate under East Ardougne",
  east_ardy_sewer_gate_south: "Gate under East Ardougne",
  loc_2555: "Door in Ardougne Castle",
  loc_2557: "Door in the Wilderness",
  loc_2558: "Door to the Pirates’ Hideout",
  loc_2559: "Door under Yanille",
};
for (const row of table("locked_door")) {
  const loc = data(row, "loc")!;
  if (!DOORS[loc]) throw new Error(`${loc}: a new door to pick; where is it?`);
  const pick = (data(row, "tool") ?? "").includes("lockpick");
  add("thieving", { name: `${DOORS[loc]}${pick ? " (lockpick)" : ""}`, item: pick ? "lockpick" : undefined, level: number(data(row, "level"), row.name), xp: number(data(row, "experience"), row.name), members: true, group: "Doors", at: where.get(loc) });
}
for (const row of table("trapped_chest")) {
  const loc = data(row, "loc")!;
  const [loot, count] = data(row, "loot")!.split(",");
  const castle = loc.includes("ardougne") || number(data(row, "level"), row.name) === 72;
  add("thieving", { name: castle ? "Chest in Ardougne Castle" : `${loot === "coins" ? `${count} coins` : nameOf(loot)} chest`, item: loot, level: number(data(row, "level"), row.name), xp: number(data(row, "experience"), row.name), members: true, group: "Chests", at: where.get(loc) });
}
wrote("areas/area_yanille/scripts/ogre_trader.rs2", "if (stat(thieving) < 15)", "stat_advance(thieving, 65)");
add("thieving", { name: "Rock cake stall", item: "rockcake", level: 15, xp: 65, members: true, group: "Stalls" });
wrote("quests/quest_itexam/scripts/digsite_workman.rs2", "if (stat(thieving) < 25)", "stat_advance(thieving, 104)");
add("thieving", { name: "Digsite workman", level: 25, xp: 104, members: true, group: "Pickpocketing" });
for (const m of source("quests/quest_mm/scripts/aa_market.rs2").matchAll(/\[oploc2,(mm_stall_(\w+))\]\s+@attempt_steal_aa_stall\((\d+), \d+, \d+, (\d+)/g)) {
  add("thieving", { name: `Ape Atoll ${m[2]} stall`, level: Number(m[3]), xp: Number(m[4]), members: true, group: "Stalls", at: where.get(m[1]) });
}

const SHORTCUTS = "skill_agility/scripts/shortcuts.rs2";
wrote(SHORTCUTS, "[oploc1,watchshortcut] if(stat(agility) < 5)", "stat_advance(agility, 250)", "[oploc1,mine_log_balance1] if(stat(agility) < 20)", "stat_advance(agility, 85)", "stat_advance(agility, 40)", "stat(agility) < 10)", "stat_advance(agility, 30)", "stat_advance(agility, 200)");
const shortcut = (name: string, loc: string, level: number, xp: number) => {
  if (!where.has(loc)) throw new Error(`${loc} is not on the map`);
  add("agility", { name, level, xp, members: true, group: "Shortcuts", at: where.get(loc) });
};
shortcut("Yanille wall", "watchshortcut", 5, 250);
shortcut("Log across the river by the coal trucks", "mine_log_balance1", 20, 85);
shortcut("Log on Karamja", "zq_logbalance", 1, 40);
shortcut("Rope swing to a small island", "tree_ropeswing1", 10, 30);
for (const [name, loc, file] of [["Monkeybars under Edgeville", "loc_2320", "skill_agility/configs/shortcuts.loc"], ["Monkeybars under Yanille", "YANILLE", "areas/area_yanille/configs/agility_dungeon.loc"]] as const) {
  const block = [...source(file).matchAll(/^\[(\w+)\]([^[]*)/gm)].find((m) => m[2].includes("category=monkeybars") && (loc === "YANILLE" || m[1] === loc));
  const level = /agil_level_req,(\d+)/.exec(block?.[2] ?? "")?.[1];
  if (!block || !level) throw new Error(`${name}: no longer there`);
  shortcut(name, block[1], Number(level), 200);
}
const YANILLE = "areas/area_yanille/scripts/agility_dungeon.rs2";
wrote(YANILLE, "if(stat(agility) < 49)", "stat_advance(agility, 75)", "if(stat(agility) < 40)", "stat_advance(agility, 225)", "[oploc1,climbingcaverocks1] if(stat(agility) < 67)", "~agility_climb_up(55,");
const triggers = [...source(YANILLE).matchAll(/^\[oploc1,(\w+)\]/gm)].map((m) => m[1]);
shortcut("Pipe under Yanille", triggers[0], 49, 75);
shortcut("Ledge under Yanille", triggers[1], 40, 225);
shortcut("Rubble under Yanille", "climbingcaverocks1", 67, 55);
const BRIMHAVEN = "areas/area_karamja/scripts/karam_dungeon.rs2";
wrote(BRIMHAVEN, "[oploc1,karam_dungeon_stone1] if(stat(agility) < 12)", "stat_advance(agility, 75)", "if(stat(agility) < 30)", "stat_advance(agility, 100)", "if(stat(agility) < 34)", "if(stat(agility) < 22)", "stat_advance(agility, 85)");
shortcut("Stepping stones in the Karamja dungeon", "karam_dungeon_stone1", 12, 75);
shortcut("Pipe in the Karamja dungeon", "karam_dungeon_pipe2", 22, 85);
shortcut("Log in the Karamja dungeon", [...source(BRIMHAVEN).matchAll(/^\[oploc1,(\w+)\]/gm)].map((m) => m[1]).find((l) => /log/.test(l))!, 30, 100);
shortcut("Far pipe in the Karamja dungeon", "karam_dungeon_pipe", 34, 100);
wrote("quests/quest_itwatchtower/scripts/quest_itwatchtower.rs2", "[oploc1,loc_2299] if(stat(agility) < 18)", "~agility_climb_up(310,");
shortcut("Watchtower wall", "loc_2299", 18, 310);
wrote("quests/quest_druidspirit/scripts/quest_druidspirit.rs2", "stat_advance(agility, 150)");
add("agility", { name: "Jump into Mort Myre’s grotto", level: 1, xp: 150, members: true, group: "Shortcuts", at: where.get("grotto_druidicspirit") });

const ARENA = "minigames/game_agilityarena/scripts";
for (const m of new Set([...source(`${ARENA}/agilityarena_tickettrader.rs2`).matchAll(/@agilityarena_buy_xp\((\d+), (\d+)\)/g)].map((m) => `${m[1]},${m[2]}`))) {
  const [tickets, amount] = m.split(",").map(Number);
  add("agility", { name: `${tickets.toLocaleString("en-GB")} arena ticket${tickets > 1 ? "s" : ""}`, item: "agilityarena_ticket", level: 1, xp: amount, members: true, group: "Agility Arena" });
}
wrote(`${ARENA}/agilityarena_zones.rs2`, "stat(agility) < 20)", "stat_advance(agility, 240)", "stat_advance(agility, 260)", "stat(agility) < 40)", "stat_advance(agility, 280)", "stat_advance(agility, 300)");
wrote(`${ARENA}/agilityarena.rs2`, "if(stat(agility) < 20)", ...[60, 80, 100, 120, 140, 160, 180, 200, 220].map((n) => `stat_advance(agility, ${n})`));
for (const [name, level, amount] of [["plank", 1, 60], ["low wall", 1, 80], ["balancing rope", 1, 100], ["log", 1, 120], ["monkeybars", 1, 140], ["ledge", 1, 160], ["pillars", 1, 180], ["rope swing", 1, 200], ["hand holds", 20, 220], ["floor spikes", 20, 240], ["pressure pad", 20, 260], ["spinning blades", 40, 280], ["dart trap", 40, 300]] as const) {
  add("agility", { name: `Arena ${name}`, level, xp: amount, members: true, group: "Agility Arena" });
}

// Mort'ton: oil on logs, then shade remains on the pyre they build.
const PYRES = [...structs.values()].filter((x) => paramsOf(x).has("pyre_log_output")).map((x) => ({ name: x.name, p: paramsOf(x) }));
for (const { name, p } of PYRES) {
  const logs = p.get("pyre_log_output")!;
  const level = number(p.get("pyre_level"), name);
  add("firemaking", { name: `Oil ${nameOf(name.replace(/^pyre_/, "")).toLowerCase()}`, item: logs, level, xp: number(p.get("pyre_create_experience"), name), members: true, group: "Pyres" });
  add("firemaking", { name: `Burn shades on ${nameOf(logs).toLowerCase()}`, item: logs, level, xp: number(p.get("pyre_fm_experience"), name), members: true, group: "Pyres" });
}
for (const [name, obj] of objs) {
  const base = paramsOf(obj).get("pyre_shade_exp");
  if (base) add("prayer", { name: `${nameOf(name)} on a pyre`, item: name, level: 1, xp: Number(base), members: true, group: "Pyres" });
}
wrote("minigames/game_mortton/scripts/flamtaer_temple.rs2", "stat_advance(firemaking, 1600)");
add("firemaking", { name: "Light the Flamtaer temple’s altar", level: 1, xp: 1600, members: true, group: "Pyres" });
wrote("quests/quest_druidspirit/scripts/ghast.rs2", "stat_advance(prayer, 300)");
add("prayer", { name: "Ghast, once a druid pouch has shown it", level: 1, xp: 300, members: true, group: "Other" });

const TRAWLER = "minigames/game_trawler/scripts/trawler_win.rs2";
wrote(TRAWLER, "if ($level < 15)", "$level >= 81 &", "$level >= 79 &", "$level >= 76 &", "$level >= 60 &", "$level >= 40 &", "$level >= 35 &");
for (const [fish, level] of [["raw_shrimp", 15], ["raw_sardine", 15], ["raw_anchovies", 15], ["raw_tuna", 35], ["raw_lobster", 40], ["raw_swordfish", 60], ["raw_shark", 76], ["raw_seaturtle", 79], ["raw_mantaray", 81]] as const) {
  const amount = new RegExp(`inv_add\\(trawler_rewardinv, ${fish}, 1\\);\\s+stat_advance\\(fishing, (\\d+)\\)`).exec(source(TRAWLER))?.[1];
  add("fishing", { name: nameOf(fish), item: fish, level, xp: number(amount, fish), members: true, group: "Trawler" });
}
for (const a of xp.fishing) a.group ??= "Catching";

const INV = "skill_cooking/scripts/cooking_inv/scripts";
wrote(`${INV}/wine/wine.rs2`, "if (stat(cooking) < 35)", "stat_advance(cooking, 1100)");
add("cooking", { name: "Jug of wine", item: "jug_wine", level: 35, xp: 1100, group: "By hand" });
wrote(`${INV}/ugthanki_kebab/ugthanki_kebab.rs2`, "stat_advance(cooking, 1200)");
add("cooking", { name: "Ugthanki kebab", item: "ugthanki_kebab", level: 1, xp: 1200, members: true, group: "By hand" });
wrote(`${INV}/cakes/cakes.rs2`, "if (stat(cooking) < 50)", "stat_advance(cooking, 300)");
add("cooking", { name: "Chocolate cake", item: "chocolate_cake", level: 50, xp: 300, group: "By hand" });
wrote("quests/quest_chompybird/scripts/raw_chompy.rs2", "if (stat(cooking) < 30)", "stat_advance(cooking, 140)");
add("cooking", { name: "Cooked chompy", item: "cooked_chompy", level: 30, xp: 140, members: true, group: "Fire or range" });
const GNOME = "skill_cooking/scripts/gnome_cooking";
wrote(`${GNOME}/gnome_battas.rs2`, "stat_advance(cooking, 600)");
wrote(`${GNOME}/gnome_bowls.rs2`, "stat_advance(cooking, 600)");
wrote(`${GNOME}/gnome_cocktail_finish.rs2`, "stat_advance(cooking, 600)");
wrote(`${GNOME}/gnome_food_finish.rs2`, "stat_advance(cooking, 300)");
add("cooking", { name: "Toad batta, finished", item: "toad_batta", level: 1, xp: 600, members: true, group: "Gnome dishes" });
add("cooking", { name: "Tangled toads’ legs, finished", item: "tangled_toads_legs", level: 1, xp: 600, members: true, group: "Gnome dishes" });
add("cooking", { name: "Any cocktail, finished", item: "premade_blurberry_special", level: 1, xp: 600, members: true, group: "Gnome dishes" });
add("cooking", { name: "Any other gnome dish, finished", item: "worm_crunchies", level: 1, xp: 300, members: true, group: "Gnome dishes" });
for (const a of xp.cooking) a.group ??= /half baked/i.test(a.name) ? "Gnome dishes" : a.name.endsWith("(topping)") ? "By hand" : "Fire or range";

const CRAFT = "skill_crafting/scripts";
wrote(`${CRAFT}/glass/glass.rs2`, "stat_advance(crafting, 200)");
add("crafting", { name: "Molten glass", item: "molten_glass", level: 1, xp: 200, members: true, group: "Glass" });
wrote(`${CRAFT}/jewellery/stringing.rs2`, "stat_advance(crafting, 40)");
add("crafting", { name: "String an amulet", item: "strung_gold_amulet", level: 1, xp: 40, group: "Jewellery" });
wrote(`${CRAFT}/dye_cape/dye_cape.rs2`, "stat_advance(crafting, 25)");
add("crafting", { name: "Dye a cape", item: "red_cape", level: 1, xp: 25, group: "Other" });
wrote(`${CRAFT}/snelm/snelm.rs2`, "if(stat(crafting) < 15)", "stat_advance(crafting, 325)");
add("crafting", { name: "Snelm", item: "snelm_round_swamp", level: 15, xp: 325, members: true, group: "Other" });
wrote("quests/quest_mortton/scripts/quest_mortton.rs2", "if (stat(crafting) < 12)", "stat_advance(crafting, 60)");
add("crafting", { name: "Limestone brick", item: "limestonebrick", level: 12, xp: 60, members: true, group: "Other" });

wrote("skill_fletching/scripts/arrows.rs2", "stat_advance(fletching, multiply($arrow_count, 10))");
add("fletching", { name: "Headless arrow", item: "headless_arrow", level: 1, xp: 10, members: true, group: "Arrows" });
wrote("skill_fletching/scripts/ogre_arrows.rs2", "if (stat(fletching) < 5)", "if (stat(crafting) < 5)", "stat_advance(fletching, multiply($shaft_count, 18))", "stat_advance(fletching, multiply($tip_count, 25))", "stat_advance(crafting, multiply($tip_count, 25))", "stat_advance(fletching, multiply($arrow_count, 15))", "stat_advance(fletching, multiply($arrow_count, 10))");
for (const [item, amount] of [["ogre_arrow_shaft", 18], ["wolfbone_arrowheads", 25], ["ogre_headless_arrow", 15], ["ogre_arrow", 10]] as const) add("fletching", { name: nameOf(item), item, level: 5, xp: amount, members: true, group: "Ogre arrows" });
add("crafting", { name: nameOf("wolfbone_arrowheads"), item: "wolfbone_arrowheads", level: 5, xp: 25, members: true, group: "Other" });

wrote("skill_smithing/scripts/smelting/cannonballs.rs2", "if (stat(smithing) < 35)", "inv_add(inv, mcannonball, 4)", "stat_advance(smithing, 375)");
add("smithing", { name: "Cannonball ×4 (1 bar)", item: "mcannonball", level: 35, xp: 375, members: true, group: "Smelting" });
wrote("skill_smithing/scripts/smithing/dragon_sq.rs2", "if (stat(smithing) < 60)", "stat_advance(smithing, 750)");
add("smithing", { name: "Dragon square shield, from its halves", item: "dragon_sq_shield", level: 60, xp: 750, members: true, group: "Other" });
wrote("areas/area_desert/scripts/kharidian_cactus.rs2", "stat_advance(woodcutting, 100)");
add("woodcutting", { name: "Desert cactus, for its water", item: "water_skin4", level: 1, xp: 100, members: true });

/* --- spells --------------------------------------------------------------- */

type Spell = { name: string; level: number; xp: number; max: number; members: boolean; staff: number | null; key: string };
const spells: Spell[] = [];
for (const row of table("magic_spell_table")) {
  const key = (data(row, "spell") ?? "").replace("^", "");
  if (/_npc$|_attack$/.test(key) || !data(row, "experience")) continue;
  const label = data(row, "name") ?? key.replace(/^(low|high)lvl/, "$1 level").replace(/lvl(\d)/, "level $1").replaceAll("_", " ").replace(/guthix|zamorak|saradomin/g, (god) => god[0].toUpperCase() + god.slice(1));
  const name = `${label[0].toUpperCase()}${label.slice(1)}`;
  const level = number(data(row, "levelrequired"), row.name);
  const base = number(data(row, "experience"), row.name);
  const max = data(row, "maxhit");
  add("magic", { name, level, xp: base, members: data(row, "members") === "true", group: max ? "Combat, before damage" : /teleport/.test(key) ? "Teleports" : /curse|weaken|confuse|vulnerability|enfeeble|stun/.test(key) ? "Curses" : "Other" });
  if (max) spells.push({ key, name, level, xp: base, max: number(max, row.name), members: data(row, "members") === "true", staff: data(row, "wornrequired") ? idOf(data(row, "wornrequired")!) : null });
}

for (const [skill, list] of Object.entries(xp)) {
  const seen = new Set<string>();
  // Two of a name that pay differently: the item list's own way of telling them apart.
  const count = new Map<string, Set<string>>();
  for (const a of list) if (a.item !== null) count.set(a.name, (count.get(a.name) ?? new Set()).add(`${a.level}|${a.xp}`));
  for (const a of list) {
    const apart = a.item === null ? undefined : names[a.item];
    if ((count.get(a.name)?.size ?? 0) > 1 && apart?.startsWith(a.name)) a.name = apart;
  }
  xp[skill] = list.filter((a) => {
    const key = `${a.name}|${a.level}|${a.xp}|${a.group}`;
    return !seen.has(key) && seen.add(key);
  }).sort((a, b) => a.level - b.level || a.xp - b.xp || (a.name < b.name ? -1 : 1));
}

/* --- gear ----------------------------------------------------------------- */

/** In the order of `[proc,equip_get_bonuses]`. */
const BONUSES = ["stabattack", "slashattack", "crushattack", "magicattack", "rangeattack", "stabdefence", "slashdefence", "crushdefence", "magicdefence", "rangedefence", "strengthbonus", "prayerbonus", "rangebonus"];

// `[opheld2,x] @levelrequire_attack_and_strength(10, 5, last_slot);`: the
// levels, in the order the label names the stats. One level can serve two.
const wears = new Map<string, Record<string, number>>();
// Some check a quest first, so the label may come lines below the trigger.
for (const block of walk(SCRIPTS, ".rs2").flatMap((f) => readFileSync(f, "utf8").replace(/\/\/.*$/gm, "").split(/^(?=\[)/m))) {
  const item = /^\[opheld2,(\w+)\]/.exec(block)?.[1];
  const label = /@levelrequire_(\w+)\(([^)]*)\)/.exec(block);
  if (!item || !label) continue;
  if (label[1] === "iban_staff") {
    // This one's levels are in the label itself.
    const body = readFileSync(path.join(SCRIPTS, "levelrequire/scripts/levelrequire.rs2"), "utf8").split("[label,levelrequire_iban_staff]")[1].split(/^\[/m)[0];
    const own = Object.fromEntries([...body.matchAll(/stat_base\((\w+)\) < (\d+)/g)].map((m) => [m[1], Number(m[2])]));
    if (Object.keys(own).length === 0) throw new Error("the levels Iban's staff asks for have moved");
    wears.set(item, own);
    continue;
  }
  const levels = label[2].split(",").map(Number).filter(Number.isFinite);
  const stats = label[1].match(/attack|strength|defence|ranged|magic/g) ?? (label[1] === "viking_quest_helm" ? ["defence"] : []);
  if (stats.length === 0) throw new Error(`${item}: levelrequire_${label[1]} names no stat`);
  const needs: Record<string, number> = {};
  stats.forEach((stat, i) => (needs[stat] = levels[i] ?? levels[0]));
  if (Object.values(needs).some((l) => l > 1)) wears.set(item, needs);
}

type Gear = { id: number; name: string; slot: string; b: number[]; members?: true; two?: true; speed?: number; kind?: string; needs?: Record<string, number>; tier?: number; spec?: number; kp?: true; key?: string };
/** Items a formula asks after by name. */
const NAMED = ["ring_of_recoil", "ring_of_life", "ring_of_wealth", "silverlight", "crystalshard_necklace", "holy_water", "gauntlets_of_chaos", "guthix_cape", "guthix_staff", "saradomin_cape", "saradomin_staff", "zamorak_cape", "zamorak_staff", "dragon_dagger", "dragon_dagger_p", "dragon_longsword", "dragon_mace", "magic_shortbow", "magic_longbow", "rune_thrownaxe", "rune_claws", "dragon_halberd", "ogre_bow", "ibanstaff", "ice_arrow"];
const gear: Gear[] = [];
const seenGear = new Set<string>();
for (const [name, obj] of objs) {
  const slot = first(obj, "wearpos");
  if (!slot || !objIds.has(name) || first(obj, "certlink")) continue;
  const p = paramsOf(obj);
  const b = BONUSES.map((key) => number(p.get(key) ?? "0", name));
  const category = first(obj, "category") ?? "";
  const kind = slot === "righthand" ? (category.startsWith("weapon_") ? category.slice(7) : "unarmed") : slot === "quiver" ? category : undefined;
  // A ring adds no bonus, and people still want to put theirs on.
  if (b.every((n) => n === 0) && !NAMED.includes(name) && slot !== "ring") continue;
  const id = idOf(name);
  const item: Gear = { id, name: names[id] ?? nameOf(name), slot, b };
  if (members(name)) item.members = true;
  if (first(obj, "wearpos2") === "lefthand") item.two = true;
  if (kind) item.kind = kind;
  if (slot === "righthand") item.speed = number(p.get("attackrate") ?? "4", name);
  if (wears.has(name)) item.needs = wears.get(name);
  if (p.has("levelrequire")) item.tier = Number(p.get("levelrequire"));
  if (p.has("sa_energy") && /true|1/.test(p.get("specwep") ?? "")) item.spec = Number(p.get("sa_energy"));
  if (NAMED.includes(name)) item.key = name;
  if (p.has("tbwt_karambwan_poison")) item.kp = true;
  const twin = JSON.stringify({ ...item, id: 0 });
  if (seenGear.has(twin)) continue;
  seenGear.add(twin);
  // Staff mode's dagger, 255 in everything: nobody plays with it.
  if (item.b.every((bonus) => bonus === 255)) continue;
  gear.push(item);
}
// The item list tells a bolt from other bolts by its config name; where only
// one is worn, its own name will do.
const wornNames = new Map<string, number>();
for (const g of gear) wornNames.set(g.name.replace(/ \([a-z][^()]*\)$/, ""), (wornNames.get(g.name.replace(/ \([a-z][^()]*\)$/, "")) ?? 0) + 1);
for (const g of gear) {
  const plain = g.name.replace(/ \([a-z][^()]*\)$/, "");
  if (wornNames.get(plain) === 1) g.name = plain;
}
gear.sort((a, b) => (a.name < b.name ? -1 : 1));
for (const key of NAMED) if (!gear.some((g) => g.key === key)) throw new Error(`the formulas ask after ${key}, which can't be worn`);

/* --- npcs ----------------------------------------------------------------- */

type Npc = { id?: string; name: string; level: number; hp: number; def: number; mag: number; size?: number; d: number[]; undead?: true; demon?: true; cap?: number; xp?: number; key?: string; /** Coins, on average. */ loot?: number; /** How many stand in the world, and one in the thick of them. */ n?: number; at?: [number, number]; /** Some stand where a free world goes. */ free?: true };
const NPC_KEYS = ["count_draynor", "nezikchened", "salarin_the_twisted", "black_knight_titan", "horror_dagganoth_air", "horror_dagganoth_water", "horror_dagganoth_earth", "horror_dagganoth_fire", "horror_dagganoth_melee", "horror_dagganoth_ranged", "tbwt_beast", "ikov_firewarrior", "delrith"];
const foes = new Map<string, Npc>();
const loot = lootOf({ scripts: SCRIPTS, objs, npcs });
const standing = new Map<string, [number, number][]>();
for (const p of placed(CONTENT)) {
  if (p.kind !== "npc") continue;
  if (!standing.has(p.name)) standing.set(p.name, []);
  standing.get(p.name)!.push([p.x, p.z]);
}
// A rock crab stands as a rock until somebody walks by.
for (const [name, spots] of [...standing]) if (/_rockcrab(_small)?_inactive$/.test(name)) standing.set(name.replace(/_inactive$/, ""), spots);
const freeZones = new Set(readFileSync(path.join(CONTENT, "maps/free2play.csv"), "utf8").split("\n").filter((l) => /^\d+(_\d+){4}/.test(l)).map((l) => {
  const [, mx, mz, x, z] = l.trim().split("_").map(Number);
  return `${(mx * 64 + x) >> 3}_${(mz * 64 + z) >> 3}`;
}));
/** The configs that come to the same monster: one goblin has a dozen faces. */
const faces = new Map<string, string[]>();
for (const [name, npc] of npcs) {
  if (first(npc, "op2") !== "Attack" || !first(npc, "name")) continue;
  const p = paramsOf(npc);
  const foe: Npc = {
    name: first(npc, "name")!,
    level: Number(first(npc, "vislevel")) || 0, // "hide" for some
    hp: number(first(npc, "hitpoints") ?? "1", name),
    def: number(first(npc, "defence") ?? "1", name),
    mag: number(first(npc, "magic") ?? "1", name),
    d: ["stabdefence", "slashdefence", "crushdefence", "rangedefence", "magicdefence"].map((k) => number(p.get(k) ?? "0", name)),
  };
  if (Number(first(npc, "size") ?? "1") > 1) foe.size = Number(first(npc, "size"));
  if (p.get("undead") === "^true") foe.undead = true;
  if (p.get("demonbane_vulnerable") === "yes") foe.demon = true;
  if (p.has("max_dealt")) foe.cap = number(p.get("max_dealt"), name);
  if (p.has("combat_xp_multiplier")) foe.xp = number(p.get("combat_xp_multiplier"), name);
  if (NPC_KEYS.includes(name)) foe.key = name;
  const key = JSON.stringify(foe);
  if (!foes.has(key)) foes.set(key, foe);
  faces.set(key, [...(faces.get(key) ?? []), name]);
}
for (const [key, foe] of foes) {
  const all = faces.get(key)!;
  const spots = all.flatMap((name) => standing.get(name) ?? []);
  // By how many of each face there are, when they don't all drop the same.
  const weight = (name: string) => (spots.length > 0 ? (standing.get(name)?.length ?? 0) : 1);
  const worth = all.reduce((sum, name) => sum + weight(name) * loot(name), 0) / all.reduce((sum, name) => sum + weight(name), 0);
  if (worth >= 1) foe.loot = Math.round(worth);
  if (spots.length === 0) continue;
  const near = ([x, z]: [number, number]) => spots.filter(([a, b]) => Math.max(Math.abs(a - x), Math.abs(b - z)) <= 16).length;
  foe.n = spots.length;
  if (spots.some(([x, z]) => freeZones.has(`${x >> 3}_${z >> 3}`))) foe.free = true;
  foe.at = spots.reduce((best, spot) => (near(spot) > near(best) ? spot : best));
}
const list = [...foes.values()].sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : a.level - b.level || a.hp - b.hp));

const slugs = new Map<string, number>();
for (const foe of list) {
  const slug = `${foe.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${foe.level}`;
  const n = (slugs.get(slug) ?? 0) + 1;
  slugs.set(slug, n);
  foe.id = n > 1 ? `${slug}.${n}` : slug;
}

/* --- drop tables ---------------------------------------------------------- */

/** The shared tables a drop can come through, by the short names the pages use. */
const TABLES: Record<string, string> = { randomherb: "herb", randomjewel: "gem", ultrarare_getitem: "rare", megararetable: "megarare", randomjunk: "junk", tertiary: "tertiary" };
/** `again` counts the piles just like it the kill has already left (./loot.ts). */
type Row = [item: number | string, lo: number, hi: number, n: number, d: number, via?: string | null, again?: number];
/**
 * One way a monster drops: faces that look alike can drop apart (a quest's
 * copy, a second form). `any` is each item's chance of dropping at all, where
 * that is not simply its rows added up.
 */
type Kind = { n: number; at?: [number, number]; src: string | null; tables?: Record<string, [number, number]>; any?: Record<string, [number, number]>; rows: Row[] };
const drops = dropsOf({ scripts: SCRIPTS, objs, npcs });
const enumFirst = (name: string) => {
  const block = readBlocks(SCRIPTS, ".enum").get(name);
  const val = block?.keys.get("val")?.[0];
  if (!val) throw new Error(`no enum ${name}`);
  return idOf(val.slice(val.indexOf(",") + 1));
};
const clues = { easy: enumFirst("trail_easy_enum"), medium: enumFirst("trail_medium_enum"), hard: enumFirst("trail_hard_enum") };
const tableOf = (via: string | null) => {
  if (via === null) return undefined;
  if (!TABLES[via]) throw new Error(`a drop through ~${via}: give that table a name in TABLES`);
  return TABLES[via];
};
const itemKey = (item: string) => {
  const clue = item.match(/^@clue:(\w+)$/);
  return clue ? `clue:${clue[1]}` : idOf(item);
};
const rowsOf = (d: Drops): Row[] =>
  d.rows
    .map((r): Row => {
      const row: Row = [itemKey(r.item), r.lo, r.hi, r.p[0], r.p[1]];
      const via = tableOf(r.via);
      if (via || r.again) row.push(via ?? null);
      if (r.again) row.push(r.again);
      return row;
    })
    .sort((a, b) => b[3] / b[4] - a[3] / a[4] || (typeof a[0] === "number" && typeof b[0] === "number" ? a[0] - b[0] : String(a[0]) < String(b[0]) ? -1 : 1) || a[1] - b[1]);
const droppers: { id: string; kinds: Kind[] }[] = [];
for (const [key, foe] of foes) {
  const kinds = new Map<string, Kind & { faces: string[] }>();
  for (const name of faces.get(key)!) {
    const d = drops(name);
    const rows = rowsOf(d);
    const tables = Object.fromEntries(Object.entries(d.tables).map(([t, p]) => [tableOf(t)!, [p[0], p[1]] as [number, number]]));
    // Most items' chance at all is their rows added up: only the others are kept.
    const any: Record<string, [number, number]> = {};
    for (const [item, p] of Object.entries(d.any)) {
      const added = d.rows.filter((r) => r.item === item).reduce((t, r) => t + r.p[0] / r.p[1], 0);
      if (Math.abs(added - p[0] / p[1]) > 1e-12) any[String(itemKey(item))] = [p[0], p[1]];
    }
    const sig = JSON.stringify([rows, tables, any]);
    const kind = kinds.get(sig) ?? { n: 0, src: d.src, rows, faces: [], ...(Object.keys(tables).length ? { tables } : {}), ...(Object.keys(any).length ? { any } : {}) };
    kind.n += standing.get(name)?.length ?? 0;
    kind.faces.push(name);
    kinds.set(sig, kind);
  }
  const list = [...kinds.values()].filter((k) => k.rows.length > 0 || kinds.size > 1);
  if (!list.some((k) => k.rows.length > 0)) continue;
  // The one most stand as first, and one that drops before one that doesn't.
  list.sort((a, b) => Number(b.rows.length > 0) - Number(a.rows.length > 0) || b.n - a.n || b.rows.length - a.rows.length);
  droppers.push({
    id: foe.id!,
    kinds: list.map(({ faces: all, ...k }) => {
      const spots = all.flatMap((name) => standing.get(name) ?? []);
      if (spots.length === 0) return k;
      const near = ([x, z]: [number, number]) => spots.filter(([a, b]) => Math.max(Math.abs(a - x), Math.abs(b - z)) <= 16).length;
      return { ...k, at: spots.reduce((best, spot) => (near(spot) > near(best) ? spot : best)) };
    }),
  });
}
droppers.sort((a, b) => (a.id < b.id ? -1 : 1));

/* --- potions -------------------------------------------------------------- */

// lib/calc/combat.ts lists these by hand.
wrote(
  "player/configs/consumption/consume_effects.dbrow",
  "stat_change,attack,3,10",
  "stat_change,strength,3,10",
  "stat_change,attack,5,15",
  "stat_change,strength,5,15",
  "stat_change,ranged,4,10",
  "stat_change,magic,4,0",
  "stat_change,magic,2,2",
  "stat_change,attack,2,20",
  "stat_change,strength,2,12",
);

/* --- the formulas --------------------------------------------------------- */

// lib/calc/combat.ts is these procs, by hand. When one changes, read it, bring
// combat.ts back in line, then put the new sum here.
const FORMULAS = [
  "skill_combat/scripts/combat.rs2",
  "skill_combat/scripts/player/player_combat.rs2",
  "skill_combat/scripts/player/player_combat_stat.rs2",
  "skill_combat/scripts/player/player_melee.rs2",
  "skill_combat/scripts/player/player_ranged.rs2",
  "skill_combat/scripts/player/player_magic.rs2",
  "skill_combat/scripts/player/pvm_combat_damage.rs2",
  "skill_combat/scripts/player/pvm_hit_roll.rs2",
  "skill_combat/scripts/player/specs/scripts",
  "skill_combat/scripts/player/spells/scripts",
  "skill_combat/configs/combat.dbrow",
  "player/scripts/equip.rs2",
];
const EXPECTED = "3bf902438800fc53";
const hash = createHash("sha256");
for (const file of FORMULAS) for (const f of file.includes(".") ? [file] : walk(path.join(SCRIPTS, file), ".rs2").map((f) => path.relative(SCRIPTS, f))) hash.update(source(f).replace(/\/\/.*$/gm, "").replace(/\s+/g, " "));
const sum = hash.digest("hex").slice(0, 16);
if (sum !== EXPECTED) {
  console.error(`the combat scripts have changed (${sum}, expected ${EXPECTED}): check lib/calc/combat.ts against them, then update the sum in scripts/calculators.ts`);
  process.exitCode = 1;
}
if (!constants.has("style_melee_accurate")) throw new Error("no combat constants");

const lines = (value: unknown[]) => `[\n${value.map((v) => JSON.stringify(v)).join(",\n")}\n]\n`;
mkdirSync("lib/calc", { recursive: true });
writeFileSync("lib/calc/xp.json", `{\n${Object.keys(xp).sort().map((k) => `${JSON.stringify(k)}: ${lines(xp[k]).trim()}`).join(",\n")}\n}\n`);
writeFileSync("lib/calc/gear.json", lines(gear));
writeFileSync("lib/calc/npcs.json", lines(list));
writeFileSync("lib/calc/spells.json", lines(spells));
mkdirSync("lib/drops", { recursive: true });
const contentSha = execFileSync("git", ["-C", CONTENT, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
writeFileSync("lib/drops/drops.json", `{\n"content": ${JSON.stringify(contentSha)},\n"clues": ${JSON.stringify(clues)},\n"monsters": ${lines(droppers).trim()}\n}\n`);
console.log(`xp       ${Object.entries(xp).map(([k, v]) => `${k} ${v.length}`).join(", ")}`);
console.log(`gear     ${gear.length}   npcs ${list.length}   spells ${spells.length}   drop tables ${droppers.length}`);
