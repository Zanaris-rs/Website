import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { SKILLS } from "@/lib/skills/icons";

import { COBBLE_FILE, FONT_FILES, FRAME_PIECES, frameFile, itemIconFile, requestCardFiles, skillIconFile } from "./files";
import { TROPHY_ITEMS } from "./trophy-items";

const on = (file: string) => path.join(process.cwd(), file);

/**
 * What `next.config.ts` ships with the request-time cards: a path listed
 * there that is not on disk ships nothing, and the card goes out broken.
 */
describe("the card files", () => {
  it("are all on disk", () => {
    for (const file of [...Object.values(FONT_FILES), COBBLE_FILE, ...FRAME_PIECES.map(frameFile), ...TROPHY_ITEMS.map(itemIconFile)]) {
      expect(existsSync(on(file)), file).toBe(true);
    }
    for (const skill of SKILLS) expect(existsSync(on(skillIconFile(skill.id))), skill.name).toBe(true);
  });

  it("are listed for the config from the repository root", () => {
    const listed = requestCardFiles(TROPHY_ITEMS);
    expect(listed).toContain("./public/game/fonts/b12.ttf");
    expect(listed).toContain("./public/img/game/skills/*.png");
    for (const file of listed.filter((f) => !f.includes("*"))) expect(existsSync(on(file)), file).toBe(true);
  });

  it("have the frame as PNGs the size of the title screen's GIFs", () => {
    const size = (file: string) => {
      const bytes = readFileSync(on(file));
      return file.endsWith(".png") ? [bytes.readUInt32BE(16), bytes.readUInt32BE(20)] : [bytes.readUInt16LE(6), bytes.readUInt16LE(8)];
    };
    for (const piece of FRAME_PIECES) expect(size(frameFile(piece))).toEqual(size(`public/img/title/fm_${piece}.gif`));
    expect(readdirSync(on("lib/og/art")).sort()).toEqual(FRAME_PIECES.map((p) => `fm_${p}.png`).sort());
  });
});
