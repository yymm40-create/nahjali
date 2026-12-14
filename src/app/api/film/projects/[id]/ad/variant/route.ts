import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { getOwnedProject, requireFilmApiUser } from "@/lib/film/access";
import { withProjectClaude } from "@/lib/film/journey";
import { makeAdVariant } from "@/lib/film/ad-variants";

// the copy's screenwriter writes in the background (after()), within this route's time limit
export const maxDuration = 800;

/**
 * «🔁 نسخة من إعلانك» (config/film-ad.ts AD_VARIANTS): `{ change, note }` → a new project copied from the ad up to its
 * approved screenplay, where the screenwriter changes only that. The original stays as it is.
 */
export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireFilmApiUser();
  const { id } = await params;
  const project = await getOwnedProject(id, user.id, "screenwriter");
  const body = (await req.json().catch(() => ({}))) as { change?: unknown; note?: unknown; model?: unknown };
  return NextResponse.json(await withProjectClaude(project, user.email, body.model, () => makeAdVariant(project, user, body.change, body.note)));
});
