import Crest from "@/components/clans/Crest";
import ChatheadFace from "@/components/game/ChatheadFace";
import ChatText from "@/components/game/ChatText";
import ItemIcon from "@/components/game/ItemIcon";
import SkillIcon from "@/components/game/SkillIcon";
import type { DirectoryEntry } from "@/lib/adventurer-log/directory";
import { formatWhen } from "@/lib/adventurer-log/format";
import { logHref } from "@/lib/adventurer-log/href";
import { crestName } from "@/lib/clans/crests";
import { clanHref } from "@/lib/clans/href";
import type { ClanListing } from "@/lib/clans/queries";

import s from "../Play.module.css";
import v from "./Views.module.css";

/*
 * The pieces the native views share, in the kit's look. Every link is a plain
 * <a href> to the website's address: `ViewLinks` turns a click into a pane,
 * and a right-click into the app's own menu.
 */

/** A titled section: a heading in the kit's gold, and what it holds in a well. */
export function Section({
  title,
  more,
  children,
  id,
  className,
}: {
  title: string;
  more?: { href: string; text: string };
  children: React.ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <section className={className ? `${v.section} ${className}` : v.section} aria-labelledby={id}>
      <header className={v.sectionHead}>
        <h3 className={s.h3} id={id}>
          {title}
        </h3>
        {more ? (
          <a className={v.a} href={more.href}>
            {more.text}
          </a>
        ) : null}
      </header>
      <div className={`${s.well} ${v.sectionBody}`}>{children}</div>
    </section>
  );
}

/** A box that could not be read: the rest of the view still stands. */
export function Unavailable({ what }: { what: string }) {
  return <p className={v.quiet}>{what} unavailable right now. Try again shortly.</p>;
}

export function Quiet({ children }: { children: React.ReactNode }) {
  return <p className={v.quiet}>{children}</p>;
}

/** A log in a list of the recently active: chathead, name, greeting, what it last showed, when. */
export function EntryRow({ entry }: { entry: DirectoryEntry }) {
  return (
    <li className={v.entry}>
      <ChatheadFace look={entry.look} size={40} label={`${entry.name}'s chathead`} className={v.face} />
      <div className={v.entryMain}>
        <div className={v.entryTop}>
          <a className={`${v.a} ${v.name}`} href={logHref(entry.username)}>
            {entry.name}
          </a>
          {entry.greeting ? <ChatText className={v.greeting} text={entry.greeting} colour={entry.greetingColour} effect={0} /> : null}
        </div>
        <div className={v.activity}>
          {entry.icon ? (
            <span className={v.icon} aria-hidden>
              {entry.icon.type === "skill" ? <SkillIcon stat={entry.icon.stat} size={18} /> : <ItemIcon id={entry.icon.id} size={18} />}
            </span>
          ) : null}
          <span>{entry.activity}</span>
          <time className={v.when} dateTime={entry.at}>
            {formatWhen(entry.at)}
          </time>
        </div>
      </div>
    </li>
  );
}

/** A clan in a list: crest, name, members, motto. */
export function ClanRow({ clan, founded }: { clan: ClanListing; founded?: string }) {
  return (
    <li className={v.clan}>
      <Crest id={clan.crest} size="s" label={`Crest: ${crestName(clan.crest)}`} />
      <div className={v.entryMain}>
        <div className={v.entryTop}>
          <a className={`${v.a} ${v.name}`} href={clanHref(clan.slug)}>
            {clan.name}
          </a>
          <span className={v.dim}>
            {clan.members} {clan.members === 1 ? "member" : "members"}
            {founded ? ` · founded ${founded}` : ""}
          </span>
        </div>
        {clan.motto ? (
          <p className={v.motto}>
            <ChatText text={clan.motto} colour={0} effect={0} />
          </p>
        ) : null}
      </div>
    </li>
  );
}
