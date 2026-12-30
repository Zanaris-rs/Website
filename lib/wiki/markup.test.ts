import { describe, expect, it } from "vitest";

import { numberToc, renderWiki, splitLead } from "./markup";

const KNOWN = new Set(["kharzul", "woodsmans-wake"]);

describe("renderWiki", () => {
  it("links an article by its title, with other words or a section", () => {
    const { html, missing } = renderWiki(
      "See [[Kharzul]], [[Kharzul|the Ash Fiend]] and [[Woodsman's Wake#Drops]].",
      KNOWN,
    );
    expect(html).toContain('<a href="/wiki/kharzul" class="wiki-link">Kharzul</a>');
    expect(html).toContain('<a href="/wiki/kharzul" class="wiki-link">the Ash Fiend</a>');
    expect(html).toContain('<a href="/wiki/woodsmans-wake#drops" class="wiki-link">');
    expect(missing).toEqual([]);
  });

  it("draws a link to a missing article red, and reports it", () => {
    const { html, missing } = renderWiki("A [[Bog scale]] drops.", KNOWN);
    expect(html).toContain('class="wiki-red"');
    expect(missing).toEqual(["bog-scale"]);
  });

  it("gives sections ids and builds the contents from them", () => {
    const { html, toc } = renderWiki("## Combat\n\ntext\n\n### Phase two\n\n## Combat\n\n#### Small", KNOWN);
    expect(html).toContain('<h2 id="combat">Combat</h2>');
    expect(html).toContain('<h3 id="phase-two">Phase two</h3>');
    expect(html).toContain('<h2 id="combat-2">');
    expect(toc).toEqual([
      { id: "combat", text: "Combat", depth: 2 },
      { id: "phase-two", text: "Phase two", depth: 3 },
      { id: "combat-2", text: "Combat", depth: 2 },
    ]);
  });

  it("turns an infobox block into the floated box, values rendered inline", () => {
    const { html } = renderWiki(
      "```infobox\ntitle: Kharzul\nimage: /k.png\n## Combat\nCombat level: **189**\nLocation: [[Kharzul|ruins]]\n```\n\nBody.",
      KNOWN,
    );
    expect(html).toContain('<aside class="wiki-infobox">');
    expect(html).toContain("<caption>Kharzul</caption>");
    expect(html).toContain('<img src="/k.png" alt="" />');
    expect(html).toContain('<th colspan="2" class="wiki-infobox-section">Combat</th>');
    expect(html).toContain("<th>Combat level</th><td><strong>189</strong></td>");
    expect(html).toContain('href="/wiki/kharzul"');
    expect(html).toContain("<p>Body.</p>");
  });

  it("refuses an infobox with no title or a line that isn't key: value", () => {
    expect(() => renderWiki("```infobox\nLevel: 3\n```", KNOWN)).toThrow(/title/);
    expect(() => renderWiki("```infobox\ntitle: X\nnonsense\n```", KNOWN)).toThrow(/key: value/);
  });

  it("leaves an ordinary code block alone", () => {
    const { html } = renderWiki("```sh\nnpm run build\n```", KNOWN);
    expect(html).toContain("<code");
    expect(html).not.toContain("wiki-infobox");
  });
});

describe("splitLead", () => {
  it("splits at the first h2 and keeps every byte", () => {
    const html = '<aside>box</aside><p>lead</p><h2 id="a">A</h2><p>x</p><h2 id="b">B</h2>';
    const { lead, rest } = splitLead(html);
    expect(lead).toBe("<aside>box</aside><p>lead</p>");
    expect(rest.startsWith('<h2 id="a">')).toBe(true);
    expect(lead + rest).toBe(html);
  });

  it("puts everything in the lead when there is no h2, and ignores h3", () => {
    expect(splitLead("<p>a</p><h3>b</h3>")).toEqual({ lead: "<p>a</p><h3>b</h3>", rest: "" });
  });
});


describe("numberToc", () => {
  it("numbers sections and their subsections", () => {
    const toc = [
      { depth: 2, id: "a", text: "A" },
      { depth: 3, id: "a1", text: "A1" },
      { depth: 3, id: "a2", text: "A2" },
      { depth: 2, id: "b", text: "B" },
      { depth: 3, id: "b1", text: "B1" },
    ] as const;
    expect(numberToc(toc).map((n) => n.number)).toEqual(["1", "1.1", "1.2", "2", "2.1"]);
  });
});
