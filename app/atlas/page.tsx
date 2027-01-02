import type { Metadata } from "next";

import Atlas from "@/components/atlas/Atlas";
import { parseAtlas } from "@/lib/map/deep-zoom";

export const metadata: Metadata = {
  title: "Atlas",
  description: "The Zanaris world map, zoomable from the whole world down to single tiles: the surface, the underground and everywhere else.",
};

/** The deep-zoom map, the whole page: `?at=x.z.zoom` says where it opens. */
export default async function AtlasPage({ searchParams }: PageProps<"/atlas">) {
  const at = (await searchParams).at;
  return <Atlas start={parseAtlas(typeof at === "string" ? at : null)} />;
}
