import { NextResponse } from "next/server";
import { handle, requireApiUser, UserError } from "@/lib/api";
import { BANK_TRANSFER_ENABLED } from "@config/pricing";
import { markTransferred } from "@/lib/course/orders";
import { loadSettings } from "@/lib/course/settings";
import { isLadder } from "@config/course";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** «دورة الجواد الذكي» · «تم التحويل»: the owner is told at once and the group's link is given. Body: { orderId }. */
export const POST = handle(async (req: Request) => {
  if (!BANK_TRANSFER_ENABLED) throw new UserError("التحويل البنكي متوقف؛ ادفع بالبطاقة.", 410);
  const user = await requireApiUser();
  const b = (await req.json().catch(() => ({}))) as { orderId?: unknown };
  if (typeof b.orderId !== "string" || !/^[0-9a-f-]{36}$/i.test(b.orderId)) throw new UserError("طلب غير صحيح.", 400);
  const order = await markTransferred({ id: user.id }, b.orderId);
  // the group's link comes now (joining is approved by the owner in WhatsApp, after he has seen the money)
  // only the clock course has a live group now: its live and whole-course buyers get the link; nobody else does
  const s = await loadSettings();
  const live = isLadder(s, order.courseId) && (order.product === "live" || order.product === "combo");
  // (without its code: an order for two carries the owner's code for two, which nobody sees)
  return NextResponse.json({ order: { ...order, code: "" }, groupLink: live ? s.groupLink : "" });
});
