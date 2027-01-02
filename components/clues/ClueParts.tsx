import "@/components/game/game-fonts.css";

import ItemIcon from "@/components/game/ItemIcon";
import {
  bringFor,
  byType,
  chanceText,
  clueHref,
  clueLabel,
  clueMapHref,
  countText,
  droppersByName,
  itemOf,
  NAVIGATION,
  RULES,
  scriptLink,
  scrollRuns,
  spotText,
  TIER_NAMES,
  tierHref,
  TIERS,
  TYPE_NAMES,
  type Clue,
  type ClueItem,
  type Reward,
  type Tier,
} from "@/lib/clues/clues";
import { itemSlug } from "@/lib/market/rules";

import c from "./Clues.module.css";

/**
 * The clue scroll pages' parts, drawn the same on `/clues` and in the Clue
 * scrolls pane. Each takes its own link class, as the quest guide does; the
 * pane's link handler picks the links up as it does everywhere else.
 */

type Link = { link: string };

const itemHref = (i: ClueItem) => `/items/${itemSlug(itemOf(i))}`;
const H = ({ as: Tag, children }: { as: "h2" | "h3" | "h4"; children: React.ReactNode }) => <Tag className={c.head}>{children}</Tag>;

/** The scroll, as the game opens it: its lines on parchment, or a map's steps. */
export function ClueScroll({ clue }: { clue: Clue }) {
  if (!clue.text) {
    return (
      <div className={`${c.scroll} ${c.scrollMap}`} role="img" aria-label="A map clue">
        A drawn map: part of the world, with a place marked.
        {clue.marks?.length ? <span className={c.marks}>Steps on it: {clue.marks.join(" · ")}</span> : null}
      </div>
    );
  }
  return (
    <div className={c.scroll}>
      {clue.text.map((line, i) => (
        <span key={i} className={c.scrollLine}>
          {scrollRuns(line).map((run, j) => (
            <span key={j} style={run.colour ? { color: run.colour } : undefined}>
              {run.text}
            </span>
          ))}
        </span>
      ))}
    </div>
  );
}

function ItemLink({ item, link, count }: Link & { item: ClueItem; count?: number }) {
  return (
    <li>
      <span className={c.slot} title={item.name}>
        <ItemIcon id={item.id} alt="" size={28} />
        {count && count > 1 ? <span className={c.stack}>{count}</span> : null}
      </span>
      <a className={link} href={itemHref(item)}>
        {item.name}
      </a>
    </li>
  );
}

/** One clue's answer: what to do, step by step when it takes more, where, and what it needs. */
export function ClueAnswer({ clue, link }: Link & { clue: Clue }) {
  const a = (href: string, text: string) => (
    <a className={link} href={href}>
      {text}
    </a>
  );
  return (
    <>
      <p className={c.answer}>{clue.answer}</p>
      {clue.steps?.length ? (
        <ol className={c.steps}>
          {clue.steps.map((s, i) => (
            <li key={i}>
              {s.text}
              {s.at ? <> {a(clueMapHref(s.at), "Show on map")}</> : null}
            </li>
          ))}
        </ol>
      ) : null}
      <table className={c.facts}>
        <tbody>
          <tr>
            <th scope="row">Where</th>
            <td>
              {clue.at ? (
                <>
                  {spotText(clue.at, clue.near)} · {a(clueMapHref(clue.at), "Show on map")}
                  {clue.wild ? <span className={c.warn}> · Wilderness level {clue.wild}</span> : null}
                </>
              ) : (
                <span className={c.dim}>The map places nobody there.</span>
              )}
            </td>
          </tr>
          {clue.npc ? (
            <tr>
              <th scope="row">Who</th>
              <td>
                {clue.npc.name}
                {clue.npc.level ? <span className={c.dim}> · level {clue.npc.level}</span> : null}
              </td>
            </tr>
          ) : null}
          {clue.loc ? (
            <tr>
              <th scope="row">What</th>
              <td>{clue.loc}</td>
            </tr>
          ) : null}
          {clue.challenge ? (
            <tr>
              <th scope="row">Challenge</th>
              <td>
                “{clue.challenge.question.join(" ")}” <b>{clue.challenge.answer}</b>
              </td>
            </tr>
          ) : null}
          {clue.guardian ? (
            <tr>
              <th scope="row">Fight</th>
              <td className={c.warn}>
                A {clue.guardian.name} (level {clue.guardian.level}) appears at the first dig. Kill it, then dig again.
              </td>
            </tr>
          ) : null}
          {clue.key ? (
            <tr>
              <th scope="row">Key</th>
              <td>
                Dropped by {clue.key.npcs.join(", ")} while you carry this clue
                {clue.key.at ? <> · {a(clueMapHref(clue.key.at), "nearest on the map")}</> : null}
              </td>
            </tr>
          ) : null}
          {clue.items?.length ? (
            <tr>
              <th scope="row">Bring</th>
              <td>
                <ul className={c.items}>
                  {clue.items.map((i) => (
                    <ItemLink key={i.id} item={i} link={link} />
                  ))}
                </ul>
              </td>
            </tr>
          ) : null}
          {clue.tele ? (
            <tr>
              <th scope="row">Teleport</th>
              <td>
                {clue.tele.name} <span className={c.dim}>· lands {clue.tele.d} squares away</span>
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
      {clue.how === "dig" ? <p className={c.note}>The casket turns up within {RULES.digReach} square of the spot.</p> : null}
      {clue.note ? <p className={c.note}>{clue.note}</p> : null}
    </>
  );
}

/** A clue's whole page: its scroll, then its answer. */
export function ClueGuide({ clue, link, heading = "h3" }: Link & { clue: Clue; heading?: "h2" | "h3" | "h4" }) {
  return (
    <div className={c.clues}>
      <ClueScroll clue={clue} />
      <H as={heading}>The answer</H>
      <ClueAnswer clue={clue} link={link} />
      <p className={c.dim}>
        {TIER_NAMES[clue.tier]} clue · {TYPE_NAMES[clue.type].one} · read from{" "}
        <a className={link} href={scriptLink(clue.src)}>
          the game’s script
        </a>
      </p>
    </div>
  );
}

/** Find my clue's matches, each with its answer inline. */
export function ClueResults({ clues, link }: Link & { clues: readonly Clue[] }) {
  return (
    <ul className={c.results}>
      {clues.map((clue) => (
        <li key={`${clue.tier}/${clue.id}`} className={c.result}>
          <span className={c.resultWords}>
            <span className={c.tag}>{clue.tier}</span>
            <a className={link} href={clueHref(clue)}>
              {clueLabel(clue, 90)}
            </a>
          </span>
          <span className={c.resultAnswer}>{clue.answer}</span>
          {clue.challenge ? <span className={c.dim}>Challenge answer: {clue.challenge.answer}. </span> : null}
          {clue.at ? (
            <a className={link} href={clueMapHref(clue.at)}>
              Show on map
            </a>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** The three tiers: how many clues, how long a trail, and who drops them. */
export function ClueTiers({ link, heading = "h3" }: Link & { heading?: "h2" | "h3" | "h4" }) {
  return (
    <div className={c.clues}>
      <H as={heading}>The three tiers</H>
      <div className={c.tiers}>
        {TIERS.map((t) => (
          <section key={t.tier} className={c.tier}>
            <p className={c.tierName}>
              {t.scroll !== null ? <ItemIcon id={t.scroll} alt="" size={24} /> : null}
              <a className={link} href={tierHref(t.tier)}>
                {TIER_NAMES[t.tier]}
              </a>
              <span className={c.dim}>· {t.clues.length} clues</span>
            </p>
            <span className={c.dim}>
              Up to {t.steps} clues a trail, then a casket of {countText(t.casket.rolls[0], t.casket.rolls[1])} rewards.
            </span>
            <ul className={c.tierList}>
              {droppersByName(t).slice(0, 4).map((d) => (
                <li key={d.id}>
                  <a className={link} href={`/drops/${d.id}`}>
                    {d.name}
                  </a>{" "}
                  <span className={c.dim}>
                    level {d.level} · {chanceText(d.n, d.d)}
                  </span>
                </li>
              ))}
            </ul>
            {t.droppers.length > 4 ? (
              <a className={link} href={`/drops/items?q=${encodeURIComponent(`Clue scroll (${t.tier})`)}`}>
                All {t.droppers.length} monsters that drop it
              </a>
            ) : null}
          </section>
        ))}
      </div>
      <p className={c.dim}>
        Clue scrolls drop on members’ worlds only, and none drops while you have a clue scroll or casket in your pack or bank. No clue here asks for an emote.
      </p>
    </div>
  );
}

function Rewards({ rewards, link }: Link & { rewards: readonly Reward[] }) {
  return (
    <table className={c.list}>
      <tbody>
        {rewards.map((r, i) => (
          <tr key={i}>
            <td>
              {r.items ? (
                <ul className={c.items}>
                  {r.items.map((item) => (
                    <ItemLink key={item.id} item={item} link={link} count={item.hi > 1 && item.lo === item.hi ? item.hi : undefined} />
                  ))}
                </ul>
              ) : (
                <SubTable reward={r} link={link} />
              )}
            </td>
            <td className={c.r}>{r.items?.some((x) => x.hi > 1) ? r.items.map((x) => countText(x.lo, x.hi)).join(" + ") : ""}</td>
            <td className={c.r}>{chanceText(r.n, r.d)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const TABLE_NAMES: Readonly<Record<string, string>> = { trail_reward_godpage: "One of the god books’ torn pages", trail_clue_hard_ultrarare: "Rarer still" };

function SubTable({ reward, link }: Link & { reward: Reward }) {
  const of = reward.of ?? [];
  const even = of.every((o) => o.n === of[0].n && o.d === of[0].d);
  return (
    <details>
      <summary>
        {TABLE_NAMES[reward.table ?? ""] ?? reward.table}
        <span className={c.dim}> · {even ? `one of ${of.length}, each as likely` : `${of.length} choices`}</span>
      </summary>
      {of.some((o) => o.of) ? (
        of.map((o, i) => (
          <div key={i}>
            <span className={c.dim}>
              {chanceText(o.n, o.d)}: {o.table}
            </span>
            <Rewards rewards={o.of ?? []} link={link} />
          </div>
        ))
      ) : (
        <Rewards rewards={of} link={link} />
      )}
    </details>
  );
}

/** A tier's page: what to bring, what the casket holds, and every clue by type. */
export function ClueTierGuide({ tier, link, heading = "h3" }: Link & { tier: Tier; heading?: "h2" | "h3" | "h4" }) {
  const bring = bringFor(tier);
  const coordinate = tier.clues.some((x) => x.type === "coordinate");
  return (
    <div className={c.clues}>
      <H as={heading}>Bring</H>
      <ul className={c.bring}>
        {bring.items.map(({ item, why }) => (
          <li key={item.id}>
            <input type="checkbox" aria-label={`Packed: ${item.name}`} />
            <span className={c.slot}>
              <ItemIcon id={item.id} alt="" size={28} />
            </span>
            <span>
              <a className={link} href={itemHref(item)}>
                {item.name}
              </a>{" "}
              <span className={c.dim}>{why}</span>
            </span>
          </li>
        ))}
        {bring.teleports.map((t) => (
          <li key={t.name}>
            <input type="checkbox" aria-label={`Packed: ${t.name}`} />
            <span className={c.slot}>{(t.item ?? t.runes?.find((r) => r.name === "Law rune") ?? t.runes?.[0]) ? <ItemIcon id={(t.item ?? t.runes!.find((r) => r.name === "Law rune") ?? t.runes![0]).id} alt="" size={28} /> : null}</span>
            <span>
              {t.kind === "jewellery" && t.item ? (
                <a className={link} href={itemHref(t.item)}>
                  {t.name}
                </a>
              ) : (
                t.name
              )}
              {t.runes?.length ? (
                <span className={c.dim}>
                  {" "}
                  · level {t.level} ·{" "}
                  {t.runes.map((r, i) => (
                    <span key={r.id}>
                      {i ? ", " : ""}
                      {r.count} {r.name.toLowerCase()}
                    </span>
                  ))}
                </span>
              ) : null}
              <span className={c.dim}>
                {" "}
                · nearest to {t.clues} clues{t.needs ? ` · ${t.needs}` : ""}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {coordinate ? (
        <p className={c.para}>
          <b>The sextant, watch and chart:</b> ask the professor at the Observatory to “{NAVIGATION.topic}”; then{" "}
          {NAVIGATION.givers.map((g, i) => (
            <span key={g.gives.id}>
              {i ? (i === NAVIGATION.givers.length - 1 ? ", and last " : ", ") : ""}
              {g.npc.at ? (
                <a className={link} href={clueMapHref(g.npc.at)}>
                  {g.npc.name}
                </a>
              ) : (
                g.npc.name
              )}{" "}
              gives the {g.gives.name.toLowerCase()}
            </span>
          ))}
          .
        </p>
      ) : null}
      {bring.fights.length || bring.wild.count ? (
        <ul className={c.steps}>
          {bring.fights.map((f) => (
            <li key={f} className={c.warn}>
              {f}
            </li>
          ))}
          {bring.wild.count ? (
            <li className={c.warn}>
              {bring.wild.count} clues are in the Wilderness, as deep as level {bring.wild.deepest}
            </li>
          ) : null}
        </ul>
      ) : null}
      <p className={c.note}>No clue in this world asks for an emote, so there is nothing to wear. Teleports are counted by the clues they land nearest, within 64 squares.</p>

      <H as={heading}>The casket</H>
      <p className={c.para}>
        {countText(tier.casket.rolls[0], tier.casket.rolls[1])} rolls, each as likely. Each roll is on the rare table {chanceText(tier.casket.rare[0], tier.casket.rare[1])} of the
        time, and on the common table otherwise.{" "}
        <a className={link} href={scriptLink(tier.casket.src)}>
          The reward script
        </a>
      </p>
      <details open>
        <summary>Common · {tier.casket.common.length} rewards</summary>
        <Rewards rewards={tier.casket.common} link={link} />
      </details>
      <details>
        <summary>Rare · {tier.casket.rares.length} rewards</summary>
        <Rewards rewards={tier.casket.rares} link={link} />
      </details>

      {byType(tier).map(({ type, clues }) => (
        <section key={type}>
          <H as={heading}>
            {TYPE_NAMES[type].many} <span className={c.dim}>· {clues.length}</span>
          </H>
          <p className={c.dim}>{TYPE_NAMES[type].about}</p>
          <table className={c.list}>
            <tbody>
              {clues.map((clue) => (
                <tr key={clue.id}>
                  <td>
                    <a className={link} href={clueHref(clue)}>
                      {clueLabel(clue)}
                    </a>
                  </td>
                  <td className={c.wide}>{clue.answer}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
