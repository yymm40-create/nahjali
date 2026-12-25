// «اشحن رصيدك» — an order to top up the balance: started (the bank data shown) → «تم التحويل» (the owner's phone buzzes) → the owner's
// «✅» adds the balance ONCE (credited_at is marked first, so a repeat can never add it twice) or «❌». Server only.
// The order also keeps where the buyer came from (`source`, migration 0090; the insert works without the column too) and the
// confirm that adds the balance reports the Purchase to Meta's Conversions API when it is set up (never waited for).

import { after } from "next/server";
import { UserError } from "@/lib/api";
import { sendPurchase } from "@/lib/meta-capi";
import { SOURCE_KEYS } from "@/lib/track";
import type { AdContext } from "@/lib/track-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { grantCoins } from "@/lib/coins";
import { cleanPhone, type Bank } from "@config/course";
import { activeCode, codeMark, CREDITS, discounted, packOf, type CreditSettings } from "@config/credits";
import { loadSettings as loadCourseSettings } from "@/lib/course/settings";
import { addInvoice, getInvoice, invoicePaid, paylinkEnabled } from "./paylink";
import * as moyasar from "./moyasar";
import { checkoutUrl, formEnabled, formPaymentPaid } from "./checkout";
import { loadCreditSettings } from "./settings";
import { notifyCreditTransfer } from "./telegram";

const db = () => createAdminClient();

export type CreditStatus = "started" | "transferred" | "confirmed" | "rejected";

export interface CreditOrder {
  id: string;
  userId: string | null;
  email: string;
  name: string;
  phone: string;
  packId: string;
  packName: string;
  price: number;
  credit: number;
  status: CreditStatus;
  transferredAt: string | null;
  confirmedAt: string | null;
  creditedAt: string | null;
  note: string;
  createdAt: string;
  /** where the buyer came from (utm_*, ref, click ids, landing, last; Meta's fbp/fbc; the buyer's ip/ua), or null */
  source: Record<string, string> | null;
}

const view = (r: Record<string, unknown>): CreditOrder => ({
  id: r.id as string,
  userId: (r.user_id as string | null) ?? null,
  email: String(r.email ?? ""),
  name: String(r.name ?? ""),
  phone: String(r.phone ?? ""),
  packId: String(r.pack_id ?? ""),
  packName: String(r.pack_name ?? ""),
  price: Number(r.price_sar ?? 0),
  credit: Number(r.credit_sar ?? 0),
  status: r.status as CreditStatus,
  transferredAt: (r.transferred_at as string | null) ?? null,
  confirmedAt: (r.confirmed_at as string | null) ?? null,
  creditedAt: (r.credited_at as string | null) ?? null,
  note: String(r.note ?? ""),
  createdAt: String(r.created_at),
  source: r.source && typeof r.source === "object" && !Array.isArray(r.source) ? (r.source as Record<string, string>) : null,
});

/** The page's source object, checked: known keys only (ten at most), strings cut to 100 characters; the request's ad data on top. */
export function cleanSource(input: unknown, ad?: Partial<Pick<AdContext, "fbp" | "fbc" | "ip" | "ua">> | null): Record<string, string> | null {
  const out: Record<string, string> = {};
  if (input && typeof input === "object" && !Array.isArray(input)) {
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (Object.keys(out).length >= 10) break;
      if (SOURCE_FIELDS.has(k) && typeof v === "string" && v.trim()) out[k] = v.trim().slice(0, 100);
    }
  }
  if (ad?.fbp) out.fbp = ad.fbp.slice(0, 100);
  if (ad?.fbc) out.fbc = ad.fbc.slice(0, 100);
  if (ad?.ip) out.ip = ad.ip.slice(0, 45);
  if (ad?.ua) out.ua = ad.ua.slice(0, 200);
  return Object.keys(out).length ? out : null;
}
const SOURCE_FIELDS = new Set<string>([...SOURCE_KEYS, "landing", "last"]);

/** The database has no `source` column yet (migration 0090 not run): Postgres 42703, or PostgREST's schema cache PGRST204. */
const noSourceColumn = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42703" || e.code === "PGRST204") && /source/i.test(e.message ?? "");

/** Writes the order with its source; when the column is missing, once more without it. */
async function saveOrder<T extends { data: unknown; error: { code?: string; message?: string } | null }>(run: (withSource: boolean) => PromiseLike<T>): Promise<T> {
  const first = await run(true);
  return first.error && noSourceColumn(first.error) ? run(false) : first;
}

const NO_TABLE = "شحن الرصيد ما انضاف للحين في قاعدة البيانات: شغّل ملف SQL رقم 0049 في Supabase.";
const wrap = (e: { message?: string } | null) => {
  if (e) throw new UserError(/relation|does not exist|schema cache|PGRST205/i.test(e.message ?? "") ? NO_TABLE : "تعذّر تنفيذ الطلب. جرّب مرة ثانية.", 500);
};

/**
 * «ادفع الآن»: the order for a package and the bank data to transfer to (the same bank data as the course, set in /admin/course).
 * `b.source` is where the visitor came from as the page knows it; `ad` what the request itself carries (Meta's cookies, ip, ua).
 */
export async function startCreditOrder(user: { id: string; email?: string | null }, b: { pack: unknown; name: unknown; phone: unknown; source?: unknown; code?: unknown }, ad?: Partial<Pick<AdContext, "fbp" | "fbc" | "ip" | "ua">> | null): Promise<{ order: CreditOrder; bank: Bank }> {
  const [s, course] = await Promise.all([loadCreditSettings(), loadCourseSettings()]);
  const pack = packOf(s, b.pack);
  if (!pack) throw new UserError("هذي الباقة غير متاحة؛ حدّث الصفحة.", 409);
  const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2 || name.length > 80) throw new UserError("اكتب اسمك الثلاثي (يساعدنا نطابق التحويل).", 400);
  const phone = cleanPhone(b.phone);
  if (!phone) throw new UserError("رقم الجوال غير صحيح؛ اكتبه مع المفتاح أو بصيغة 05xxxxxxxx.", 400);
  const bank = course.bank;
  if (!bank.iban && !bank.account) throw new UserError("بيانات التحويل ما انضافت للحين؛ تواصل معنا وبنرسلها لك.", 503);

  const { data: rows, error } = await db().from("credit_orders").select("*").eq("user_id", user.id).in("status", ["started", "transferred"]).order("created_at", { ascending: false }).limit(20);
  wrap(error);
  const open = (rows ?? []).map(view);
  const at = new Date().toISOString();
  const same = open.find((o) => o.status === "started" && o.packId === pack.id);
  const source = cleanSource(b.source, ad);
  const p = await priced(s, pack, user.id, b.code);
  const fields = { email: user.email ?? "", name, phone, pack_name: p.name, price_sar: p.price, credit_sar: p.credit, updated_at: at };
  const withSource = (on: boolean) => (on && source ? { ...fields, source } : fields);
  if (same) {
    const { data, error: e2 } = await saveOrder((on) => db().from("credit_orders").update(withSource(on)).eq("id", same.id).eq("status", "started").select("*").single());
    wrap(e2);
    return { order: view(data!), bank };
  }
  if (open.length >= CREDITS.maxOpen) throw new UserError("عندك طلبات شحن مفتوحة كثيرة؛ انتظر تأكيد الموجودة أو راسلنا.", 429);
  const { data, error: e3 } = await saveOrder((on) => db().from("credit_orders").insert({ user_id: user.id, pack_id: pack.id, ...withSource(on) }).select("*").single());
  wrap(e3);
  return { order: view(data!), bank };
}

/**
 * The price with a discount code (none typed: the package's own). A code that is wrong, over, or already used by this account is
 * refused in words — the buyer typed it and expects it. The code goes into the package name («تجربة · كود X −15٪»).
 */
async function priced(s: CreditSettings, pack: { name: string; price: number; credit: number }, userId: string, raw: unknown): Promise<{ name: string; price: number; credit: number }> {
  if (raw === undefined || raw === null || String(raw).trim() === "") return pack;
  const c = activeCode(s, raw);
  if (!c) throw new UserError("كود الخصم غير صحيح أو انتهى وقته.", 400);
  const { count } = await db().from("credit_orders").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "confirmed").like("pack_name", `%${codeMark(c.code)}%`);
  if ((count ?? 0) > 0) throw new UserError("استخدمت هذا الكود من قبل؛ ينفع مرة وحدة لكل حساب.", 409);
  return { name: `${pack.name} · ${codeMark(c.code)} −${c.pct}٪`, price: discounted(pack.price, c.pct), credit: pack.credit };
}

/** The name on the bank transfer («اسم الدافع»), kept in the order's note beside the Telegram message so the owner can match the money. */
export const PAYER_PREFIX = "payer:";
export const cleanPayer = (v: unknown) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) : "");
export const payerOf = (o: { note: string }) => (o.note.startsWith(PAYER_PREFIX) ? o.note.slice(PAYER_PREFIX.length) : "");

/** «تم التحويل»: the owner is told at once (his phone buzzes), with the payer's name when the buyer wrote it. */
export async function markCreditTransferred(user: { id: string }, orderId: string, payer?: unknown): Promise<CreditOrder> {
  const { data: row, error } = await db().from("credit_orders").select("*").eq("id", orderId).eq("user_id", user.id).maybeSingle();
  wrap(error);
  if (!row) throw new UserError("ما لقينا هذا الطلب.", 404);
  const o = view(row);
  if (o.status === "transferred" || o.status === "confirmed") return o;
  if (o.status !== "started") throw new UserError("هذا الطلب مغلق؛ ابدأ طلبًا جديدًا.", 409);
  const at = new Date().toISOString();
  const name = cleanPayer(payer);
  const { data, error: e2 } = await db().from("credit_orders").update({ status: "transferred", transferred_at: at, updated_at: at, ...(name ? { note: `${PAYER_PREFIX}${name}` } : {}) }).eq("id", o.id).eq("status", "started").select("*").maybeSingle();
  wrap(e2);
  const done = data ? view(data) : o;
  try {
    await notifyCreditTransfer(done);
  } catch (e) {
    console.error("credits notify", e);
  }
  return done;
}

/** The balance, added ONCE: the mark is set first; if the wallet fails the mark goes back, so «أكّد» again adds it. */
async function credit(o: CreditOrder, at: string): Promise<CreditOrder> {
  if (!o.userId || o.creditedAt) return o;
  const { data: marked } = await db().from("credit_orders").update({ credited_at: at }).eq("id", o.id).is("credited_at", null).select("*").maybeSingle();
  if (!marked) return o;
  try {
    await grantCoins(o.userId, o.credit * 100, `شحن رصيد: باقة ${o.packName}`);
    return view(marked);
  } catch (e) {
    await db().from("credit_orders").update({ credited_at: null }).eq("id", o.id);
    throw e;
  }
}

/** The owner saw the money: confirmed and the balance added (once, even if the first try failed). */
export async function confirmCreditOrder(id: string, by: string): Promise<{ order: CreditOrder; already: boolean }> {
  const at = new Date().toISOString();
  const { data, error } = await db().from("credit_orders").update({ status: "confirmed", confirmed_at: at, confirmed_by: by.slice(0, 120), updated_at: at }).eq("id", id).in("status", ["started", "transferred", "rejected"]).select("*").maybeSingle();
  wrap(error);
  let row = data;
  if (!row) {
    const { data: cur } = await db().from("credit_orders").select("*").eq("id", id).maybeSingle();
    if (!cur) throw new UserError("ما لقينا هذا الطلب.", 404);
    row = cur;
  }
  const o = view(row);
  const done = o.status === "confirmed" ? await credit(o, at) : o;
  // the balance was added NOW (not an earlier confirm repeated): the Purchase goes to Meta's Conversions API as well
  if (done.creditedAt && !o.creditedAt) reportPurchase(done);
  return { order: done, already: !data && !!o.creditedAt };
}

/**
 * Meta's Conversions API (src/lib/meta-capi.ts; nothing without META_CAPI_TOKEN): the browser already sent the Purchase at
 * «تم التحويل» with the order id as event_id, so this one is matched to it and counted once. Runs after the response (`after`),
 * or detached when there is no request to attach to; a failure is only logged — the confirm never waits for it or fails on it.
 */
function reportPurchase(o: CreditOrder): void {
  const s = o.source ?? {};
  const send = () =>
    sendPurchase({ orderId: o.id, email: o.email, valueSar: o.price, contentName: o.packName, fbp: s.fbp, fbc: s.fbc, ip: s.ip, ua: s.ua, at: o.transferredAt ?? o.createdAt, sourceUrl: "https://www.aljawadai.app/jawad-ai/credits" })
      .then((sent) => sent && console.log("meta capi purchase sent", o.id))
      .catch((e) => console.error("meta capi purchase", o.id, e));
  try {
    after(send);
  } catch {
    void send();
  }
}

/** The order behind a card payment (Paylink or Moyasar): the package, the name and number checked, the open-orders limit, saved as «started». */
async function newCardOrder(user: { id: string; email?: string | null }, b: { pack: unknown; name: unknown; phone: unknown; source?: unknown; code?: unknown }, ad: Partial<Pick<AdContext, "fbp" | "fbc" | "ip" | "ua">> | null | undefined) {
  const s = await loadCreditSettings();
  const pack = packOf(s, b.pack);
  if (!pack) throw new UserError("هذي الباقة غير متاحة؛ حدّث الصفحة.", 409);
  const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2 || name.length > 80) throw new UserError("اكتب اسمك (يظهر في إيصال الدفع).", 400);
  const phone = cleanPhone(b.phone);
  if (!phone) throw new UserError("رقم الجوال غير صحيح؛ اكتبه مع المفتاح أو بصيغة 05xxxxxxxx.", 400);
  const source = cleanSource(b.source, ad);
  const p = await priced(s, pack, user.id, b.code);
  const fields = { email: user.email ?? "", name, phone, pack_name: p.name, price_sar: p.price, credit_sar: p.credit };
  // pressing «ادفع» again (a closed payment window, Apple Pay cancelled, the back button) reuses the unpaid order of the same
  // package and price from the last hour instead of opening a new one — the buyer was blocked after 4 tries (16 Nov 2026)
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { data: again } = await db().from("credit_orders").select("*").eq("user_id", user.id).eq("status", "started").eq("pack_id", pack.id).eq("price_sar", p.price).gte("created_at", since).order("created_at", { ascending: false }).limit(1);
  if (again?.[0]) {
    const { data, error } = await db().from("credit_orders").update({ ...fields, updated_at: new Date().toISOString() }).eq("id", again[0].id).eq("status", "started").select("*").single();
    if (!error && data) return { order: view(data), pack: { ...pack, name: p.name, price: p.price }, name, phone };
  }
  // a new amount or package: this person's earlier UNPAID card tries are closed instead of blocking them (they still had
  // «عندك طلبات شحن مفتوحة كثيرة» after 4 tries, 16 Nov 2026). Safe for a late payment: confirmCreditOrder also accepts a
  // closed («rejected») order, and Moyasar's return / webhook settle it by its id. Bank-transfer orders are not touched.
  await db().from("credit_orders").update({ status: "rejected", note: "auto: replaced by a newer card try", updated_at: new Date().toISOString() }).eq("user_id", user.id).eq("status", "started").or("note.like.moyasar:%,note.like.paylink:%");
  const { count } = await db().from("credit_orders").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("status", "started").gte("created_at", since);
  if ((count ?? 0) >= CREDITS.maxOpen) throw new UserError("عندك طلبات شحن مفتوحة كثيرة؛ انتظر قليلًا أو راسلنا.", 429);
  const { data, error } = await saveOrder((on) => db().from("credit_orders").insert({ user_id: user.id, pack_id: pack.id, ...(on && source ? { ...fields, source } : fields) }).select("*").single());
  wrap(error);
  return { order: view(data!), pack: { ...pack, name: p.name, price: p.price }, name, phone };
}

/**
 * «ادفع بالبطاقة» (Paylink): the same order as the bank one, plus an invoice on Paylink's page (card, mada, Apple Pay, STC Pay).
 * Paylink's transaction number is kept in `note`, so the return can read the invoice and settle only what Paylink says is paid.
 */
export async function startPaylinkOrder(user: { id: string; email?: string | null }, b: { pack: unknown; name: unknown; phone: unknown; source?: unknown; code?: unknown }, ad: Partial<Pick<AdContext, "fbp" | "fbc" | "ip" | "ua">> | null | undefined, origin: string, debug = false): Promise<{ order: CreditOrder; url: string }> {
  if (!paylinkEnabled()) throw new UserError("الدفع بالبطاقة غير متاح الحين؛ استخدم التحويل البنكي.", 503);
  const { order, pack, name, phone } = await newCardOrder(user, b, ad);
  try {
    const inv = await addInvoice({
      orderNumber: order.id,
      amount: pack.price,
      clientName: name,
      clientMobile: phone,
      clientEmail: user.email ?? undefined,
      title: `رصيد الجواد الذكي — باقة ${pack.name}`,
      callBackUrl: `${origin}/api/credits/paylink/return?order=${order.id}`,
      cancelUrl: `${origin}/jawad-ai/credits?cancelled=1`,
    });
    await db().from("credit_orders").update({ note: `paylink:${inv.transactionNo}`, updated_at: new Date().toISOString() }).eq("id", order.id);
    return { order, url: inv.url };
  } catch (e) {
    console.error("paylink addInvoice", order.id, e);
    await db().from("credit_orders").update({ status: "rejected", note: "paylink: invoice failed", updated_at: new Date().toISOString() }).eq("id", order.id).eq("status", "started");
    // the owners see Paylink's own answer, to fix the keys or the address; buyers never do
    throw new UserError(`تعذّر فتح صفحة الدفع. جرّب مرة ثانية أو استخدم التحويل البنكي.${debug ? ` [للمالك: ${String(e).slice(0, 400)}]` : ""}`, 502);
  }
}

/**
 * The buyer is back from Paylink (or Paylink called): the invoice is READ from Paylink and only a paid one, for this order and this
 * price, adds the balance (confirmCreditOrder adds it once, however many times this runs). Returns the order and whether it is paid.
 */
export async function settlePaylinkOrder(orderId: string): Promise<{ order: CreditOrder; paid: boolean } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  const o = await getCreditOrder(orderId);
  if (!o) return null;
  const txn = /^paylink:(.+)$/.exec(o.note)?.[1];
  if (!txn) return { order: o, paid: false };
  if (o.status === "confirmed") return { order: o, paid: true };
  try {
    if (!invoicePaid(await getInvoice(txn), o.id, o.price)) return { order: o, paid: false };
  } catch (e) {
    console.error("paylink getInvoice", o.id, e);
    return { order: o, paid: false };
  }
  const { order } = await confirmCreditOrder(o.id, "paylink");
  return { order, paid: order.status === "confirmed" };
}

/**
 * «ادفع بالبطاقة» (Moyasar): the same order, plus an invoice on Moyasar's hosted page (card, mada). Moyasar's invoice id is kept
 * in `note`, so the return and the webhook read that invoice and settle only what Moyasar says is paid.
 */
export async function startMoyasarOrder(user: { id: string; email?: string | null }, b: { pack: unknown; name: unknown; phone: unknown; source?: unknown; code?: unknown }, ad: Partial<Pick<AdContext, "fbp" | "fbc" | "ip" | "ua">> | null | undefined, origin: string, debug = false): Promise<{ order: CreditOrder; url: string }> {
  if (!moyasar.moyasarEnabled()) throw new UserError("الدفع بالبطاقة غير متاح الحين؛ استخدم التحويل البنكي.", 503);
  const { order, pack } = await newCardOrder(user, b, ad);
  const description = `رصيد الجواد الذكي — باقة ${pack.name}`;
  // our own page with Moyasar's form (the Payments API), settled by settleCreditFormPayment; the invoice page only without its key
  if (formEnabled()) {
    await db().from("credit_orders").update({ note: "moyasar:form", updated_at: new Date().toISOString() }).eq("id", order.id);
    return { order, url: checkoutUrl(origin, { k: "credits", ref: order.id, a: moyasar.halalas(pack.price), d: description, back: "/jawad-ai/credits?cancelled=1" }) };
  }
  try {
    const inv = await moyasar.createInvoice({
      amount: pack.price,
      description,
      callbackUrl: `${origin}/api/credits/moyasar/webhook?order=${order.id}`,
      successUrl: `${origin}/api/credits/moyasar/return?order=${order.id}`,
      backUrl: `${origin}/jawad-ai/credits?cancelled=1`,
    });
    await db().from("credit_orders").update({ note: `moyasar:${inv.id}`, updated_at: new Date().toISOString() }).eq("id", order.id);
    return { order, url: inv.url };
  } catch (e) {
    console.error("moyasar createInvoice", order.id, e);
    await db().from("credit_orders").update({ status: "rejected", note: "moyasar: invoice failed", updated_at: new Date().toISOString() }).eq("id", order.id).eq("status", "started");
    // the owners see Moyasar's own answer, to fix the key; buyers never do
    throw new UserError(`تعذّر فتح صفحة الدفع. جرّب مرة ثانية أو استخدم التحويل البنكي.${debug ? ` [للمالك: ${String(e).slice(0, 400)}]` : ""}`, 502);
  }
}

/**
 * The buyer is back from Moyasar (or Moyasar called): the invoice is READ from Moyasar and only a paid one, the one made for this
 * order, in riyals, for this price, adds the balance (once, however many times this runs).
 */
export async function settleMoyasarOrder(orderId: string): Promise<{ order: CreditOrder; paid: boolean } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  const o = await getCreditOrder(orderId);
  if (!o) return null;
  if (o.status === "confirmed") return { order: o, paid: true };
  const inv = /^moyasar:(.+)$/.exec(o.note)?.[1];
  // a form payment is settled from the payment itself (settleCreditFormPayment), never from an invoice
  if (!inv || inv === "form" || inv.startsWith("pay:")) return { order: o, paid: false };
  try {
    if (!moyasar.invoicePaid(await moyasar.getInvoice(inv), inv, o.price)) return { order: o, paid: false };
  } catch (e) {
    console.error("moyasar getInvoice", o.id, e);
    return { order: o, paid: false };
  }
  const { order } = await confirmCreditOrder(o.id, "moyasar");
  return { order, paid: order.status === "confirmed" };
}

/**
 * A payment on our checkout page (Moyasar's form), READ from Moyasar by the caller: only a paid one, in riyals, for this order's
 * price, made for THIS order (its metadata), adds the balance — once, however many times the return or the webhook runs.
 */
export async function settleCreditFormPayment(orderId: string, p: moyasar.Payment): Promise<{ order: CreditOrder; paid: boolean } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  const o = await getCreditOrder(orderId);
  if (!o) return null;
  if (o.status === "confirmed") return { order: o, paid: true };
  if (!formPaymentPaid(p, "credits", o.id, moyasar.halalas(o.price))) return { order: o, paid: false };
  await db().from("credit_orders").update({ note: `${p.metadata.gateway || "moyasar"}:pay:${p.id}`, updated_at: new Date().toISOString() }).eq("id", o.id);
  const { order } = await confirmCreditOrder(o.id, "moyasar");
  return { order, paid: order.status === "confirmed" };
}

export async function rejectCreditOrder(id: string, by: string, note = ""): Promise<CreditOrder> {
  const at = new Date().toISOString();
  const { data, error } = await db().from("credit_orders").update({ status: "rejected", note: `${by.slice(0, 60)}${note ? `: ${note}` : ""}`.slice(0, 400), updated_at: at }).eq("id", id).in("status", ["started", "transferred"]).select("*").maybeSingle();
  wrap(error);
  if (!data) throw new UserError("هذا الطلب ما عاد قابل للرفض (مؤكد أو مرفوض من قبل).", 409);
  return view(data);
}

export async function getCreditOrder(id: string): Promise<CreditOrder | null> {
  const { data } = await db().from("credit_orders").select("*").eq("id", id).maybeSingle();
  return data ? view(data) : null;
}

export async function myCreditOrders(userId: string): Promise<CreditOrder[]> {
  const { data, error } = await db().from("credit_orders").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(10);
  if (error) return [];
  return (data ?? []).map(view);
}

export async function listCreditOrders(status?: CreditStatus): Promise<CreditOrder[]> {
  let q = db().from("credit_orders").select("*").order("created_at", { ascending: false }).limit(300);
  if (status) q = q.eq("status", status);
  const { data, error } = await q;
  if (error) return [];
  return (data ?? []).map(view);
}

/** Has this person bought a package (an order the owner confirmed)? */
export async function hasPurchased(userId: string): Promise<boolean> {
  const { count, error } = await db().from("credit_orders").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "confirmed");
  return !error && (count ?? 0) > 0;
}
