import { NextResponse } from "next/server";
import { handle, UserError } from "@/lib/api";
import { getOwnedProject, requireFilmApiUser } from "@/lib/film/access";
import { hearVoice, placeSound, readTake, readUrl, savePlan, soundView, voiceConfirm, voiceUrl } from "@/lib/film/anime-sound";

// a clean separation of a take's sound takes a few minutes; laying an episode bakes each take's ambience
export const maxDuration = 800;

type Ctx = { params: Promise<{ id: string }> };

/** «ستوديو الأنمي» · «🎙️ الأصوات» and «🎚️ مونتاج الصوت»: an episode's lines, their voices, its takes and what was read of them (`?episode=`). */
export const GET = handle(async (req: Request, { params }: Ctx) => {
  const user = await requireFilmApiUser();
  const project = await getOwnedProject((await params).id, user.id);
  return NextResponse.json(await soundView(project, user, new URL(req.url).searchParams.get("episode")), { headers: { "Cache-Control": "no-store" } });
});

/**
 * The person's own voices: `voice_url { mime }` → upload → `voice_confirm { key, path, name }`; `voice_url { mime, hear }` →
 * upload → `hear { path }` gives the words of the files joined into one sound (charged). A take: `read_url { take }` → upload of its sound → `read { take, path, high? }`
 * (charged; `silent: true` for a video with no sound), `plan { take, plan }`. The episode: `place { episode, fresh?, takes }`.
 * (Casting, speaking and correcting the lines: the voices route.)
 */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const user = await requireFilmApiUser();
  const project = await getOwnedProject((await params).id, user.id, "director");
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  switch (b.action) {
    case "voice_url":
      return NextResponse.json(await voiceUrl(project, b.mime, b.hear));
    case "voice_confirm":
      await voiceConfirm(project, b);
      return NextResponse.json({ ok: true });
    case "hear":
      return NextResponse.json(await hearVoice(project, user, b));
    case "read_url":
      return NextResponse.json(await readUrl(project, b.take));
    case "read":
      await readTake(project, user, b);
      return NextResponse.json({ ok: true });
    case "plan":
      await savePlan(project, b.take, b.plan);
      return NextResponse.json({ ok: true });
    case "place":
      return NextResponse.json(await placeSound(project, user, b));
  }
  throw new UserError("طلب غير صحيح.", 400);
});
