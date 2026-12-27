import "server-only";

import type { Look } from "@/lib/chathead/look";
import { loadAccount } from "@/lib/account/profile-server";
import { readSession } from "@/lib/account/session-server";
import { query } from "@/lib/db";
import { parseClanOf, clanOfStatement } from "@/lib/clans/queries";
import { citizenStatement, invitesStatement, parseCitizen, parseInviteRow } from "@/lib/invite/queries";
import { parseUnread, unreadStatement } from "@/lib/messages/queries";
import { chatheadLooks } from "@/lib/outfits/looks";

import type { PlayAccount } from "./account";

/**
 * Who is signed in to the website, as `/play` shows them, or `null`.
 *
 * The game never learns this: the client stays upstream's and signs in on its
 * own login screen. This is only the website session, the same cookie the
 * account centre reads, so the window can say whose account it is showing.
 *
 * Only the profile decides signed in or out. Everything after it is a nicety
 * read on its own, so one failed read leaves a field empty rather than signing
 * anybody out.
 */
export async function loadPlayAccount(): Promise<PlayAccount | null> {
  const session = await readSession();
  if (!session) return null;
  const loaded = await loadAccount(session);
  if (loaded.status !== "ok") return null;
  const { profile } = loaded;
  const name = session.u;

  const [unread, citizen, clan, look, invites] = await Promise.all([
    nicety("unread", async () => {
      const s = unreadStatement(name);
      const rows = await query<{ unread: unknown }>(s.text, s.values);
      return parseUnread(rows[0]?.unread) ?? null;
    }),
    nicety("citizen", async () => {
      const s = citizenStatement(name);
      const rows = await query<Record<string, unknown>>(s.text, s.values);
      return parseCitizen(rows[0]);
    }),
    nicety("clan", async () => {
      const s = clanOfStatement(name);
      return parseClanOf(await query<Record<string, unknown>>(s.text, s.values));
    }),
    nicety("look", async (): Promise<Look | null> => (await chatheadLooks([name])).get(name) ?? null),
    nicety("invites", async () => {
      const s = invitesStatement(name);
      const rows = await query<Record<string, unknown>>(s.text, s.values);
      return rows.map(parseInviteRow).filter((r) => r?.state === "live").length;
    }),
  ]);

  return {
    username: name,
    members: profile.members,
    staff: profile.staffModLevel > 0,
    registered: profile.registrationDate,
    onlineWorld: profile.loggedIn,
    lastLogout: profile.logoutTime,
    mutedUntil: profile.mutedUntil,
    unread,
    citizenNumber: citizen?.citizenNumber ?? null,
    invitedBy: citizen?.invitedBy ?? null,
    invitesEnabled: citizen?.invitesEnabled ?? false,
    liveInvites: invites,
    clan: clan ? { name: clan.name, slug: clan.slug, rank: clan.rank } : null,
    look,
  };
}

async function nicety<T>(what: string, read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    console.error(`[play] ${what} read failed`, error);
    return null;
  }
}
