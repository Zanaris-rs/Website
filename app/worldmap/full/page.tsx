import type { Metadata } from "next";

import WorldMapCanvas from "@/components/worldmap/WorldMapCanvas";

export const metadata: Metadata = {
  title: "World Map",
  description: "The map of the Zanaris world, filling the window.",
  robots: { index: false },
};

/**
 * The map applet alone, filling the window: no title, no instructions. It is
 * what the Map pane in /play shows; `/worldmap` is the page with the words.
 */
export default function FullWorldMap() {
  return <WorldMapCanvas fill />;
}
