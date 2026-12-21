import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { requireFilmApiUser } from "@/lib/film/access";
import { createAnimeProject, type QuickAnime } from "@/lib/film/anime-studio";

/** «ستوديو الأنمي»: a new anime project (its name and idea; with `quick`, its first scene generating) → `{ id, warning? }`. */
export const POST = handle(async (req: Request) => {
  const user = await requireFilmApiUser();
  const body = (await req.json().catch(() => ({}))) as { title?: unknown; idea?: unknown; style?: unknown; ratio?: unknown; quick?: unknown };
  const q = body.quick && typeof body.quick === "object" ? (body.quick as QuickAnime) : undefined;
  const opts = { style: typeof body.style === "string" ? body.style : undefined, ratio: typeof body.ratio === "string" ? body.ratio : undefined, quick: q };
  // «quick»: the studio's chat — the project, its first scene and the generation in one go
  return NextResponse.json(await createAnimeProject(user, String(body.title ?? ""), String(body.idea ?? ""), opts));
});
