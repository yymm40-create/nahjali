import { NextResponse } from "next/server";
import { mahdiRoute, readJson, requireId, requireProfile } from "@/lib/mahdi/server/api";
import { countTubeView } from "@/lib/mahdi/server/tube";

export const runtime = "nodejs";

/**
 * `{ projectId }`: the page saw a part of this project really play (3 seconds). Counted once per person per project per
 * day; answers the project's views. Quiet (`ready: false`) before SQL 0140.
 */
export const POST = mahdiRoute(async (req: Request) => {
  const { user } = await requireProfile(req);
  const b = await readJson(req);
  return NextResponse.json(await countTubeView(user.id, requireId(b.projectId)));
});
