import { NextResponse } from "next/server";
import { cleanTubeInput } from "@/lib/mahdi/tube/clean";
import { mahdiRoute, readJson, requireProfile, UserError } from "@/lib/mahdi/server/api";
import { createTubeProject, loadTube, requireTubeOwner } from "@/lib/mahdi/server/tube";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * «المهدي تيوب»: every published project with its parts, and my place in each part. `admin` tells the page to show the
 * owner's «أضف» (the owner also gets the hidden projects). `ready` is false until SQL 0138 runs.
 */
export const GET = mahdiRoute(async (req: Request) => {
  const { supabase, user } = await requireProfile(req);
  return NextResponse.json(await loadTube(supabase, user), { headers: NO_STORE });
});

/** The owner adds a project: its source, its kind and its parts in one go (checked again here: each part inside the kind's limit). */
export const POST = mahdiRoute(async (req: Request) => {
  const { user } = await requireTubeOwner(req);
  const input = cleanTubeInput(await readJson(req, 256 * 1024));
  if (!input.ok) throw new UserError(input.error, 400);
  return NextResponse.json({ id: await createTubeProject(input.value, user.id) });
});
