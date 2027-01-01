import "server-only";

import type { ManagedReply } from "@/components/adventurer-log/BlockList";
import type { TabMember } from "@/components/clans/InClan";
import { formatWhen, parseRecentLogin, type RecentLogin, recentLoginsStatement } from "@/lib/account/profile";
import { loadAccount } from "@/lib/account/profile-server";
import type { Session } from "@/lib/account/session";
import { excerpt, parseBody } from "@/lib/adventurer-log/body";
import { type CharacterData, loadCharacterFor } from "@/lib/adventurer-log/character-data";
import { sanitizeCss } from "@/lib/adventurer-log/css";
import { CSS_MAX } from "@/lib/adventurer-log/format";
import { outfitSlotFrom } from "@/lib/adventurer-log/href";
import {
  blocksStatement,
  logStatement,
  parseBlocks,
  parseLog,
  parseRecentReplies,
  recentRepliesStatement,
} from "@/lib/adventurer-log/queries";
import { toDisplayName } from "@/lib/base37";
import type { Look } from "@/lib/chathead/look";
import { CURATED_CRESTS, crestName } from "@/lib/clans/crests";
import { loadClan, loadClanOf, readClanOf } from "@/lib/clans/page-data";
import {
  clanInvitesForStatement,
  clanInvitesSentStatement,
  clanOfStatement,
  parseClanInvitesFor,
  parseClanInvitesSent,
  parseClanOf,
} from "@/lib/clans/queries";
import { query } from "@/lib/db";
import { type Citizen, citizenStatement, invitesStatement, parseCitizen, parseInviteRow, type InviteRow } from "@/lib/invite/queries";
import { inviteView } from "@/lib/invite/view";
import {
  messageStatement,
  messagesStatement,
  type MessageSummary,
  parseId,
  parseMessageDetail,
  parseMessageSummary,
  parseThread,
  parseTicketSummary,
  parseUnread,
  ticketsStatement,
  ticketThreadStatement,
  type TicketSummary,
  unreadStatement,
} from "@/lib/messages/queries";
import { chatheadLooks } from "@/lib/outfits/looks";
import { readOutfits } from "@/lib/outfits/route";
import {
  parseRecordCurrent,
  parseRecordHistoryRow,
  parseRecordSkillRow,
  recordAttemptSkillsStatement,
  recordCurrentStatement,
  recordHistoryStatement,
} from "@/lib/records/queries";
import { mailConfigured } from "@/lib/mail/resend";
import { blockedFrom } from "@/lib/records/verdict";

import type { AccountView, CharacterReading, MessagesView, OwnerView } from "./views";

/**
 * Your own places: what each of the website's personal pages reads, for the
 * signed-in session, read once here for both the page and the app's pane.
 * Every read keys on the session's own name, through functions the website
 * role can only execute, as the pages always have.
 *
 * Never redirects: a page turns `signed_out` into its redirect, a pane into
 * its Log in.
 */
export type Personal<T> =
  | { status: "signed_out" }
  | { status: "unavailable"; text: string }
  | { status: "missing"; text: string }
  | { status: "ok"; view: T };

const unavailable = (text: string) => ({ status: "unavailable" as const, text });
const ACCOUNT_DOWN = "The account centre is unavailable right now. Try again shortly.";
const MESSAGES_DOWN = "The Message Centre is unavailable right now. Try again shortly.";

/** The account behind the session; the profile, or what to answer instead. */
async function accountOf(session: Session | null, down: string) {
  if (!session) return { status: "signed_out" as const };
  const loaded = await loadAccount(session);
  if (loaded.status === "signed_out") return { status: "signed_out" as const };
  if (loaded.status === "unavailable") return unavailable(down);
  return { status: "ok" as const, profile: loaded.profile };
}

/** A read that decorates a page: its failure is logged and the page goes on without it. */
async function nicety<T>(label: string, read: () => Promise<T>): Promise<T | undefined> {
  try {
    return await read();
  } catch (error) {
    console.error(`[personal] ${label} read failed`, error);
    return undefined;
  }
}

// ---------------------------------------------------------------- account

export async function loadAccountCentre(session: Session | null): Promise<Personal<AccountView>> {
  const account = await accountOf(session, ACCOUNT_DOWN);
  if (account.status !== "ok") return account;
  const u = account.profile.username;
  const [logins, unread, citizen, look] = await Promise.all([
    nicety("recent logins", async () => {
      const recent = recentLoginsStatement(u);
      const rows = await query<Record<string, unknown>>(recent.text, recent.values);
      return rows.map(parseRecentLogin).filter((login): login is RecentLogin => login !== null);
    }),
    nicety("unread", async () => {
      const wanted = unreadStatement(u);
      const rows = await query<{ unread: unknown }>(wanted.text, wanted.values);
      return parseUnread(rows[0]?.unread);
    }),
    nicety("citizen", async () => {
      const wanted = citizenStatement(u);
      const rows = await query<Record<string, unknown>>(wanted.text, wanted.values);
      return parseCitizen(rows[0]) ?? undefined;
    }),
    nicety("chathead", async (): Promise<Look | null> => (await chatheadLooks([u])).get(u) ?? null),
  ]);
  return {
    status: "ok",
    // The salt is the session's check and never leaves the server.
    view: { kind: "account", page: "centre", profile: { ...account.profile, salt: "" }, logins: logins ?? [], unread, citizen, look: look ?? null },
  };
}

export async function loadChangeEmail(session: Session | null): Promise<Personal<AccountView>> {
  const account = await accountOf(session, ACCOUNT_DOWN);
  if (account.status !== "ok") return account;
  return { status: "ok", view: { kind: "account", page: "email", current: account.profile.email } };
}

export async function loadChangePassword(session: Session | null): Promise<Personal<AccountView>> {
  if (!session) return { status: "signed_out" };
  return { status: "ok", view: { kind: "account", page: "password" } };
}

export async function loadInvites(session: Session | null): Promise<Personal<AccountView>> {
  const down = "Invite links are unavailable right now. Try again shortly.";
  const account = await accountOf(session, down);
  if (account.status !== "ok") return account;
  const u = account.profile.username;
  let citizen: Citizen | null;
  let rows: InviteRow[];
  try {
    const wanted = citizenStatement(u);
    citizen = parseCitizen((await query<Record<string, unknown>>(wanted.text, wanted.values))[0]);
    const list = invitesStatement(u);
    rows = (await query<Record<string, unknown>>(list.text, list.values))
      .map(parseInviteRow)
      .filter((row): row is InviteRow => row !== null);
  } catch (error) {
    console.error("[invites] read failed", error);
    return unavailable(down);
  }
  if (!citizen) return unavailable(down);
  return { status: "ok", view: { kind: "account", page: "invites", citizen, invites: rows.map((row) => inviteView(row, formatWhen)), mail: mailConfigured() } };
}

// ---------------------------------------------------------------- your log

export async function loadMyRecords(session: Session | null): Promise<Personal<OwnerView>> {
  const down = "Records are unavailable right now. Try again shortly.";
  const account = await accountOf(session, down);
  if (account.status !== "ok") return account;
  const { username } = account.profile;
  try {
    const now = recordCurrentStatement(username);
    const current = parseRecordCurrent(await query<Record<string, unknown>>(now.text, now.values));
    let skills: ReturnType<typeof parseRecordSkillRow>[] = [];
    if (current.attempt && current.attempt.state !== "running") {
      const wanted = recordAttemptSkillsStatement(username, current.attempt.id);
      skills = (await query<Record<string, unknown>>(wanted.text, wanted.values)).map(parseRecordSkillRow);
    }
    const list = recordHistoryStatement(username);
    const history = (await query<Record<string, unknown>>(list.text, list.values)).map(parseRecordHistoryRow);
    return {
      status: "ok",
      view: { kind: "owner", page: "records", username, current, skills, history, blocked: blockedFrom(account.profile) },
    };
  } catch (error) {
    console.error("[records] account read failed", error);
    return unavailable(down);
  }
}

export async function loadLogSettings(session: Session | null): Promise<Personal<OwnerView>> {
  const down = "Your log settings are unavailable right now. Try again shortly.";
  const account = await accountOf(session, down);
  if (account.status !== "ok") return account;
  const { username } = account.profile;
  let header;
  let blocked: { username: string; name: string }[];
  try {
    const statement = logStatement(username, username);
    header = parseLog(await query<Record<string, unknown>>(statement.text, statement.values));
    const blocks = blocksStatement(username);
    blocked = parseBlocks(await query<Record<string, unknown>>(blocks.text, blocks.values)).map((row) => ({
      username: row.username,
      name: toDisplayName(row.username),
    }));
  } catch (error) {
    console.error("[adventurer-log] settings read failed", error);
    return unavailable(down);
  }
  if (header.result !== "ok") return unavailable(down);
  const dropped = header.cssDisabled ? [] : sanitizeCss(header.customCss, username, CSS_MAX).dropped;
  // The latest replies, for managing them from here: a nicety.
  const replies = await nicety("recent replies", async (): Promise<ManagedReply[]> => {
    const recent = recentRepliesStatement(username);
    return parseRecentReplies(await query<Record<string, unknown>>(recent.text, recent.values)).map((reply) => ({
      id: reply.replyId,
      author: reply.author,
      authorName: toDisplayName(reply.author),
      at: reply.createdAt,
      tokens: parseBody(reply.body),
      onUpdate: excerpt(reply.updateBody, 60),
    }));
  });
  return {
    status: "ok",
    view: {
      kind: "owner",
      page: "settings",
      username,
      hidden: { categories: header.hiddenCategories, parts: header.hiddenParts },
      css: header.customCss,
      cssDisabled: header.cssDisabled,
      dropped,
      blocked,
      replies: replies ?? null,
    },
  };
}

export async function loadMyClan(session: Session | null): Promise<Personal<OwnerView>> {
  const down = "Your clan is unavailable right now. Try again shortly.";
  const account = await accountOf(session, down);
  if (account.status !== "ok") return account;
  const { username } = account.profile;
  try {
    const of = clanOfStatement(username);
    const mine = parseClanOf(await query<Record<string, unknown>>(of.text, of.values));
    if (!mine) {
      const wanted = clanInvitesForStatement(username);
      const invites = parseClanInvitesFor(await query<Record<string, unknown>>(wanted.text, wanted.values));
      const first = CURATED_CRESTS[0];
      return {
        status: "ok",
        view: { kind: "owner", page: "clan", username, clan: { kind: "none", invites, defaultCrest: first, defaultCrestName: crestName(first) } },
      };
    }
    const loaded = await loadClan(mine.slug);
    if (!loaded) throw new Error(`clan_of named ${mine.slug}, which clan_page does not know`);
    const wanted = clanInvitesSentStatement(username);
    const sent = parseClanInvitesSent(await query<Record<string, unknown>>(wanted.text, wanted.values));
    const looks = (await nicety("roster chatheads", () => chatheadLooks(loaded.members.map((m) => m.username)))) ?? new Map<string, Look>();
    const members: TabMember[] = loaded.members.map((member) => ({ ...member, look: looks.get(member.username) ?? null }));
    return {
      status: "ok",
      view: {
        kind: "owner",
        page: "clan",
        username,
        clan: {
          kind: "member",
          myRank: mine.rank,
          clan: loaded.clan,
          crestName: crestName(loaded.clan.crest),
          members,
          notices: loaded.notices,
          sent,
        },
      },
    };
  } catch (error) {
    console.error("[clans] the clan tab read failed", error);
    return unavailable(down);
  }
}

const CHARACTER_DOWN = "Your character is unavailable right now. Try again shortly.";

function readingOf(data: CharacterData): CharacterReading {
  const { header } = data;
  return {
    username: header.username,
    joinedAt: header.joinedAt,
    about: header.about,
    persona: data.persona,
    headLook: data.headLook,
    outfitLook: header.look,
  };
}

export async function loadCharacter(session: Session | null, page: "look" | "words" | "sheet"): Promise<Personal<OwnerView>> {
  if (!session) return { status: "signed_out" };
  const loaded = await loadCharacterFor(session, { outfits: page === "look" });
  if (loaded.status === "signed_out") return loaded;
  if (loaded.status === "unavailable") return unavailable(CHARACTER_DOWN);
  const character = readingOf(loaded.data);
  const username = character.username;
  if (page === "sheet") {
    let clan: ClanOfOrDown;
    try {
      clan = await readClanOf(username);
    } catch (error) {
      console.error("[clans] the Sheet's clan read failed", error);
      clan = "unavailable";
    }
    return { status: "ok", view: { kind: "owner", page, username, character, clan } };
  }
  const clan = await loadClanOf(username);
  if (page === "look") {
    return { status: "ok", view: { kind: "owner", page, username, character, outfits: loaded.data.outfits!, clan } };
  }
  return { status: "ok", view: { kind: "owner", page, username, character, clan } };
}

type ClanOfOrDown = Awaited<ReturnType<typeof readClanOf>> | "unavailable";

export async function loadOutfit(session: Session | null, rawSlot: string, importOnLoad: boolean): Promise<Personal<OwnerView>> {
  const slot = outfitSlotFrom(rawSlot);
  if (slot === null) return { status: "missing", text: "There is no such outfit." };
  const down = "Outfits are unavailable right now. Try again shortly.";
  const account = await accountOf(session, down);
  if (account.status !== "ok") return account;
  try {
    const initial = await readOutfits(account.profile.username);
    return { status: "ok", view: { kind: "owner", page: "outfit", username: account.profile.username, slot, initial, importOnLoad } };
  } catch (error) {
    console.error("[outfits] account read failed", error);
    return unavailable(down);
  }
}

// ---------------------------------------------------------------- messages

export async function loadMessageCentre(session: Session | null): Promise<Personal<MessagesView>> {
  const account = await accountOf(session, MESSAGES_DOWN);
  if (account.status !== "ok") return account;
  const u = account.profile.username;
  let messages: MessageSummary[];
  try {
    const wanted = messagesStatement(u);
    messages = (await query<Record<string, unknown>>(wanted.text, wanted.values))
      .map(parseMessageSummary)
      .filter((message): message is MessageSummary => message !== null);
  } catch (error) {
    console.error("[messages] list read failed", error);
    return unavailable(MESSAGES_DOWN);
  }
  const tickets =
    (await nicety("ticket list", async () => {
      const wanted = ticketsStatement(u);
      return (await query<Record<string, unknown>>(wanted.text, wanted.values))
        .map(parseTicketSummary)
        .filter((ticket): ticket is TicketSummary => ticket !== null);
    })) ?? [];
  return { status: "ok", view: { kind: "messages", page: "centre", messages, tickets } };
}

export async function loadMessage(session: Session | null, rawId: string): Promise<Personal<MessagesView>> {
  const account = await accountOf(session, MESSAGES_DOWN);
  if (account.status !== "ok") return account;
  const id = parseId(rawId);
  if (id === null) return { status: "missing", text: "There is no such message." };
  let message;
  try {
    const wanted = messageStatement(account.profile.username, id);
    message = parseMessageDetail((await query<Record<string, unknown>>(wanted.text, wanted.values))[0]);
  } catch (error) {
    console.error("[messages] read failed", error);
    return unavailable(MESSAGES_DOWN);
  }
  if (!message) return { status: "missing", text: "There is no such message." };
  return { status: "ok", view: { kind: "messages", page: "message", message } };
}

export async function loadNewTicket(session: Session | null): Promise<Personal<MessagesView>> {
  const account = await accountOf(session, MESSAGES_DOWN);
  if (account.status === "signed_out") return account;
  return { status: "ok", view: { kind: "messages", page: "new" } };
}

export async function loadTicket(session: Session | null, rawId: string): Promise<Personal<MessagesView>> {
  const account = await accountOf(session, MESSAGES_DOWN);
  if (account.status !== "ok") return account;
  const id = parseId(rawId);
  if (id === null) return { status: "missing", text: "There is no such ticket." };
  let ticket;
  try {
    const wanted = ticketThreadStatement(account.profile.username, id);
    ticket = parseThread(await query<Record<string, unknown>>(wanted.text, wanted.values));
  } catch (error) {
    console.error("[messages] ticket thread read failed", error);
    return unavailable(MESSAGES_DOWN);
  }
  if (!ticket) return { status: "missing", text: "There is no such ticket." };
  return { status: "ok", view: { kind: "messages", page: "ticket", ticket } };
}
