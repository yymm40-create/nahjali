import { NextResponse } from "next/server";
import { handle, requireApiUser } from "@/lib/api";
import { startAnnual } from "@/lib/jawad/server/annual";

export const dynamic = "force-dynamic";

/** «الخطة السنوية»: POST → { url } of our checkout page for the plan (signed in). */
export const POST = handle(async (req: Request) => {
  const user = await requireApiUser();
  return NextResponse.json(await startAnnual(user, new URL(req.url).origin));
});
