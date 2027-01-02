// «مؤثرات حيدرة» on a whole video: the work itself, started only by the connector's tool (a signed note that lives five
// minutes), in a function of its own because it carries the video tool.
import { after } from "next/server";
import { ffmpegReady } from "@/lib/jawad/server/ffmpeg";
import { runVideoFx } from "@/lib/jawad/server/video-effects";
import { claimVideoFx } from "@/lib/jawad/server/video-effects-state";
import { verify } from "@/lib/mcp/tokens";

export const dynamic = "force-dynamic";
export const maxDuration = 800;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { work?: unknown };
  const n = verify<{ user: string; upload: string; run: string }>("fx", body.work);
  if (!n) return Response.json({ error: "not allowed" }, { status: 401 });
  const work = await claimVideoFx(n.user, n.upload, n.run);
  if (!work) return Response.json({ error: "already started" }, { status: 409 });
  after(() => runVideoFx(work));
  return Response.json({ ok: true }, { status: 202 });
}

/** Whether the video tool runs here (nothing is made and nothing is spent). */
export async function GET() {
  return Response.json({ ready: await ffmpegReady() }, { headers: { "cache-control": "public, max-age=300" } });
}
