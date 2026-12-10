import { NextResponse } from "next/server";
import { mahdiRoute, UserError } from "@/lib/mahdi/server/api";
import { requireTubeMember, youtubeMeta } from "@/lib/mahdi/server/tube";
import { thumbOf, youtubeIdOf, youtubeStartOf } from "@/lib/mahdi/tube/youtube";

export const runtime = "nodejs";

/**
 * `?url=<a YouTube link>` → the video's id, its title and its channel (YouTube's oEmbed, asked from here because the
 * browser may not ask it directly). For «مقطع جديد» (any member who may add); the length is read by the page from the player itself.
 */
export const GET = mahdiRoute(async (req: Request) => {
  await requireTubeMember(req);
  const url = new URL(req.url).searchParams.get("url") ?? "";
  const id = youtubeIdOf(url);
  if (!id) throw new UserError("هذا مو رابط مقطع من يوتيوب.", 400);
  return NextResponse.json({ id, start: youtubeStartOf(url), thumb: thumbOf(id), ...(await youtubeMeta(id)) }, { headers: { "Cache-Control": "private, no-store" } });
});
