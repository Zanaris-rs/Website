import { loadPlayAccount } from "@/lib/play/account-server";

/**
 * `GET /api/play/me`: the signed-in website account as `/play` shows it, or
 * `{ "account": null }`.
 *
 * `/play` reads this after logging in or out in place, because reloading the
 * page to pick up the new cookie would restart the game. Never cached: it is
 * one reader's account.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const account = await loadPlayAccount();
  return Response.json({ account }, { headers: { "Cache-Control": "no-store" } });
}
