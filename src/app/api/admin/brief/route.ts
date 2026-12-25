import { NextResponse } from "next/server";
import { sendBrief } from "@/lib/admin/brief";
import { handle, requireApiUser, UserError } from "@/lib/api";
import { telegramFull } from "@/lib/course/telegram";
import { isAdmin } from "@config/site";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** «أرسله لي الحين»: yesterday's brief to the owner's Telegram, as often as he presses (the morning's one still comes). */
export const POST = handle(async () => {
  const user = await requireApiUser();
  if (!isAdmin(user.email)) throw new UserError("غير مسموح.", 404);
  if (!telegramFull()) throw new UserError("بوت تيليجرام مو مربوط: ناقص TELEGRAM_BOT_TOKEN أو TELEGRAM_CHAT_ID في Vercel.");
  await sendBrief().catch((e) => {
    console.error("brief send", e);
    throw new UserError("ما وصلت الرسالة لتيليجرام. جرّب بعد شوي.", 502);
  });
  return NextResponse.json({ ok: true });
});
