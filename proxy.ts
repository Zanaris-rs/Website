import { type NextRequest, NextResponse } from "next/server";

import { atlasToMap } from "@/lib/map/areas";
import { APP_CSP, entryFor } from "@/lib/play/entry";

/**
 * Every page address opens the app (`lib/play/entry.ts` says which
 * requests): the browser keeps the address it asked for, and `/play` opens
 * that place in a pane.
 */
export function proxy(request: NextRequest) {
  const url = request.nextUrl;
  // The Atlas was folded into the Map: its links land on the same spot there.
  if (url.pathname === "/atlas") return NextResponse.redirect(new URL(atlasToMap(url.searchParams.get("at")), url), 308);
  const entry = entryFor({
    method: request.method,
    path: url.pathname,
    search: url.search,
    dest: request.headers.get("sec-fetch-dest"),
    userAgent: request.headers.get("user-agent"),
  });
  if (entry.kind === "page") return NextResponse.next();
  const app = url.clone();
  app.pathname = "/play";
  app.search = "";
  app.searchParams.set("at", entry.at);
  const response = NextResponse.rewrite(app);
  // The app's own policy, whatever the address: the page this address
  // would have been sets its own, which is not the app's.
  response.headers.set("Content-Security-Policy", APP_CSP);
  return response;
}

export const config = {
  // Not Next's files, the API, or anything with an extension.
  matcher: ["/((?!_next/|api/|.*\\.[A-Za-z0-9]+$).*)"],
};
