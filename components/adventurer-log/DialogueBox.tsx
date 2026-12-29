"use client";

import Chathead from "@/components/game/Chathead";
import { tables } from "@/lib/chathead/load";
import type { DialoguePage } from "@/lib/adventurer-log/persona";
import type { Look } from "@/lib/chathead/look";
import { defaultLook } from "@/lib/chathead/validate";

import { usePersonaStage } from "./PersonaStage";

const NEW_CHARACTER: Look = defaultLook(0);

/**
 * The chatbox's own head is a fixed 96 frame-pixels wide - `Chathead`'s
 * `scale` prop draws it at that size directly, as `ChatheadFace` scales a
 * chathead to its own target width, rather than asking CSS to resize a
 * canvas after the fact (which `sanitizeCss` would refuse to let an owner's
 * stylesheet do anyway: it strips every `!important`).
 */
const HEAD_SCALE = 96 / tables.frame.width;

/**
 * The adventurer talking, as an NPC talks in 2004: their chathead in the
 * page's mood, their name in dark red, the page's lines in black, and "Click
 * here to continue" in blue - which moves the conversation on, back to the
 * first page after the last, and has the figure act out the next page. An
 * outfit a reader tries on from the Wardrobe shows here too.
 *
 * The line the figure is saying overhead now (`PersonaStage`'s `line`) is
 * marked `al-line--said`, lightly highlighted, so a reader can follow along.
 *
 * Its lines are a polite live region, so a new page is read out. The
 * editor's preview turns that off (`live={false}`): there the lines change
 * with every key typed, and would all be read out. The mark is a class, not
 * text, so moving it is never read out.
 */
export default function DialogueBox({
  name,
  look,
  pages,
  live = true,
}: {
  name: string;
  look: Look | null;
  pages: readonly DialoguePage[];
  /** Announce each new page to screen readers. */
  live?: boolean;
}) {
  const stage = usePersonaStage();
  if (pages.length === 0) return null;
  // `stage.page` is already clamped to `pages` by `PersonaStage`; reading it
  // straight keeps this in agreement with the emote it is driving, even if
  // `pages` shrinks under an unchanged stage (the Words tab's live stage,
  // when a page is removed).
  const page = pages[stage.page];
  // A reader trying on an outfit from the Wardrobe sees the chathead in it
  // too: the Wardrobe's own look object, so the head's drawing is kept.
  // No saved look: the game's new-character face, never an empty frame.
  const head = stage.tryOn ?? look ?? NEW_CHARACTER;
  return (
    <section className="al-dialogue al-box" aria-label={`${name} says`}>
      <div className="al-dialogue-head al-chathead">
        <Chathead look={head} label={`${name}'s chathead`} mood={page.mood} lines={page.lines.length} scale={HEAD_SCALE} />
      </div>
      <div className="al-dialogue-body">
        <p className="al-dialogue-name">{name}</p>
        <div className="al-dialogue-text" aria-live={live ? "polite" : undefined}>
          {page.lines.map((line, i) => (
            <p key={i} className={i === stage.line ? "al-line--said" : undefined}>
              {line}
            </p>
          ))}
        </div>
        {pages.length > 1 ? (
          <button type="button" className="al-continue" onClick={stage.next}>
            Click here to continue
          </button>
        ) : null}
        <p className="al-dialogue-page">{pages.length > 1 ? `${stage.page + 1} / ${pages.length}` : ""}</p>
      </div>
    </section>
  );
}
