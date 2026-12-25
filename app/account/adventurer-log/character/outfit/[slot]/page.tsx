import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import OwnerNav from "@/components/adventurer-log/OwnerNav";
import AccountOutfitEditor from "@/components/outfits/AccountOutfitEditor";
import Frame from "@/components/site/Frame";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";
import { requireSession } from "@/lib/account/session-server";
import { loadOutfit } from "@/lib/play/personal-data";

export const metadata: Metadata = {
  title: "Edit an outfit",
  description: "Dress your adventurer: what they wear, their body and its colours.",
};

export const dynamic = "force-dynamic";

/**
 * `/account/adventurer-log/character/outfit/<1-10>`: the outfit editor for
 * one slot, reached from Character › Look. Anything but 1 to 10 is a 404.
 * `?import=1` (Look's "Import your in-game look") imports the game's look
 * on load. The read is `loadOutfit`, shared with the app's Your log pane.
 */
export default async function OutfitEditorPage({
  params,
  searchParams,
}: PageProps<"/account/adventurer-log/character/outfit/[slot]">) {
  const { slot } = await params;
  const importOnLoad = (await searchParams).import === "1";
  const session = await requireSession();
  const loaded = await loadOutfit(session, slot, importOnLoad);
  if (loaded.status === "signed_out") redirect("/account/login");
  if (loaded.status === "missing") notFound();
  if (loaded.status !== "ok" || loaded.view.page !== "outfit") {
    return (
      <Unavailable
        title="Character"
        text={loaded.status === "ok" ? "" : loaded.text}
        links={[{ href: "/account", text: "Account Centre" }]}
      />
    );
  }
  const view = loaded.view;
  return (
    <Frame>
      <OwnerNav title="Character" username={view.username} current="character" />
      <Panel align="left" width="100%">
        <AccountOutfitEditor slot={view.slot} initial={view.initial} importOnLoad={view.importOnLoad} />
      </Panel>
    </Frame>
  );
}

function Unavailable({ title, text, links }: { title: string; text: string; links?: { href: string; text: string }[] }) {
  return (
    <Frame>
      <TitleBox title={title} links={links} />
      <Panel>
        <p>{text}</p>
      </Panel>
    </Frame>
  );
}
