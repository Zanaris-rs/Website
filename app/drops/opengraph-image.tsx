import { MONSTERS } from "@/lib/drops/drops";
import { SiteCard, cardResponse } from "@/lib/og/card";

/**
 * The drop pages' link preview (`/drops`, `/drops/items`); each monster's
 * own page draws its table instead (`[id]/opengraph-image.tsx`). Drawn
 * while building.
 */

export const alt = "Drop tables on Zanaris";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return cardResponse(<SiteCard title="Drop tables" line={`Exact drop chances for ${MONSTERS.length} monsters`} />);
}
