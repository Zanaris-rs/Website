import { readFileSync } from "node:fs";
import path from "node:path";

import { ImageResponse } from "next/og";
import { createElement } from "react";
import { describe, expect, it } from "vitest";

import { FONT_FILES } from "./files";
import { tableTags, withoutTable } from "./sfnt";

/**
 * The game fonts' `ltag` table breaks `next/og`'s copy of opentype.js, so
 * the cards take it out (`sfnt.ts`). These check that the cut leaves a font
 * `next/og` draws with, and that the cut is still needed: when the raw font
 * starts drawing, the workaround can go.
 */

const read = (file: string) => readFileSync(path.join(process.cwd(), file));

async function draw(font: Buffer): Promise<Buffer> {
  const element = createElement("div", { style: { display: "flex", fontFamily: "b12", fontSize: 24 } }, "Zanaris");
  const response = new ImageResponse(element, { width: 200, height: 40, fonts: [{ name: "b12", data: font }] });
  return Buffer.from(await response.arrayBuffer());
}

describe("withoutTable", () => {
  for (const [name, file] of Object.entries(FONT_FILES)) {
    it(`takes ltag out of ${name} and copies every other table byte for byte`, () => {
      const raw = read(file);
      const cut = withoutTable(raw, "ltag");
      expect(tableTags(raw)).toContain("ltag");
      expect(tableTags(cut)).toEqual(tableTags(raw).filter((tag) => tag !== "ltag"));

      const tables = (font: Buffer) =>
        new Map(
          tableTags(font).map((tag, i) => {
            const at = 12 + i * 16;
            const offset = font.readUInt32BE(at + 8);
            return [tag, font.subarray(offset, offset + font.readUInt32BE(at + 12))];
          }),
        );
      const before = tables(raw);
      for (const [tag, bytes] of tables(cut)) expect(bytes.equals(before.get(tag)!)).toBe(true);
      // Every table starts on a four-byte boundary.
      for (let i = 0; i < tableTags(cut).length; i++) expect(cut.readUInt32BE(12 + i * 16 + 8) % 4).toBe(0);
    });
  }

  it("returns a copy when the table is not there", () => {
    const cut = withoutTable(read(FONT_FILES.p12), "ltag");
    const again = withoutTable(cut, "ltag");
    expect(again.equals(cut)).toBe(true);
    expect(again).not.toBe(cut);
  });

  it("gives a font next/og draws with", async () => {
    const png = await draw(withoutTable(read(FONT_FILES.b12), "ltag"));
    expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
  });

  it("is still needed: next/og cannot read the raw font", async () => {
    await expect(draw(read(FONT_FILES.b12))).rejects.toThrow(/ltag/);
  });
});
