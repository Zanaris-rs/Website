import type { Metadata } from "next";

import PlayApp from "@/components/play/PlayApp";
import { latest } from "@/lib/news";
import { loadPlayAccount } from "@/lib/play/account-server";
import { earlyLookScript } from "@/lib/play/themes";
import { worldList } from "@/lib/title/fetch";

export const metadata: Metadata = {
  title: { absolute: "Zanaris" },
  description: "Play RuneScape as it was in 2004, with your chat, hiscores and clan beside the game.",
};

/** One reader's account is drawn into the page: never prerendered, never cached. */
export const dynamic = "force-dynamic";

const INVITE = /^[A-Za-z0-9_-]{6,64}$/;

/**
 * `/play`: Zanaris Kit's window in a browser, the game and the community in panes (`components/play/PlayApp.tsx`).
 *
 * `?invite=<code>` opens on the Welcome box with that invite ready.
 * `?at=<address>` is the address the browser opened (`proxy.ts` rewrites
 * every page address here): the app opens that place.
 * `NEXT_PUBLIC_PLAY_GAME_URL` swaps the world's client for a stand-in, and
 * `NEXT_PUBLIC_PLAY_CHAT=demo` swaps the chat for one that never leaves the
 * browser; both are for checking the window locally.
 */
export default async function Play(props: PageProps<"/play">) {
  const params = await props.searchParams;
  const raw = typeof params.invite === "string" ? params.invite : null;
  const invite = raw && INVITE.test(raw) ? raw : null;
  const at = typeof params.at === "string" ? params.at : null;
  const start = at && at.startsWith("/") && !at.startsWith("//") && at.length <= 512 ? at : null;

  const account = await loadPlayAccount();
  const news = latest(12).map((post) => ({
    slug: post.slug,
    title: post.title,
    date: post.date,
    category: post.category.name,
  }));

  return (
    <>
      {/* The theme last worn, on the window before it draws, so a reload never flashes stone (`lib/play/themes.ts`). */}
      <script dangerouslySetInnerHTML={{ __html: earlyLookScript() }} />
      <PlayApp
      account={account}
      worlds={worldList()}
      news={news}
      invite={invite}
      start={start}
      gameUrl={process.env.NEXT_PUBLIC_PLAY_GAME_URL?.trim() || null}
      chatMode={process.env.NEXT_PUBLIC_PLAY_CHAT === "demo" ? "demo" : "irc"}
      />
    </>
  );
}
