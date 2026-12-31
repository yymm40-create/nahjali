import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { getOwnedProject, requireFilmApiUser } from "@/lib/film/access";
import { withProjectClaude } from "@/lib/film/journey";
import { checkVideos } from "@/lib/film/director";
import { runningImageJobs } from "@/lib/film/sheets";
import { animeAction, animeView, startQueued, type AnimeAction } from "@/lib/film/anime-studio";

// extracting a long script and writing a whole episode's prompts take a while
export const maxDuration = 800;

/** Every action of «ستوديو الأنمي» (config/film-anime-studio.ts); answers with the page's fresh view. */
export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireFilmApiUser();
  const { id } = await params;
  const project = await getOwnedProject(id, user.id, "director");
  const body = (await req.json().catch(() => ({}))) as AnimeAction;
  const r = await withProjectClaude(project, user.email, (body as { model?: unknown }).model, () => animeAction(project, user, body));
  return NextResponse.json({ ...r, view: await animeView(project, user) });
});

/** Polled while pictures or videos are made: finished videos are saved, and the smart director starts the scenes now free. */
export const GET = handle(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireFilmApiUser();
  const { id } = await params;
  const project = await getOwnedProject(id, user.id);
  // (a picture that never came is failed and given back, as on the film maker's pages)
  await Promise.all([checkVideos(project).catch(() => 0), runningImageJobs(project.id).catch(() => [])]);
  const warning = await startQueued(project, user).catch((e) => (e instanceof Error ? e.message : undefined));
  return NextResponse.json({ view: await animeView(project, user), warning }, { headers: { "Cache-Control": "no-store" } });
});
