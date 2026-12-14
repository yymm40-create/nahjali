import { NextResponse } from "next/server";
import { handle, UserError } from "@/lib/api";
import { getOwnedProject, requireFilmApiUser } from "@/lib/film/access";
import { finalDone, finalUploadUrl, finishImage, finishLinks, finishMusic, finishState, finishUploadUrl, finishVoiceLine, saveFinish } from "@/lib/film/ad-finish-server";

// a music bed or a picture for a layer is made within the request
export const maxDuration = 300;

/** «✨ لمسات الإعلان»: the step's state (the ad's video, the brand, the saved touches, voices and sound touches). */
export const GET = handle(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireFilmApiUser();
  const { id } = await params;
  const project = await getOwnedProject(id, user.id);
  return NextResponse.json(await finishState(project, user), { headers: { "Cache-Control": "no-store" } });
});

/** `{ action, … }`: save · voice · music · image · upload_url · links · final_url · final_done (see lib/film/ad-finish-server). */
export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireFilmApiUser();
  const { id } = await params;
  const project = await getOwnedProject(id, user.id, "montage");
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  switch (b.action) {
    case "save":
      return NextResponse.json(await saveFinish(project, b.finish));
    case "voice":
      return NextResponse.json(await finishVoiceLine(project, user, b));
    case "music":
      return NextResponse.json(await finishMusic(project, user, b));
    case "image":
      return NextResponse.json(await finishImage(project, user, b));
    case "upload_url":
      return NextResponse.json(await finishUploadUrl(project, b.mime));
    case "links":
      return NextResponse.json(await finishLinks(project, user, b.refs));
    case "final_url":
      return NextResponse.json(await finalUploadUrl(project));
    case "final_done":
      await finalDone(project, b.path, b.durationSec);
      return NextResponse.json({ ok: true });
    default:
      throw new UserError("طلب غير معروف.", 400);
  }
});
