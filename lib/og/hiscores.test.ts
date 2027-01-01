import { describe, expect, it } from "vitest";

import { parseTableParams } from "@/lib/hiscores/params";

import { hiscoresCardHref, hiscoresTitle } from "./hiscores";

const parse = (query: string) => {
  const parsed = parseTableParams(new URLSearchParams(query));
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value;
};

describe("a hiscores address's card", () => {
  it("has one address per table, whatever the spelling", () => {
    expect(hiscoresCardHref(parse(""))).toBe("/api/og/hiscores?category=0");
    expect(hiscoresCardHref(parse("profile=main&category=9"))).toBe("/api/og/hiscores?category=9");
    expect(hiscoresCardHref(parse("category=9&username=Zezima"))).toBe("/api/og/hiscores?category=9&name=zezima");
    expect(hiscoresCardHref(parse("category=9&name=Zezima&rank=4"))).toBe("/api/og/hiscores?category=9&name=zezima");
    expect(hiscoresCardHref(parse("category=21&rank=40"))).toBe("/api/og/hiscores?category=21&rank=40");
  });

  it("titles the page after the table", () => {
    expect(hiscoresTitle(parse(""))).toBe("Overall Hiscores");
    expect(hiscoresTitle(parse("category=9"))).toBe("Woodcutting Hiscores");
    expect(hiscoresTitle(parse("category=9&name=lynx_titan"))).toBe("Lynx Titan · Woodcutting Hiscores");
    expect(hiscoresTitle(parse("category=21&rank=40"))).toBe("Runecrafting Hiscores · Rank 40");
  });
});
