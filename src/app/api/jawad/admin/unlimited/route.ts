import { NextResponse } from "next/server";
import { handle, UserError } from "@/lib/api";
import { requireJawadOwner } from "@/lib/jawad/server/access";
import { addPassMinutes, addPassWindow, giftPass, removePassWindow } from "@/lib/jawad/server/unlimited";
import { listAllUsers } from "@/lib/supabase/admin";
import { coinBalance, grantCoins } from "@/lib/coins";

export const dynamic = "force-dynamic";

/**
 * The owner's «متابعة اللامحدود» actions:
 *   { action: "minutes", userId, paymentId, minutes }  add (or take back, negative) minutes on one purchase of a pass
 *   { action: "window", userId, paymentId, from, hours } open a purchase again from `from` for `hours` (it goes on where it stopped)
 *   { action: "unwindow", userId, paymentId, from }     take such a window back
 *   { action: "gift", email, passes, hours }          give an account (by its email) passes for `hours` from now, no payment
 *   { action: "refund", userId, sar, note }            give riyals back to the person's wallet (a «grant» with the note)
 */
export const POST = handle(async (req: Request) => {
  await requireJawadOwner();
  const b = (await req.json().catch(() => ({}))) as { action?: string; email?: unknown; passes?: unknown; userId?: string; paymentId?: string; minutes?: unknown; sar?: unknown; note?: unknown; from?: unknown; hours?: unknown };
  if (b.action === "gift") {
    const email = String(b.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("اكتب إيميل صحيح.", 400);
    const user = (await listAllUsers()).find((u) => u.email?.toLowerCase() === email);
    if (!user) throw new UserError("ما لقينا حساب بهذا الإيميل (لازم يكون مسجّل في الموقع).", 404);
    const given = await giftPass(user.id, Array.isArray(b.passes) ? b.passes.map(String) : [], Number(b.hours));
    return NextResponse.json({ ok: true, given });
  }
  const userId = String(b.userId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new UserError("الحساب غير صحيح.", 400);
  if (b.action === "minutes") {
    const total = await addPassMinutes(userId, String(b.paymentId ?? ""), Number(b.minutes));
    return NextResponse.json({ ok: true, bonusMin: total });
  }
  if (b.action === "window") return NextResponse.json({ ok: true, windows: await addPassWindow(userId, String(b.paymentId ?? ""), String(b.from ?? ""), Number(b.hours)) });
  if (b.action === "unwindow") return NextResponse.json({ ok: true, windows: await removePassWindow(userId, String(b.paymentId ?? ""), String(b.from ?? "")) });
  if (b.action === "refund") {
    const halalas = Math.round(Number(b.sar) * 100);
    if (!Number.isFinite(halalas) || halalas <= 0 || halalas > 100_000) throw new UserError("اكتب مبلغ بالريال (أكثر من صفر، لين ١٠٠٠).", 400);
    const note = String(b.note ?? "").trim().slice(0, 120) || "تعويض من الجواد الذكي";
    await grantCoins(userId, halalas, note);
    return NextResponse.json({ ok: true, balance: await coinBalance(userId) });
  }
  throw new UserError("طلب غير معروف.", 400);
});
