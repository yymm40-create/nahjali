import { NextResponse } from "next/server";
import { handle, requireApiUser, UserError } from "@/lib/api";
import { courseOfferAdmin, setCourseOffer } from "@/lib/film/course-offer";
import { isAdmin } from "@config/site";

export const dynamic = "force-dynamic";

/** «🎬 ثواني الدورة المجانية»: { on, word, course } → the offer as it stands, with how many used it. */
export const POST = handle(async (req: Request) => {
  const user = await requireApiUser();
  if (!isAdmin(user.email)) throw new UserError("غير مسموح.", 404);
  const b = (await req.json().catch(() => ({}))) as { on?: unknown; word?: unknown; course?: unknown };
  if (typeof b.on !== "boolean") throw new UserError("طلب غير صحيح.", 400);
  await setCourseOffer(b, user.email ?? user.id);
  return NextResponse.json(await courseOfferAdmin());
});
