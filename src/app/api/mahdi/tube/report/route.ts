import { NextResponse } from "next/server";
import { mahdiRoute, readJson, requireId, requireProfile } from "@/lib/mahdi/server/api";
import { reportTube } from "@/lib/mahdi/server/tube";
import { cleanReason } from "@/lib/mahdi/tube/open";

export const runtime = "nodejs";

/** «بلّغ» `{ projectId, reason? }`: one report per member per project (the owner hears; five reports hide it). Needs SQL 0140. */
export const POST = mahdiRoute(async (req: Request) => {
  const { user } = await requireProfile(req);
  const b = await readJson(req);
  return NextResponse.json(await reportTube(user.id, requireId(b.projectId), cleanReason(b.reason)));
});
