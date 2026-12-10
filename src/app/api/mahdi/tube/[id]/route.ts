import { NextResponse } from "next/server";
import { cleanTubePatch } from "@/lib/mahdi/tube/clean";
import { mahdiRoute, readJson, requireId, UserError } from "@/lib/mahdi/server/api";
import { deleteTubeProject, patchTubeProject, requireTubeOwner } from "@/lib/mahdi/server/tube";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/** The owner edits a project: its title, words, speaker, topic, whether it shows, and its parts' names and key moments. */
export const PATCH = mahdiRoute(async (req: Request, { params }: Ctx) => {
  await requireTubeOwner(req);
  const id = requireId((await params).id);
  const patch = cleanTubePatch(await readJson(req, 256 * 1024));
  if (!patch.ok) throw new UserError(patch.error, 400);
  await patchTubeProject(id, patch.value);
  return NextResponse.json({ ok: true });
});

/** The owner deletes a project, with its parts, everyone's place in them, and its uploaded file. */
export const DELETE = mahdiRoute(async (req: Request, { params }: Ctx) => {
  await requireTubeOwner(req);
  await deleteTubeProject(requireId((await params).id));
  return NextResponse.json({ ok: true });
});
