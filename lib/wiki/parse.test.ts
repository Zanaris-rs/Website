import { describe, expect, it } from "vitest";

import { articleHref, byCategory, parseArticle } from "./parse";
import { slugify } from "./slug";

const ok = (title: string, category = "Bosses") =>
  `---\ntitle: ${title}\ncategory: ${category}\nworld: second-age\nsummary: One line.\n---\n\nBody.\n`;

describe("slugify", () => {
  it("drops apostrophes and hyphenates the rest", () => {
    expect(slugify("Woodsman's Wake")).toBe("woodsmans-wake");
    expect(slugify("Gull Isle")).toBe("gull-isle");
    expect(slugify("  Mourner’s Touch! ")).toBe("mourners-touch");
  });
});

describe("parseArticle", () => {
  it("reads the four keys and the body", () => {
    const article = parseArticle("kharzul.md", ok("Kharzul"));
    expect(article.slug).toBe("kharzul");
    expect(article.category.slug).toBe("bosses");
    expect(article.world).toBe("second-age");
    expect(article.body.trim()).toBe("Body.");
  });

  it("insists the filename matches the title, so [[links]] find it", () => {
    expect(() => parseArticle("kharzul.md", ok("Ash Fiend"))).toThrow(/ash-fiend\.md/);
    expect(() => parseArticle("index.md", ok("Differences from Lost City", "Second Age"))).not.toThrow();
  });

  it("refuses unknown keys, categories and worlds", () => {
    expect(() => parseArticle("kharzul.md", ok("Kharzul").replace("summary", "blurb"))).toThrow(/unknown frontmatter/);
    expect(() => parseArticle("kharzul.md", ok("Kharzul", "Pets"))).toThrow(/unknown category/);
    expect(() => parseArticle("kharzul.md", ok("Kharzul").replace("second-age", "mars"))).toThrow(/world/);
  });

  it("groups articles by category in category order, leaving out the main page", () => {
    const groups = byCategory([
      parseArticle("timber.md", ok("Timber", "Skills")),
      parseArticle("mossgrave.md", ok("Mossgrave")),
      parseArticle("grizzlemaw.md", ok("Grizzlemaw")),
      parseArticle("index.md", ok("Main", "Second Age")),
    ]);
    expect(groups.map((g) => g.category.name)).toEqual(["Bosses", "Skills"]);
    expect(groups[0].articles.map((a) => a.title)).toEqual(["Grizzlemaw", "Mossgrave"]);
  });

  it("sends the main page to /wiki", () => {
    expect(articleHref("index")).toBe("/wiki");
    expect(articleHref("kharzul")).toBe("/wiki/kharzul");
  });
});
