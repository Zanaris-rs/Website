import { Marked, type Tokens } from "marked";

import { slugify } from "./slug";

/**
 * Wiki markup: Markdown (GitHub-flavoured, raw HTML allowed, as in news) with
 * three additions a wiki needs.
 *
 * - **Links by title.** `[[Kharzul]]` links the article titled Kharzul;
 *   `[[Kharzul|the Ash Fiend]]` shows other words; `[[Kharzul#Drops]]` goes
 *   to a section. A link to an article that doesn't exist yet is drawn red,
 *   as on any wiki, so a missing page is visible rather than a dead link.
 * - **Infoboxes.** A fenced block in the language `infobox`, one `key: value`
 *   per line, becomes the box floated at the article's right. `title:` names
 *   it, `image:` puts a picture at its head, and a line `## Combat` starts a
 *   section of the box. Values are inline Markdown, so they can link.
 * - **Sections.** Every `##` and `###` heading gets an id from its text, and
 *   the article's contents box is built from them.
 *
 * Pure: `known` is the set of article slugs, passed in.
 */

export type TocEntry = { readonly id: string; readonly text: string; readonly depth: 2 | 3 };

export type Rendered = {
  readonly html: string;
  readonly toc: readonly TocEntry[];
  /** Slugs that `[[links]]` asked for and no article has: red links. */
  readonly missing: readonly string[];
};

const INFOBOX = /^```infobox[ \t]*\n([\s\S]*?)\n```[ \t]*$/gm;
const WIKILINK = /\[\[([^\]|#]+)(?:#([^\]|]+))?(?:\|([^\]]+))?\]\]/g;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Heading text as it reads, without Markdown or tags: the id's source. */
function plainText(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .trim();
}

export function renderWiki(body: string, known: ReadonlySet<string>): Rendered {
  const missing = new Set<string>();
  const marked = new Marked({ gfm: true, async: false });

  const inline = (text: string) => marked.parseInline(text) as string;

  // Links first, so a link inside an infobox value is a link too.
  const linked = body.replace(WIKILINK, (_all, target: string, section?: string, label?: string) => {
    const slug = slugify(target);
    const text = escapeHtml((label ?? target).trim());
    if (!known.has(slug)) {
      missing.add(slug);
      return `<a href="/wiki/${slug}" class="wiki-red" title="${escapeHtml(target.trim())} (no article yet)">${text}</a>`;
    }
    const hash = section ? `#${slugify(section)}` : "";
    return `<a href="/wiki/${slug}${hash}" class="wiki-link">${text}</a>`;
  });

  const boxed = linked.replace(INFOBOX, (_all, block: string) => infobox(block, inline));

  const toc: TocEntry[] = [];
  const used = new Map<string, number>();
  marked.use({
    renderer: {
      heading(token: Tokens.Heading) {
        const html = this.parser.parseInline(token.tokens);
        if (token.depth !== 2 && token.depth !== 3) {
          return `<h${token.depth}>${html}</h${token.depth}>\n`;
        }
        const text = plainText(html);
        const base = slugify(text) || "section";
        const seen = used.get(base) ?? 0;
        used.set(base, seen + 1);
        const id = seen === 0 ? base : `${base}-${seen + 1}`;
        toc.push({ id, text, depth: token.depth });
        return `<h${token.depth} id="${id}">${html}</h${token.depth}>\n`;
      },
    },
  });

  const html = marked.parse(boxed) as string;
  return { html, toc, missing: [...missing].sort() };
}

/** One `infobox` block as the box's HTML. */
function infobox(block: string, inline: (text: string) => string): string {
  let title = "";
  let image = "";
  const rows: string[] = [];
  for (const raw of block.split("\n")) {
    const line = raw.trim();
    if (line === "") continue;
    if (line.startsWith("## ")) {
      rows.push(`<tr><th colspan="2" class="wiki-infobox-section">${inline(line.slice(3))}</th></tr>`);
      continue;
    }
    const colon = line.indexOf(":");
    if (colon === -1) {
      throw new Error(`infobox: line is not "key: value": ${line}`);
    }
    const key = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (key === "title") {
      title = value;
    } else if (key === "image") {
      image = value;
    } else {
      rows.push(`<tr><th>${inline(key)}</th><td>${inline(value)}</td></tr>`);
    }
  }
  if (title === "") throw new Error("infobox: needs a title: line");
  const picture = image
    ? `<tr><td colspan="2" class="wiki-infobox-image"><img src="${escapeHtml(image)}" alt="" /></td></tr>`
    : "";
  return (
    `\n\n<aside class="wiki-infobox"><table>` +
    `<caption>${inline(title)}</caption>${picture}${rows.join("")}` +
    `</table></aside>\n\n`
  );
}

/**
 * Splits rendered HTML at its first h2: the lead, which a wiki shows above the
 * contents box (the infobox floats beside both), and the rest.
 */
export function splitLead(html: string): { lead: string; rest: string } {
  const at = html.search(/<h2[\s>]/);
  if (at < 0) return { lead: html, rest: "" };
  return { lead: html.slice(0, at), rest: html.slice(at) };
}

/** Numbers contents entries the way a wiki does: `1`, `1.1`, `1.2`, `2`. */
export function numberToc(toc: readonly TocEntry[]): { entry: TocEntry; number: string }[] {
  let major = 0;
  let minor = 0;
  return toc.map((entry) => {
    if (entry.depth === 2) {
      major += 1;
      minor = 0;
      return { entry, number: `${major}` };
    }
    minor += 1;
    return { entry, number: `${major}.${minor}` };
  });
}
