// «دورة الجواد الذكي» — the owner's phone: when a buyer presses «تم التحويل», a Telegram bot messages him the buyer's name, phone and
// e-mail with buttons: «✅ أكّد» (the buyer is unlocked and gets the gift at once), «❌ ارفض», and WhatsApp (a chat with the buyer, the
// group link already written in). The bot's token and the owner's chat number are set in Vercel (TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID),
// never in the code. Server only.

import { createHash } from "crypto";
import { COURSE, isLadder, PRODUCT_LABEL, waLink, type CourseSettings } from "@config/course";
import { LEARN } from "@config/learn";
import { friendUrl } from "./friend-link";
import type { Order } from "./orders";

const token = () => process.env.TELEGRAM_BOT_TOKEN ?? "";
export const ownerChat = () => process.env.TELEGRAM_CHAT_ID ?? "";
export const telegramReady = () => !!token();
export const telegramFull = () => !!token() && !!ownerChat();

/** The secret Telegram sends back with every update, so only Telegram can call our webhook (made from the token, nothing to store). */
export const webhookSecret = (t = token()) => createHash("sha256").update(`jawad-course:${t}`).digest("hex").slice(0, 48);

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

type Json = Record<string, unknown>;

async function call<T = Json>(method: string, body: Json): Promise<T> {
  const t = token();
  if (!t) throw new Error("TELEGRAM_BOT_TOKEN is not set");
  const res = await fetch(`https://api.telegram.org/bot${t}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  if (!res.ok || !j.ok) throw new Error(`Telegram ${method}: ${j.description ?? res.status}`);
  return j.result as T;
}

export const tgSend = (chat: string | number, text: string, keyboard?: unknown[][]) =>
  call("sendMessage", { chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true, ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}) });
export const tgEdit = (chat: string | number, messageId: number, text: string, keyboard?: unknown[][]) =>
  call("editMessageText", { chat_id: chat, message_id: messageId, text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: { inline_keyboard: keyboard ?? [] } });
export const tgAnswer = (id: string, text: string) => call("answerCallbackQuery", { callback_query_id: id, text, show_alert: false });

/** Points the bot at our webhook (with the secret) and returns the bot's name. */
export async function setupWebhook(origin: string): Promise<{ bot: string; url: string }> {
  const me = await call<{ username?: string }>("getMe", {});
  const url = `${origin}/api/course/telegram`;
  await call("setWebhook", { url, secret_token: webhookSecret(), allowed_updates: ["message", "callback_query"], drop_pending_updates: true });
  return { bot: me.username ?? "", url };
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("ar-SA-u-ca-gregory-nu-latn", { timeZone: "Asia/Riyadh", dateStyle: "short", timeStyle: "short" }) : "");

/** The message about one order (HTML for Telegram). */
export function orderText(o: Order, state = ""): string {
  return [
    state || "💰 <b>طلب تحويل جديد</b>",
    `👤 ${esc(o.name)}`,
    `📱 <code>${esc(o.phone)}</code>`,
    `✉️ ${esc(o.email)}`,
    `📦 ${esc(o.courseTitle ? `${o.courseTitle} · ${PRODUCT_LABEL[o.product]}` : PRODUCT_LABEL[o.product])} — <b>${o.amount} ريال</b>${o.was > o.amount ? ` (قيمتها ${o.was})` : ""}${o.bonus ? ` + ${o.bonus} زهرة هدية` : ""}`,
    // «ادفع عن الاثنين»: the price is the code's, but nobody typed it
    ...(o.seats === 2 ? ["👥 <b>عن شخصين</b>: عنده رابط يرسله للثاني، وتنفتح له الدورة على حسابه."] : o.code ? [`🏷️ كود الخصم: <code>${esc(o.code)}</code>`] : []),
    `🕒 ${when(o.transferredAt ?? o.createdAt)}`,
    ...(state ? [] : ["✅ بعد ما تضغط «أكّد الدفع» تظهر الدورة في «دوراتي» عنده مباشرة."]),
  ].join("\n");
}

/**
 * What the owner sends the buyer after confirming: the welcome with what they bought. On the clock course the live ticket gets the
 * live day and the WhatsApp group (no «دوراتي»: the recording isn't theirs), the whole course gets both, the recorded one «دوراتي».
 * `opens` is for a course with a page of its own (page-store.ts): when its lessons open while none is up, "" once they are there; such
 * a course has no part in the other courses' group.
 */
export function welcomeText(o: Order, s: CourseSettings, opens: string | null = null): string {
  const ladder = isLadder(s, o.courseId);
  const live = ladder && o.product !== "recorded";
  const rec = !ladder || o.product !== "live";
  const lines = [`هلا ${o.name} 🌸 تم تأكيد اشتراكك في ${o.courseTitle || COURSE.name}${ladder ? ` (${PRODUCT_LABEL[o.product]})` : ""} ✅`];
  if (live && s.liveWhen) lines.push(`🗓️ البث المباشر: ${s.liveWhen}`);
  if ((ladder ? live : opens === null) && s.groupLink) lines.push(`رابط المجموعة: ${s.groupLink}`);
  if (rec) lines.push(`${opens ? `الدروس تفتح ${opens}، وتلقاها` : ladder ? "والمسجلة تنزل لك" : "تلقاها الحين"} في حسابك في «دوراتي»: https://www.aljawadai.app${LEARN.base}`);
  if (o.bonus) lines.push(`وانضاف لرصيدك في الجواد ${o.bonus} زهرة هدية 🎁`);
  if (o.seats === 2) lines.push(`👥 وهذا رابط الشخص الثاني، أرسله له: يسجّل دخوله وتنفتح له الدورة على حسابه: ${friendUrl(o.id)}`);
  return lines.join("\n");
}

const rows = (o: Order, s: CourseSettings, done: boolean, opens: string | null = null): unknown[][] => [
  ...(done ? [] : [[{ text: "✅ أكّد الدفع", callback_data: `ok:${o.id}` }, { text: "❌ ارفض", callback_data: `no:${o.id}` }]]),
  ...(o.phone ? [[{ text: done ? "💬 أرسل له رسالة الترحيب" : "💬 واتساب", url: waLink(o.phone, done ? welcomeText(o, s, opens) : `هلا ${o.name}، وصلنا تحويلك لـ${o.courseTitle || COURSE.name}.`) }]] : []),
];
export { rows as orderButtons };

/** Tells the owner a buyer pressed «تم التحويل». Returns false when Telegram is not set up (the dashboard still lists the order). */
export async function notifyTransfer(o: Order, s: CourseSettings): Promise<boolean> {
  if (!telegramFull()) return false;
  await tgSend(ownerChat(), orderText(o), rows(o, s, false));
  return true;
}

/** Tells the owner a buyer PAID by card (it is confirmed already: the buyer is unlocked). The WhatsApp button carries the welcome. */
export async function notifyPaid(o: Order, s: CourseSettings, opens: string | null = null): Promise<boolean> {
  if (!telegramFull()) return false;
  await tgSend(ownerChat(), orderText(o, "💳 <b>دفع بالبطاقة — تأكّد تلقائيًا ✅</b>"), rows(o, s, true, opens));
  return true;
}
