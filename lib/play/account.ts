import type { Look } from "@/lib/chathead/look";

/** The website account `/play` shows: what `loadPlayAccount` reads. */
export type PlayAccount = {
  readonly username: string;
  readonly members: boolean;
  readonly staff: boolean;
  readonly registered: string | null;
  /** The world the account is in right now; 0 when it is not in the game. */
  readonly onlineWorld: number;
  readonly lastLogout: string | null;
  readonly mutedUntil: string | null;
  /** Unread messages; null when the read failed. */
  readonly unread: number | null;
  readonly citizenNumber: number | null;
  readonly invitedBy: string | null;
  readonly invitesEnabled: boolean;
  /** Unused invite links; null when the read failed. */
  readonly liveInvites: number | null;
  readonly clan: { readonly name: string; readonly slug: string; readonly rank: string } | null;
  readonly look: Look | null;
};
