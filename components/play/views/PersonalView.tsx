"use client";

import account from "@/components/account/Account.module.css";
import AccountCentre from "@/components/account/AccountCentre";
import ChangeEmailForm from "@/components/account/ChangeEmailForm";
import ChangePasswordForm from "@/components/account/ChangePasswordForm";
import BlockList from "@/components/adventurer-log/BlockList";
import CharacterLook from "@/components/adventurer-log/CharacterLook";
import CharacterSheet from "@/components/adventurer-log/CharacterSheet";
import CharacterWords from "@/components/adventurer-log/CharacterWords";
import CssEditor from "@/components/adventurer-log/CssEditor";
import LogShows from "@/components/adventurer-log/LogShows";
import InClan from "@/components/clans/InClan";
import NoClan from "@/components/clans/NoClan";
import InvitesPanel from "@/components/invite/InvitesPanel";
import MessageCentre from "@/components/messages/MessageCentre";
import MessageView from "@/components/messages/MessageView";
import NewTicketForm from "@/components/messages/NewTicketForm";
import TicketThread from "@/components/messages/TicketThread";
import AccountOutfitEditor from "@/components/outfits/AccountOutfitEditor";
import RecordsPanel from "@/components/records/RecordsPanel";
import frame from "@/components/site/Frame.module.css";
import site from "@/components/site/Site.module.css";
import { logHref } from "@/lib/adventurer-log/href";
import { sheetOf, wordsOf } from "@/lib/adventurer-log/persona-input";
import { displayName } from "@/lib/hiscores/format";
import type { AccountView, MessagesView, OwnerView } from "@/lib/play/views";

import s from "../Play.module.css";
import type { ViewCtx } from "./NativeView";
import v from "./Views.module.css";

/**
 * Your own places, drawn in the app: the website's own forms, which keep
 * their behaviour and their API calls, inside the kit's sections. The site's
 * panels and title boxes take the kit's look in a pane (`KIT_LOOK`), and so
 * do its inputs, buttons and tables. Nothing here moves the window: a form
 * that saves asks its place (`PlaceNav`, given by `NativeView`).
 */

/**
 * The site's building blocks, in the kit's look, inside `.personal` only.
 * Written with the class names the site's CSS modules give them at build
 * time, which no stylesheet of ours can name.
 */
const KIT_LOOK = `
.${v.personal} .${site.panelBox}, .${v.personal} .${site.titleBox} { width: 100%; margin: 0; }
.${v.personal} .${site.panelBox} + .${site.panelBox} { margin-top: 8px; }
.${v.personal} .${frame.panel} {
  background: var(--well); border: 2px solid var(--ed); border-bottom-color: var(--el); border-right-color: var(--el);
}
.${v.personal} .${site.titleBox} { text-align: left; margin-bottom: 8px; }
.${v.personal} .${site.titleBox} > .${frame.panel} {
  background: none; border: 0; border-bottom: 2px solid var(--ed); padding: 0 0 6px;
}
.${v.personal} .${site.titleBox} > .${frame.panel} > b:first-child {
  font: 400 16px var(--px); color: var(--gold); text-shadow: 1px 1px 0 #000;
}
.${v.personal} .${account.heading} { text-align: left; padding-bottom: 6px; }
.${v.personal} .${account.heading} > b:first-child {
  color: var(--dim); font: 700 12px Arial, sans-serif; letter-spacing: 0.04em; text-transform: uppercase;
}
.${v.personal} .${site.titleBox} > .${frame.panel} > br:first-of-type { display: none; }
.${v.personal} .${site.titleBox} > .${frame.panel} > a[href="/title"] { display: none; }
.${v.personal} .${site.titleBox} > .${frame.panel} > a[href="/title"] + span:first-of-type { margin-left: 10px; }
.${v.personal} .${frame.link}, .${v.personal} .${frame.linkGreen} { color: var(--link); }
`;

function Personal({ tabs, children }: { tabs?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={v.personal}>
      <style>{KIT_LOOK}</style>
      {tabs}
      <div className={v.personalBody}>{children}</div>
    </div>
  );
}

/** A personal pane's own tabs: links, so they move this pane like any link in it. */
function Tabs({ items, current }: { items: readonly (readonly [string, string])[]; current: string }) {
  return (
    <nav className={v.personalTabs} aria-label="Pages">
      {items.map(([href, label]) => (
        <a key={href} href={href} aria-current={href === current ? "page" : undefined}>
          {label}
        </a>
      ))}
    </nav>
  );
}

// ---------------------------------------------------------------- account

const ACCOUNT_TABS = [
  ["/account", "Account"],
  ["/account/invites", "Invites"],
  ["/account/email", "Email"],
  ["/account/password", "Password"],
] as const;

export function AccountPane({ data }: { data: AccountView }) {
  const here = data.page === "centre" ? "/account" : `/account/${data.page}`;
  return (
    <Personal tabs={<Tabs items={ACCOUNT_TABS} current={here} />}>
      {data.page === "centre" ? (
        <AccountCentre profile={data.profile} logins={data.logins} unread={data.unread} citizen={data.citizen} look={data.look} />
      ) : data.page === "email" ? (
        <ChangeEmailForm current={data.current} />
      ) : data.page === "password" ? (
        <ChangePasswordForm />
      ) : (
        <InvitesPanel citizen={data.citizen} invites={data.invites} />
      )}
    </Personal>
  );
}

// ---------------------------------------------------------------- your log

/**
 * The editor's own tabs: what your log shows. Your clan (Your clan › Manage)
 * and your records are places of their own, reached from the list of places,
 * so they draw no tabs here.
 */
const OWNER_TABS = [
  ["/account/adventurer-log/character", "Character"],
  ["/account/adventurer-log", "Log settings"],
] as const;

export function OwnerPane({ data }: { data: OwnerView }) {
  const editing = data.page !== "records" && data.page !== "clan";
  return (
    <Personal
      tabs={
        editing ? (
          <>
            <Tabs items={OWNER_TABS} current={data.page === "settings" ? "/account/adventurer-log" : "/account/adventurer-log/character"} />
            <div className={v.personalNote}>
              <span>
                You’re editing <b>your Adventurer Log</b>. What you save shows on it straight away, to everyone who opens it.
              </span>
            </div>
          </>
        ) : null
      }
    >
      <OwnerBody data={data} />
    </Personal>
  );
}

function OwnerBody({ data }: { data: OwnerView }) {
  switch (data.page) {
    case "records":
      return <RecordsPanel current={data.current} skills={data.skills} history={data.history} blocked={data.blocked} />;
    case "settings":
      return (
        <>
          <section className={v.personalSection}>
            <h3>What your log shows</h3>
            <LogShows initial={data.hidden} />
          </section>
          <section className={v.personalSection}>
            <h3>Your log’s style</h3>
            <CssEditor initial={data.css} disabled={data.cssDisabled} dropped={data.dropped} logHref={logHref(data.username)} />
          </section>
          <section className={v.personalSection}>
            <h3>Blocked players</h3>
            <BlockList owner={data.username} initial={data.blocked} replies={data.replies} />
          </section>
        </>
      );
    case "clan":
      return data.clan.kind === "none" ? (
        <NoClan invites={data.clan.invites} defaultCrest={data.clan.defaultCrest} defaultCrestName={data.clan.defaultCrestName} />
      ) : (
        <InClan
          me={data.username}
          myRank={data.clan.myRank}
          clan={data.clan.clan}
          crestName={data.clan.crestName}
          members={data.clan.members}
          notices={data.clan.notices}
          sent={data.clan.sent}
        />
      );
    case "look": {
      const c = data.character;
      return (
        <section className={v.personalSection}>
          <CharacterLook
            name={displayName(c.username)}
            username={c.username}
            joinedAt={c.joinedAt}
            persona={c.persona}
            initialOutfits={data.outfits}
            headLook={c.headLook}
            clan={data.clan}
          />
        </section>
      );
    }
    case "words": {
      const c = data.character;
      return (
        <section className={v.personalSection}>
          <CharacterWords
            name={displayName(c.username)}
            username={c.username}
            joinedAt={c.joinedAt}
            persona={c.persona}
            initial={wordsOf(c.persona)}
            outfitLook={c.outfitLook}
            headLook={c.headLook}
            clan={data.clan}
          />
        </section>
      );
    }
    case "sheet": {
      const c = data.character;
      return (
        <section className={v.personalSection}>
          <CharacterSheet
            name={displayName(c.username)}
            username={c.username}
            joinedAt={c.joinedAt}
            persona={c.persona}
            initial={sheetOf(c.persona, c.about)}
            outfitLook={c.outfitLook}
            headLook={c.headLook}
            clan={data.clan}
          />
        </section>
      );
    }
    case "outfit":
      return (
        <section className={v.personalSection}>
          <AccountOutfitEditor slot={data.slot} initial={data.initial} importOnLoad={data.importOnLoad} />
        </section>
      );
  }
}

// ---------------------------------------------------------------- messages

export function MessagesPane({ data }: { data: MessagesView }) {
  return (
    <Personal>
      {data.page === "centre" ? (
        <MessageCentre messages={data.messages} tickets={data.tickets} />
      ) : data.page === "message" ? (
        <MessageView message={data.message} />
      ) : data.page === "new" ? (
        <NewTicketForm />
      ) : (
        <TicketThread ticket={data.ticket} />
      )}
    </Personal>
  );
}

// ---------------------------------------------------------------- signed out

/** A place of your own, signed out: what it is, and the app's Log in. */
export function SignInView({ what, ctx }: { what: string; ctx: ViewCtx }) {
  return (
    <div className={v.state}>
      <p>Log in to the website to see {what}.</p>
      <button type="button" className={`${s.btn} ${s.btnRed}`} onClick={ctx.openLogin}>
        Log in
      </button>
    </div>
  );
}
