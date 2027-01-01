import type { Metadata } from "next";

import MarketSections from "@/components/market/MarketSections";
import OfferForm from "@/components/market/OfferForm";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import { readSession } from "@/lib/account/session-server";
import { readBoard } from "@/lib/market/rules";

export const metadata: Metadata = { title: "Post an offer", description: "Tell other players what you are buying or selling." };

export const dynamic = "force-dynamic";

/** `/market/post?item=&side=` — the offer form, filled in from an item's page when it came from one. */
export default async function PostOfferPage({ searchParams }: PageProps<"/market/post">) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const key of ["item", "side"] as const) {
    const value = raw[key];
    const first = Array.isArray(value) ? value[0] : value;
    if (first) params.set(key, first);
  }
  const board = readBoard(params);
  const session = await readSession();

  return (
    <>
      <MarketSections current="post" />
      <Panel>
        {session ? (
          <OfferForm initialItem={board.item} initialSide={board.side === "buy" ? "buy" : "sell"} username={session.u} />
        ) : (
          <p>
            <a className={frame.link} href="/account/login">
              Log in
            </a>{" "}
            to post an offer. Your offer goes up under your character&rsquo;s name.
          </p>
        )}
      </Panel>
    </>
  );
}
