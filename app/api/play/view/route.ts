import type { NextRequest } from "next/server";

import { loadView, viewerSession } from "@/lib/play/view-server";
import { viewOf } from "@/lib/play/views";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * `GET /api/play/view?at=/adventurer/zezima`: the data behind one of the
 * app's native panes, read for whoever is signed in. 400 for an address the
 * app frames instead; 404 for one whose view reads its own data.
 */
export async function GET(request: NextRequest) {
  const at = request.nextUrl.searchParams.get("at") ?? "";
  if (viewOf(at) === null) return Response.json({ error: "no view" }, { status: 400, headers: NO_STORE });
  const response = await loadView(at, await viewerSession());
  if (response === null) return Response.json({ error: "no data" }, { status: 404, headers: NO_STORE });
  return Response.json(response, { headers: NO_STORE });
}
