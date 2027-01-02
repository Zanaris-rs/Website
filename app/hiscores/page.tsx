import { Suspense } from "react";

import type { Metadata } from "next";

import HiscoresTable from "@/components/hiscores/HiscoresTable";
import Frame from "@/components/site/Frame";
import { OVERALL } from "@/lib/hiscores/categories";
import { DEFAULT_PROFILE, parseTableParams } from "@/lib/hiscores/params";
import { hiscoresCardHref, hiscoresTitle } from "@/lib/og/hiscores";

const DESCRIPTION = "Zanaris hiscores: rankings for Overall and every skill.";

/**
 * The title and the link preview follow the table the address is to, so a
 * shared `?category=9&name=zezima` shows that player's Woodcutting on its
 * card (`lib/og/hiscores.ts`). Reading the query makes the page render per
 * request; the table itself is still filled in on the client.
 */
export async function generateMetadata({ searchParams }: PageProps<"/hiscores">): Promise<Metadata> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (first !== undefined) query.set(key, first);
  }
  const parsed = parseTableParams(query);
  const title = parsed.ok ? hiscoresTitle(parsed.value) : "Hiscores";
  const image = hiscoresCardHref(
    parsed.ok ? parsed.value : { profile: DEFAULT_PROFILE, category: OVERALL, selection: { kind: "top" } },
  );
  return {
    title,
    description: DESCRIPTION,
    openGraph: { title, description: DESCRIPTION, images: [{ url: image, width: 1200, height: 630, alt: title }] },
    twitter: { card: "summary_large_image", images: [image] },
  };
}

export default function Hiscores() {
  return (
    <Frame>
      {/* `useSearchParams` needs a boundary: the frame prerenders, the table
          is filled in on the client. */}
      <Suspense fallback={null}>
        <HiscoresTable />
      </Suspense>
    </Frame>
  );
}
