import { after, NextResponse } from "next/server";
import { handle, UserError } from "@/lib/api";
import { cardPaymentsOf } from "@/lib/credits/after-paid";
import { bnplFor, bnplRefused, BNPL_NAME, ensureBnplWebhook, isBnpl, saudiMobile, startBnpl } from "@/lib/credits/bnpl";
import { readTicket } from "@/lib/credits/checkout";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * «تابي» / «تمارا» on «صفحة الدفع». Body: { t: the page's signed ticket, provider, name, phone, email, check? }.
 * `check`: may this buyer use it → { ok, message? }. Otherwise one payment page is made at the provider → { url }.
 */
export const POST = handle(async (req: Request) => {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const ticket = readTicket(b.t);
  if (!ticket) throw new UserError("رابط الدفع انتهى؛ ارجع واضغط الدفع مرة ثانية.", 410);
  const { data } = await (await createClient()).auth.getUser();
  const user = data.user;
  if (!isBnpl(b.provider) || !bnplFor(user?.email).includes(b.provider)) throw new UserError("طريقة الدفع هذي غير متاحة الحين.", 403);
  const provider = b.provider;
  const phone = saudiMobile(b.phone);
  if (!phone) throw new UserError("اكتب رقم جوال سعودي بصيغة 05xxxxxxxx.", 400);
  const email = typeof b.email === "string" ? b.email.trim() : "";
  if (email.length > 128 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("اكتب بريدك الإلكتروني صحيح.", 400);
  if (b.check) {
    const message = await bnplRefused(provider, ticket.a, { phone, email });
    return NextResponse.json({ ok: !message, message });
  }
  const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 3 || name.length > 80 || !name.includes(" ")) throw new UserError("اكتب اسمك الأول واسم العائلة.", 400);
  const origin = new URL(req.url).origin;
  const paid = user ? await cardPaymentsOf(user.id).catch(() => []) : [];
  after(() => ensureBnplWebhook(provider, origin));
  const r = await startBnpl(provider, ticket, String(b.t), { name, phone, email, since: user?.created_at, paid }, origin, /Mobi|Android|iPhone/i.test(req.headers.get("user-agent") ?? "")).catch((e) => {
    console.error("bnpl start", provider, e);
    throw new UserError(`ما قدرنا نفتح صفحة ${BNPL_NAME[provider]}. جرّب مرة ثانية أو ادفع بالبطاقة.`, 502);
  });
  if ("refused" in r) throw new UserError(r.refused, 409);
  return NextResponse.json(r);
});
