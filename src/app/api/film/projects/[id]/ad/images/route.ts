import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { getOwnedProject, requireFilmApiUser } from "@/lib/film/access";
import { adImages, startAdImages } from "@/lib/film/ad-images";

// each picture is drawn in the background (after()), within this route's time limit
export const maxDuration = 300;

/** «🖼️ صور إعلانية»: the ad's still ads (polled while some are drawn). */
export const GET = handle(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireFilmApiUser();
  const { id } = await params;
  await getOwnedProject(id, user.id);
  return NextResponse.json({ images: await adImages(id) }, { headers: { "Cache-Control": "no-store" } });
});

/** `{ types, ratio, text }` → one paid still ad per kind (config/film-ad.ts AD_IMAGE_TYPES), with the brand's pictures. */
export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireFilmApiUser();
  const { id } = await params;
  const project = await getOwnedProject(id, user.id, "sheets");
  const body = (await req.json().catch(() => ({}))) as { types?: unknown; ratio?: unknown; text?: unknown };
  return NextResponse.json(await startAdImages(project, user, body));
});
