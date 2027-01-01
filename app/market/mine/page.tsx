import type { Metadata } from "next";

import MarketSections from "@/components/market/MarketSections";
import MineList from "@/components/market/MineList";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import { loadAccount } from "@/lib/account/profile-server";
import { readSession } from "@/lib/account/session-server";
import { isConfigured } from "@/lib/db";
import type { MyOffer } from "@/lib/market/queries";
import { readMine } from "@/lib/market/route";

export const metadata: Metadata = { title: "Your offers", description: "Your offers on the market: bump, change or take them down." };

export const dynamic = "force-dynamic";

/** `/market/mine` — your offers, to bump, change, renew or take down. */
export default async function MyOffersPage() {
  // loadAccount checks the cookie is still good (a password change ends it),
  // as every page that reads an account's own things does.
  const cookie = await readSession();
  const session = cookie && (await loadAccount(cookie)).status === "ok" ? cookie : null;
  let mine: MyOffer[] | null = null;
  if (session && isConfigured()) {
    try {
      mine = await readMine(session.u);
    } catch (error) {
      console.error("[market] mine read failed", error);
    }
  }

  return (
    <>
      <MarketSections current="mine" />
      <Panel align="left">
        {!session ? (
          <p>
            <a className={frame.link} href="/account/login">
              Log in
            </a>{" "}
            to see your offers.
          </p>
        ) : mine === null ? (
          <p>The market is unavailable right now. Try again shortly.</p>
        ) : (
          <MineList initial={mine} />
        )}
      </Panel>
    </>
  );
}
