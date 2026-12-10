import { NextResponse } from "next/server";
import { cleanTubePatch } from "@/lib/mahdi/tube/clean";
import { mahdiRoute, readJson, requireId, UserError } from "@/lib/mahdi/server/api";
import { deleteTubeProject, patchTubeProject, requireTubeMember } from "@/lib/mahdi/server/tube";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/** Its uploader or the owner edits a project: its title, words, speaker, topic, its parts' names and key moments (whether it shows: the owner). */
export const PATCH = mahdiRoute(async (req: Request, { params }: Ctx) => {
  const { user, admin } = await requireTubeMember(req);
  const id = requireId((await params).id);
  const patch = cleanTubePatch(await readJson(req, 256 * 1024));
  if (!patch.ok) throw new UserError(patch.error, 400);
  await patchTubeProject(id, patch.value, user.id, admin);
  return NextResponse.json({ ok: true });
});

/** Its uploader or the owner deletes a project, with its parts, everyone's place in them, and its uploaded file. */
export const DELETE = mahdiRoute(async (req: Request, { params }: Ctx) => {
  const { user, admin } = await requireTubeMember(req);
  await deleteTubeProject(requireId((await params).id), user.id, admin);
  return NextResponse.json({ ok: true });
});
