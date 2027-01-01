import { requireLiveSession } from "@/lib/account/session-server";
import { isConfigured } from "@/lib/db";
import { answerMine, fail, readMine } from "@/lib/market/route";

/** `GET /api/market/mine` — your listings: live, expired and removed by staff. Never cached. */

export const runtime = "nodejs";

export async function GET() {
  const live = await requireLiveSession();
  if (live.status !== "ok") return fail(live.refusal.error, live.refusal.status);
  if (!isConfigured()) return fail("unavailable", 503);
  try {
    return answerMine(await readMine(live.profile.username));
  } catch (error) {
    console.error("[market] mine read failed", error);
    return fail("unavailable", 503);
  }
}
