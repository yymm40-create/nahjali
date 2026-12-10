import { NextResponse } from "next/server";
import { cleanTubeInput } from "@/lib/mahdi/tube/clean";
import { mahdiRoute, readJson, requireProfile, UserError } from "@/lib/mahdi/server/api";
import { createTubeProject, loadTube, requireTubeMember } from "@/lib/mahdi/server/tube";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * «المهدي تيوب»: every published project with its parts, and my place in each part. `canAdd` tells the page to show «أضف»
 * (every member of the community, and the owner); `admin` is the owner (who also gets the hidden projects); each project
 * carries its views, `mine` and its uploader. `ready` is false until SQL 0138 runs.
 */
export const GET = mahdiRoute(async (req: Request) => {
  const { supabase, user } = await requireProfile(req);
  return NextResponse.json(await loadTube(supabase, user), { headers: NO_STORE });
});

/**
 * A member (of the community) or the owner adds a project: its source, its kind and its parts in one go (checked again
 * here: each part inside the kind's limit; a member at most 10 a day).
 */
export const POST = mahdiRoute(async (req: Request) => {
  const { user, admin } = await requireTubeMember(req);
  const input = cleanTubeInput(await readJson(req, 256 * 1024));
  if (!input.ok) throw new UserError(input.error, 400);
  return NextResponse.json({ id: await createTubeProject(input.value, user.id, admin) });
});
