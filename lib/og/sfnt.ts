/**
 * A font file with one table taken out, for the link-preview cards.
 *
 * The game's fonts (`public/game/fonts/*.ttf`, written by
 * `scripts/game-fonts/build.ts` with opentype.js) carry an `ltag` table,
 * which opentype.js always writes. The copy of opentype.js inside `next/og`
 * cannot read one: its `ltag` branch assigns a variable it never declared,
 * which a module's strict mode turns into "ltagTable is not defined", and
 * the card fails to draw. Browsers ignore the table, so the site's own files
 * stay as they are and the cards drop it on the way in.
 *
 * The layout is the OpenType spec's: a 12-byte header (`numTables` at 4, then
 * the three binary-search fields), a 16-byte record per table (tag,
 * checksum, offset, length), then each table's bytes at a 4-byte boundary.
 * Every other table is copied byte for byte with its checksum, so only the
 * directory changes. `head.checkSumAdjustment` is left stale: it covers the
 * whole file, and nothing that reads these fonts checks it.
 */
export function withoutTable(font: Uint8Array, tag: string): Buffer {
  const source = Buffer.from(font.buffer, font.byteOffset, font.byteLength);
  const count = source.readUInt16BE(4);

  const kept: { tag: string; sum: number; offset: number; length: number }[] = [];
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16;
    const name = source.toString("latin1", at, at + 4);
    if (name === tag) continue;
    kept.push({
      tag: name,
      sum: source.readUInt32BE(at + 4),
      offset: source.readUInt32BE(at + 8),
      length: source.readUInt32BE(at + 12),
    });
  }
  if (kept.length === count) return Buffer.from(source);

  let size = 12 + kept.length * 16;
  const placed = kept.map((table) => {
    const offset = size;
    size += (table.length + 3) & ~3;
    return { ...table, placedAt: offset };
  });

  const out = Buffer.alloc(size);
  source.copy(out, 0, 0, 4); // sfntVersion
  const power = 2 ** Math.floor(Math.log2(kept.length));
  out.writeUInt16BE(kept.length, 4);
  out.writeUInt16BE(power * 16, 6); // searchRange
  out.writeUInt16BE(Math.log2(power), 8); // entrySelector
  out.writeUInt16BE(kept.length * 16 - power * 16, 10); // rangeShift
  placed.forEach((table, i) => {
    const at = 12 + i * 16;
    out.write(table.tag, at, "latin1");
    out.writeUInt32BE(table.sum, at + 4);
    out.writeUInt32BE(table.placedAt, at + 8);
    out.writeUInt32BE(table.length, at + 12);
    source.copy(out, table.placedAt, table.offset, table.offset + table.length);
  });
  return out;
}

/** The tags in a font's table directory, in file order. */
export function tableTags(font: Uint8Array): string[] {
  const source = Buffer.from(font.buffer, font.byteOffset, font.byteLength);
  const count = source.readUInt16BE(4);
  return Array.from({ length: count }, (_, i) => source.toString("latin1", 12 + i * 16, 16 + i * 16));
}
