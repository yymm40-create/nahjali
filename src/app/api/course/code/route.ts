import { NextResponse } from "next/server";
import { handle, requireApiUser, UserError } from "@/lib/api";
import { openByCode } from "@/lib/course/open-code";
import { codePrice } from "@/lib/course/orders";

export const dynamic = "force-dynamic";

/** «عندك كود خصم؟» · Body: { courseId, code } → { price } when the code is one of that course's active codes. Public (the price is all it tells). «كود فتح الدورة» → { opened }: the course is open on the account of who wrote it. */
export const POST = handle(async (req: Request) => {
  const b = (await req.json().catch(() => ({}))) as { courseId?: unknown; code?: unknown };
  const r = await codePrice(typeof b.courseId === "string" ? b.courseId : "", b.code);
  if (!r) {
    const opened = await openByCode(await requireApiUser().catch(() => null), b.code);
    if (opened) return NextResponse.json({ opened });
  }
  if (!r) throw new UserError("كود الخصم غير صحيح.", 400);
  return NextResponse.json({ code: r.code, price: r.price });
});
