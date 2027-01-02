import ItemIcon from "@/components/game/ItemIcon";
import { TELEPORTS, TIER_NAMES, clueHref, clueMapHref, doText, kindName, routeHref, sourceHref, wildText, type Clue } from "@/lib/clues/clues";
import { areaOf } from "@/lib/map/areas";
import { spotText } from "@/lib/map/spots";

import c from "./Clues.module.css";

const SPADE = 952;
const SEXTANT = 2574;
const WATCH = 2575;
const CHART = 2576;

/**
 * One clue, as a card: the scroll's words (or its map), the answer, what to
 * bring for it, where it ends on the map and the nearest ways there. Drawn the
 * same on `/clues/<tier>` and in the Clues pane; each passes its own link
 * class, and the pane's link handler picks the links up as it does elsewhere.
 */
export default function ClueCard({ clue, link, tierTag = false }: { clue: Clue; link: string; tierTag?: boolean }) {
  const a = (href: string, text: string) => (
    <a href={href} className={link}>
      {text}
    </a>
  );
  const ways = clue.teleports ?? [];

  return (
    <article id={clue.id} className={c.card}>
      <div className={c.cardHead}>
        <span className={c.kind}>
          {tierTag ? `${TIER_NAMES[clue.tier]} · ` : ""}
          {kindName(clue.kind)}
        </span>
        <a href={clueHref(clue)} className={`${link} ${c.cardId}`} title="A link to this clue">
          #{clue.id}
        </a>
      </div>

      {clue.map ? (
        // eslint-disable-next-line @next/next/no-img-element -- the scroll's map, drawn by the game's own renderer at its own pixels
        <img className={c.map} src={`/img/clues/maps/${clue.map}.png`} alt={`The map on the scroll${clue.answer ? `: ${clue.answer}` : ""}`} loading="lazy" />
      ) : (
        <div className={c.scroll} role="note" aria-label="The scroll reads">
          {clue.lines.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      )}

      {clue.answer ? (
        <p className={c.answer}>
          <span className={c.answerLabel}>Answer: </span>
          {clue.answer}
        </p>
      ) : null}

      <ul className={c.needs} aria-label="What this clue needs">
        {clue.how === "dig" ? (
          <li className={c.need}>
            <ItemIcon id={SPADE} size={22} alt="" /> Spade
          </li>
        ) : null}
        {clue.sextant ? (
          <li className={c.need}>
            <ItemIcon id={SEXTANT} size={22} alt="" />
            <ItemIcon id={WATCH} size={22} alt="" />
            <ItemIcon id={CHART} size={22} alt="" /> Sextant, watch and chart
          </li>
        ) : null}
        {clue.guardian ? (
          <li className={`${c.need} ${c.needDanger}`}>
            Fight: {clue.guardian.name} (level {clue.guardian.level})
          </li>
        ) : null}
        {clue.key ? <li className={c.need}>Key from {clue.key.who}</li> : null}
        {clue.challenge ? <li className={c.need}>Challenge scroll</li> : null}
        {clue.puzzle ? <li className={c.need}>Puzzle box</li> : null}
        {clue.wilderness ? <li className={`${c.need} ${c.needDanger}`}>Wilderness level {clue.wilderness}</li> : null}
        {clue.quest ? <li className={c.need}>Needs {clue.quest.name}</li> : null}
      </ul>

      <dl className={c.rows}>
        {clue.at ? (
          <>
            <dt>{doText(clue)}</dt>
            <dd>{a(clueMapHref(clue.at), `On the map, ${spotText(clue.at)}`)}</dd>
          </>
        ) : null}
        {clue.key ? (
          <>
            <dt>The key</dt>
            <dd>
              Kill {clue.key.calc ? a(`/drops/${clue.key.calc}`, clue.key.who) : clue.key.who} while the clue is in your pack; it drops the key.
              {clue.key.at ? <> {a(clueMapHref(clue.key.at), `Where ${clue.key.who} is`)}.</> : null}
            </dd>
          </>
        ) : null}
        {clue.challenge ? (
          <>
            <dt>Challenge</dt>
            <dd>
              “{clue.challenge.question}” Answer: <b>{clue.challenge.answer}</b>
            </dd>
          </>
        ) : null}
        {clue.puzzle ? (
          <>
            <dt>Puzzle box</dt>
            <dd>They hand you a sliding puzzle. Solve it in your pack, then talk to them again.</dd>
          </>
        ) : null}
        {clue.guardian ? (
          <>
            <dt>The wizard</dt>
            <dd>
              A {clue.guardian.name} (level {clue.guardian.level}) rises when you dig. Kill it, then dig again for the casket.
            </dd>
          </>
        ) : null}
        {clue.wilderness ? (
          <>
            <dt>Wilderness</dt>
            <dd>{wildText(clue.wilderness)}</dd>
          </>
        ) : null}
        {clue.quest ? (
          <>
            <dt>Quest</dt>
            <dd>
              You cannot get there before {a(`/quests/${clue.quest.id}`, clue.quest.name)}.
            </dd>
          </>
        ) : null}
        {clue.at && ways.length ? (
          <>
            <dt>Nearest ways</dt>
            <dd>
              <ul className={c.ways}>
                {ways.map((w) => {
                  const t = TELEPORTS.get(w.id);
                  if (!t) return null;
                  return (
                    <li key={w.id}>
                      {t.name} <span className={c.dim}>{w.d} squares{t.needs ? `, needs ${t.needs}` : ""}</span>{" "}
                      {/* The map routes on one sheet: a cave's clue has no walk from a surface landing to draw. */}
                      {areaOf(t.at[0], t.at[1]) === areaOf(clue.at![0], clue.at![1]) ? a(routeHref(t.at, clue.at!), "route") : <span className={c.dim}>(then underground)</span>}
                    </li>
                  );
                })}
              </ul>
            </dd>
          </>
        ) : null}
        {clue.tip ? (
          <>
            <dt>Tip</dt>
            <dd>{clue.tip}</dd>
          </>
        ) : null}
      </dl>
      <p className={c.source}>
        <a href={sourceHref(clue.src)} className={link} target="_blank" rel="noreferrer">
          The clue in the game’s scripts
        </a>
      </p>
    </article>
  );
}
