import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { requireFilmApiUser } from "@/lib/film/access";
import { openReadyProject } from "@/lib/film/anime-ready";

/** «افتح المشروع جاهز»: a shot of «ملف التعليم» as the person's own project → `{ id }`; nothing is generated. */
export const POST = handle(async (req: Request) => {
  const user = await requireFilmApiUser();
  const body = (await req.json().catch(() => ({}))) as { shot?: unknown };
  return NextResponse.json(await openReadyProject(user, body.shot));
});
