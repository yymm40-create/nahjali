import { NextResponse } from "next/server";
import { handle, requireApiUser, UserError } from "@/lib/api";
import { giftFilmsTaken, setGiftOffer } from "@/lib/film/anime-gift";
import { offerOpen } from "@config/anime-gift";
import { isAdmin } from "@config/site";

export const dynamic = "force-dynamic";

/** «🎁 هدية ستوديو الأنمي»: { on: true, films } opens the offer now for 24 hours; { on: false } ends it. */
export const POST = handle(async (req: Request) => {
  const user = await requireApiUser();
  if (!isAdmin(user.email)) throw new UserError("غير مسموح.", 404);
  const b = (await req.json().catch(() => ({}))) as { on?: unknown; films?: unknown };
  if (typeof b.on !== "boolean") throw new UserError("طلب غير صحيح.", 400);
  const offer = await setGiftOffer(b.on, Number(b.films), user.email ?? user.id);
  return NextResponse.json({ offer, open: offerOpen(offer), taken: offer ? await giftFilmsTaken(offer) : 0 });
});
