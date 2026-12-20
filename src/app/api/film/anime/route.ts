import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { requireFilmApiUser } from "@/lib/film/access";
import { createAnimeProject } from "@/lib/film/anime-studio";

/** «ستوديو الأنمي»: a new anime project (its name and idea) → `{ id }`. */
export const POST = handle(async (req: Request) => {
  const user = await requireFilmApiUser();
  const body = (await req.json().catch(() => ({}))) as { title?: unknown; idea?: unknown };
  return NextResponse.json({ id: await createAnimeProject(user, String(body.title ?? ""), String(body.idea ?? "")) });
});
