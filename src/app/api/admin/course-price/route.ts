import { NextResponse } from "next/server";
import { handle, requireApiUser, UserError } from "@/lib/api";
import { priceOfferAdmin, setPriceOffer } from "@/lib/film/course-price";
import { isAdmin } from "@config/site";

export const dynamic = "force-dynamic";

/** «🏷️ سعر الدورة»: { on, word, course } → the code as it stands, with how many wrote it. */
export const POST = handle(async (req: Request) => {
  const user = await requireApiUser();
  if (!isAdmin(user.email)) throw new UserError("غير مسموح.", 404);
  const b = (await req.json().catch(() => ({}))) as { on?: unknown; word?: unknown; course?: unknown };
  if (typeof b.on !== "boolean") throw new UserError("طلب غير صحيح.", 400);
  await setPriceOffer(b, user.email ?? user.id);
  return NextResponse.json(await priceOfferAdmin());
});
