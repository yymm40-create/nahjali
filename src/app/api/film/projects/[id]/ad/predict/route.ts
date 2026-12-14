import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { robotTurn } from "@/lib/claude-run";
import { getOwnedProject, requireFilmApiUser } from "@/lib/film/access";
import { predictAd } from "@/lib/film/ad-variants";

export const maxDuration = 300;

/** «🔮 توقّع أداء الإعلان»: Claude scores the ad's newest screenplay with its plan (charged like any of his replies). */
export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireFilmApiUser();
  const { id } = await params;
  const project = await getOwnedProject(id, user.id, "screenwriter");
  const body = (await req.json().catch(() => ({}))) as { model?: unknown };
  const r = await robotTurn(user, body.model, "🔮 توقّع أداء الإعلان", () => predictAd(project), undefined, { memory: "isolated", scope: "film" });
  return NextResponse.json({ prediction: r.prediction, coins: r.coins });
});
