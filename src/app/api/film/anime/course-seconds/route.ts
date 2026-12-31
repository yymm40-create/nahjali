import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { requireFilmApiUser } from "@/lib/film/access";
import { redeemCourseCode } from "@/lib/film/course-offer";

export const dynamic = "force-dynamic";

/** «🎁 كود الدورة» in «ستوديو الأنمي»: { code } → { left }, the free seconds now on the account. */
export const POST = handle(async (req: Request) => {
  const user = await requireFilmApiUser();
  const b = (await req.json().catch(() => ({}))) as { code?: unknown };
  return NextResponse.json(await redeemCourseCode(user, b.code));
});
