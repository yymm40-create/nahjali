import { NextResponse } from "next/server";
import { t } from "@/lib/mahdi/i18n";
import { mahdiRoute, readJson, requireId, requireProfile, UserError } from "@/lib/mahdi/server/api";
import { saveTubeProgress } from "@/lib/mahdi/server/tube";
import { TUBE_LIMITS } from "@/lib/mahdi/tube/types";

export const runtime = "nodejs";

/**
 * My place in one part: `{ videoId, positionSec, done?, saved? }` (the second of the source I stopped at; «شاهدته»;
 * «محفوظ»). My own row only. Quiet (`ready: false`) before SQL 0138.
 */
export const PUT = mahdiRoute(async (req: Request) => {
  const { supabase, user } = await requireProfile(req);
  const b = await readJson(req);
  const videoId = requireId(b.videoId);
  const positionSec = Number(b.positionSec);
  if (!Number.isInteger(positionSec) || positionSec < 0 || positionSec > TUBE_LIMITS.maxDuration) throw new UserError(t.errors.invalid, 400);
  if (("done" in b && typeof b.done !== "boolean") || ("saved" in b && typeof b.saved !== "boolean")) throw new UserError(t.errors.invalid, 400);
  return NextResponse.json(await saveTubeProgress(supabase, user.id, { videoId, positionSec, done: b.done as boolean | undefined, saved: b.saved as boolean | undefined }));
});
