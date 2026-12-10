import { NextResponse } from "next/server";
import { after } from "next/server";
import { handle, requireApiUser, UserError } from "@/lib/api";
import { redeemFilmTrial } from "@/lib/jawad/server/subscriptions";
import { filmTrialCode } from "@config/jawad/subscriptions";
import { countUse } from "@/lib/feature-use";
import { adContext, cleanSource } from "@/lib/track-server";
import { esc, ownerChat, telegramFull, tgSend } from "@/lib/course/telegram";
import { cleanContact, contactComplete, contactOf, saveContact } from "@/lib/contact";
import { createClient } from "@/lib/supabase/server";
import { waLink } from "@config/course";

/**
 * «🎁 عندك كود؟» in the film maker: a trial code («ali14») starts the one free attempt for this account. The person's name
 * and WhatsApp number come first (the owner, 10 December 2026: «ضروري ان يكتب رقم جواله قبل يتفعل الكود، ونحفظه عندنا»):
 * an account without them gets { needContact } and the box asks for them; sent with the code, they are saved on the account
 * (the same place as the first sign-in's) and kept with the trial.
 */
export const POST = handle(async (req: Request) => {
  const user = await requireApiUser();
  const b = (await req.json().catch(() => ({}))) as { code?: unknown; name?: unknown; phone?: unknown };
  const code = String(b.code ?? "").trim();
  if (!code || code.length > 32) throw new UserError("اكتب الكود.", 400);
  if (!filmTrialCode(code)) throw new UserError("الكود غير صحيح.", 403);
  let contact = contactOf(user);
  if (b.name !== undefined || b.phone !== undefined) {
    contact = cleanContact({ name: b.name, phone: b.phone });
    await saveContact(await createClient(), contact);
  }
  if (!contactComplete(contact)) {
    return NextResponse.json({ ok: false, needContact: true, error: "اكتب اسمك ورقم جوالك (واتساب) عشان نفعّل لك الكود.", name: contact.name, phone: contact.phone }, { status: 409 });
  }
  const r = await redeemFilmTrial(user.id, code, contact);
  // counted on the film maker's road, and told to the owner (who it is, their number, where they came from, today's seat)
  const source = cleanSource(adContext(req).source) ?? cleanSource((user.user_metadata as Record<string, unknown> | undefined)?.jw_src);
  after(async () => {
    await countUse(user.id, "film.code_redeemed");
    if (!telegramFull()) return;
    const from = source ? [source.utm_source, source.utm_campaign, source.ref, source.landing && !source.utm_source ? source.landing : ""].filter(Boolean).join(" · ") : "";
    await tgSend(
      ownerChat(),
      [`🎁 <b>تفعيل تجربة صانع الأفلام</b> (${esc(r.code)})`, `👤 ${esc(contact.name)}`, `📱 <code>${esc(contact.phone)}</code>`, `✉️ ${esc(user.email ?? "")}`, ...(from ? [`🔗 جا من: ${esc(from)}`] : []), `🎟️ اليوم: ${r.seat} من ${r.cap}`].join("\n"),
      [[{ text: "💬 واتساب", url: waLink(contact.phone, `السلام عليكم ${contact.name} 🌿 فعّلت تجربة صانع الأفلام في الجواد الذكي، إذا احتجت أي شي في فيلمك أنا موجود.`) }]],
    ).catch(() => null);
  });
  return NextResponse.json({ ok: true, end: r.end, lines: r.lines });
});
