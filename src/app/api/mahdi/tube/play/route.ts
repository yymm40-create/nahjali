import { NextResponse } from "next/server";
import { mahdiRoute, requireId, requireProfile } from "@/lib/mahdi/server/api";
import { tubePlayLink } from "@/lib/mahdi/server/tube";

export const runtime = "nodejs";

/** `?id=<project>` → a link that plays the project's uploaded file for a few hours (members only; a hidden project only for the owner). */
export const GET = mahdiRoute(async (req: Request) => {
  const { supabase, user } = await requireProfile(req);
  const id = requireId(new URL(req.url).searchParams.get("id"));
  return NextResponse.json(await tubePlayLink(supabase, user, id), { headers: { "Cache-Control": "private, no-store" } });
});
