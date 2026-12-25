// «تابي» and «تمارا» (pay in instalments) on «صفحة الدفع» (src/lib/credits/checkout.ts), for every purchase that opens it. Server only.
//   TABBY_SECRET_KEY + TABBY_MERCHANT_CODE — from Tabby (sk_test_… while testing, sk_… after their check). Saudi address (api.tabby.sa).
//   TAMARA_API_TOKEN — from Tamara; TAMARA_ENV=live once they open the account, anything else is their sandbox.
// Without its keys a way is not shown at all. With TEST keys it is shown to the owners (and BNPL_TEST_EMAILS, e.g. the provider's
// tester) ONLY: a test payment costs nothing and still adds the balance, so a customer must never reach it.
// Flow: a session at the provider for the signed ticket's amount, kept as «bnpl:<our id>» → the buyer pays on the provider's page →
// back to /api/checkout/bnpl/return, and the provider POSTs /api/checkout/bnpl/webhook. Either way the payment is READ from the
// provider, captured in full (only a captured payment is settled to us), and then settled exactly like a card payment.
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdmin } from "@config/site";
import type { Ticket } from "./checkout";
import type { Payment } from "./moyasar";

export type BnplProvider = "tabby" | "tamara";
export const BNPL_PROVIDERS: readonly BnplProvider[] = ["tabby", "tamara"];
export const BNPL_NAME: Record<BnplProvider, string> = { tabby: "تابي", tamara: "تمارا" };
export const isBnpl = (v: unknown): v is BnplProvider => BNPL_PROVIDERS.includes(v as BnplProvider);

const env = (k: string) => process.env[k]?.trim() ?? "";
const TABBY = "https://api.tabby.sa";
const tamaraLive = () => env("TAMARA_ENV") === "live";
const tamaraBase = () => (tamaraLive() ? "https://api.tamara.co" : "https://api-sandbox.tamara.co");

export const bnplReady = (p: BnplProvider) => (p === "tabby" ? !!env("TABBY_SECRET_KEY") && !!env("TABBY_MERCHANT_CODE") : !!env("TAMARA_API_TOKEN"));
export const bnplTest = (p: BnplProvider) => (p === "tabby" ? env("TABBY_SECRET_KEY").startsWith("sk_test_") : !tamaraLive());
/** The ways this person may use: none without keys, and a way on test keys for the owners and the named testers only. */
export function bnplFor(email: string | null | undefined): BnplProvider[] {
  const e = (email ?? "").toLowerCase();
  const tester = !!e && (isAdmin(e) || env("BNPL_TEST_EMAILS").toLowerCase().split(",").map((x) => x.trim()).includes(e));
  return BNPL_PROVIDERS.filter((p) => bnplReady(p) && (!bnplTest(p) || tester));
}

export class BnplError extends Error {
  constructor(message: string, public status = 0) {
    super(message);
  }
}

async function call<T>(p: BnplProvider, path: string, method: "GET" | "POST", body?: unknown, timeout = 20_000): Promise<T> {
  const res = await fetch(`${p === "tabby" ? TABBY : tamaraBase()}${path}`, {
    method,
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      authorization: `Bearer ${env(p === "tabby" ? "TABBY_SECRET_KEY" : "TAMARA_API_TOKEN")}`,
      ...(p === "tabby" ? { "X-Merchant-Code": env("TABBY_MERCHANT_CODE") } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) throw new BnplError(`${p} ${path} ${res.status} ${text.slice(0, 300)}`, res.status);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new BnplError(`${p} ${path}: not JSON`);
  }
}

/** A Saudi mobile as «5xxxxxxxx», or null (both serve Saudi numbers for a Saudi merchant). */
export function saudiMobile(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const d = raw
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, "");
  return /^(?:00966|966)?0?(5\d{8})$/.exec(d)?.[1] ?? null;
}

const amountOf = (halalas: number) => (halalas / 100).toFixed(2);
const toHalalas = (v: unknown) => Math.round(Number(v) * 100);

export interface Buyer {
  name: string;
  /** 5xxxxxxxx */
  phone: string;
  email: string;
  /** when the account was made and what it paid before (ISO), for the provider's own check */
  since?: string;
  paid?: { amount: number; at: string }[];
}

interface TabbySession {
  status?: string;
  payment?: { id?: string };
  configuration?: { available_products?: { installments?: { web_url?: string }[] }; products?: { installments?: { rejection_reason?: string | null } } };
}

/** The words Tabby gives for a refusal; Tamara's says the same thing in its name. */
export function refusal(p: BnplProvider, reason?: string | null): string {
  if (p === "tabby" && reason === "order_amount_too_high") return "قيمة الطلب تفوق الحد الأقصى المسموح به حاليًا مع تابي. يُرجى تخفيض قيمة السلة أو استخدام وسيلة دفع أخرى.";
  if (p === "tabby" && reason === "order_amount_too_low") return "قيمة الطلب أقل من الحد الأدنى المطلوب لاستخدام خدمة تابي. يُرجى زيادة قيمة الطلب أو استخدام وسيلة دفع أخرى.";
  return `نأسف، ${BNPL_NAME[p]} غير قادرة على الموافقة على هذه العملية. الرجاء استخدام طريقة دفع أخرى.`;
}

/** May this buyer pay this amount this way? Null = yes; an error at the provider never hides the way (their own page decides). */
export async function bnplRefused(p: BnplProvider, halalas: number, buyer: Pick<Buyer, "phone" | "email">): Promise<string | null> {
  try {
    if (p === "tabby") {
      const r = await call<TabbySession>(p, "/api/v2/checkout", "POST", { payment: { amount: amountOf(halalas), currency: "SAR", buyer: { email: buyer.email, phone: `+966${buyer.phone}` } }, merchant_code: env("TABBY_MERCHANT_CODE") }, 8000);
      return r.status === "rejected" ? refusal(p, r.configuration?.products?.installments?.rejection_reason) : null;
    }
    const r = await call<{ is_eligible?: boolean }>(p, "/pre-checkout/v1/eligibility", "POST", { order: { amount: halalas / 100, currency: "SAR" }, customer: { phone_number: `+966${buyer.phone}`, email: buyer.email } }, 8000);
    return r.is_eligible === false ? refusal(p) : null;
  } catch (e) {
    console.error("bnpl eligibility", p, e);
    return null;
  }
}

export interface BnplRow {
  provider: BnplProvider;
  /** the provider's own id of the payment */
  pid: string;
  k: Ticket["k"];
  ref: string;
  a: number;
  d: string;
  /** the signed ticket, to open the same checkout page again after a cancel */
  t: string;
  at: string;
}
const db = () => createAdminClient();
const rowKey = (id: string) => `bnpl:${id}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function readBnpl(id: string): Promise<BnplRow | null> {
  if (!UUID.test(id)) return null;
  const { data, error } = await db().from("jawad_settings").select("value").eq("key", rowKey(id.toLowerCase())).maybeSingle();
  if (error) throw error;
  const v = data?.value as BnplRow | undefined;
  return v && isBnpl(v.provider) && v.pid ? v : null;
}

const dmy = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getUTCDate()).padStart(2, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${d.getUTCFullYear()}`;
};

/** The body of Tabby's session. Nothing is shipped: the address says so. */
export function tabbyBody(id: string, t: Ticket, b: Buyer, urls: { success: string; cancel: string; failure: string }) {
  const address = { city: "Riyadh", address: "Digital product, no shipping", zip: "00000" };
  const amount = amountOf(t.a);
  return {
    payment: {
      amount,
      currency: "SAR",
      description: t.d,
      buyer: { name: b.name, email: b.email, phone: `+966${b.phone}` },
      shipping_address: address,
      order: { reference_id: id, tax_amount: "0.00", shipping_amount: "0.00", discount_amount: "0.00", items: [{ reference_id: t.k, title: t.d, quantity: 1, unit_price: amount, discount_amount: "0.00", category: "Digital services" }] },
      buyer_history: { registered_since: b.since ?? new Date().toISOString(), loyalty_level: b.paid?.length ?? 0 },
      order_history: (b.paid ?? []).slice(-10).map((o) => ({ purchased_at: o.at, amount: amountOf(o.amount), payment_method: "card", status: "complete", buyer: { name: b.name, email: b.email, phone: `+966${b.phone}` }, shipping_address: address })),
      meta: { order_id: id },
    },
    lang: "ar",
    merchant_code: env("TABBY_MERCHANT_CODE"),
    merchant_urls: urls,
  };
}

/** The body of Tamara's session. */
export function tamaraBody(id: string, t: Ticket, b: Buyer, urls: { success: string; cancel: string; failure: string }, mobile: boolean) {
  const sar = (h: number) => ({ amount: h / 100, currency: "SAR" });
  const [first, ...rest] = b.name.split(" ");
  const dates = (b.paid ?? []).map((o) => o.at).sort();
  return {
    total_amount: sar(t.a),
    shipping_amount: sar(0),
    tax_amount: sar(0),
    order_reference_id: id,
    description: t.d.slice(0, 250),
    items: [{ reference_id: t.k, type: "Digital", name: t.d.slice(0, 250), sku: `jawad-${t.k}`, quantity: 1, unit_price: sar(t.a), total_amount: sar(t.a) }],
    consumer: { first_name: first, last_name: rest.join(" ") || first, phone_number: `+966${b.phone}`, email: b.email },
    country_code: "SA",
    merchant_url: urls,
    locale: "ar_SA",
    platform: "web",
    is_mobile: mobile,
    risk_assessment: {
      is_premium_customer: false,
      account_creation_date: dmy(b.since ?? new Date().toISOString()),
      total_order_count: dates.length,
      date_first_paid: dates.length ? dmy(dates[0]) : null,
      date_last_paid: dates.length ? dmy(dates[dates.length - 1]) : null,
    },
  };
}

/** One payment page at the provider (a new one for every press): its address, or the words of a refusal. */
export async function startBnpl(p: BnplProvider, ticket: Ticket, token: string, buyer: Buyer, origin: string, mobile: boolean): Promise<{ url: string } | { refused: string }> {
  const id = crypto.randomUUID();
  const back = (r: string) => `${origin}/api/checkout/bnpl/return?ref=${id}&r=${r}`;
  const urls = { success: back("ok"), cancel: back("cancel"), failure: back("failure") };
  let pid = "";
  let url = "";
  if (p === "tabby") {
    const r = await call<TabbySession>(p, "/api/v2/checkout", "POST", tabbyBody(id, ticket, buyer, urls));
    url = r.configuration?.available_products?.installments?.[0]?.web_url ?? "";
    pid = r.payment?.id ?? "";
    if (r.status === "rejected" || !url) return { refused: refusal(p, r.configuration?.products?.installments?.rejection_reason) };
  } else {
    const r = await call<{ order_id?: string; checkout_url?: string }>(p, "/checkout", "POST", tamaraBody(id, ticket, buyer, urls, mobile));
    url = r.checkout_url ?? "";
    pid = r.order_id ?? "";
  }
  if (!pid || !/^https:\/\//.test(url)) throw new BnplError(`${p} gave no payment page`);
  // written BEFORE the buyer leaves: without this line a paid payment could not be matched to its purchase
  const row: BnplRow = { provider: p, pid, k: ticket.k, ref: ticket.ref, a: ticket.a, d: ticket.d, t: token, at: new Date().toISOString() };
  const { error } = await db().from("jawad_settings").insert({ key: rowKey(id), value: row, updated_by: "bnpl" });
  if (error) throw error;
  return { url };
}

interface TabbyPayment {
  id?: string;
  status?: string;
  amount?: string;
  currency?: string;
  order?: { reference_id?: string };
  captures?: { amount?: string }[];
  refunds?: unknown[];
}
interface TamaraOrder {
  order_id?: string;
  order_reference_id?: string;
  status?: string;
  total_amount?: { amount?: number | string; currency?: string };
}

/** Is this Tabby payment for this row: its id, our id, the amount, riyals? */
const tabbyMine = (x: TabbyPayment, id: string, row: BnplRow) => x.id === row.pid && x.order?.reference_id === id && x.currency === "SAR" && toHalalas(x.amount) === row.a;
const tabbyCaptured = (x: TabbyPayment, a: number) => (x.captures ?? []).reduce((s, c) => s + toHalalas(c.amount), 0) >= a && !(x.refunds ?? []).length;
const tamaraMine = (x: TamaraOrder, id: string, row: BnplRow) => x.order_id === row.pid && x.order_reference_id === id && x.total_amount?.currency === "SAR" && toHalalas(x.total_amount?.amount) === row.a;

/**
 * The payment as the provider holds it, captured in full when the buyer has approved it: true only once the whole amount is
 * captured. The return and the webhook may both run it: a step the other one already took is refused, and the payment is read again.
 * Approved but not captured throws, so the webhook answers an error and the provider calls again.
 */
async function captured(id: string, row: BnplRow): Promise<boolean> {
  if (row.provider === "tabby") {
    const path = `/api/v2/payments/${encodeURIComponent(row.pid)}`;
    let x = await call<TabbyPayment>("tabby", path, "GET");
    if (!tabbyMine(x, id, row)) return false;
    if (x.status?.toUpperCase() === "AUTHORIZED" && !tabbyCaptured(x, row.a)) {
      // the same reference_id every time: a second try never captures twice
      await call("tabby", `${path}/captures`, "POST", { amount: amountOf(row.a), reference_id: `capture-${id}` }).catch((e) => console.error("tabby capture", id, e));
      x = await call<TabbyPayment>("tabby", path, "GET");
    }
    const done = tabbyMine(x, id, row) && tabbyCaptured(x, row.a);
    if (!done && x.status?.toUpperCase() === "AUTHORIZED") throw new BnplError(`tabby ${id}: approved but not captured`);
    return done;
  }
  const path = `/orders/${encodeURIComponent(row.pid)}`;
  let x = await call<TamaraOrder>("tamara", path, "GET");
  if (!tamaraMine(x, id, row)) return false;
  if (x.status === "approved") {
    await call("tamara", `${path}/authorise`, "POST").catch((e) => console.error("tamara authorise", id, e));
    x = await call<TamaraOrder>("tamara", path, "GET");
  }
  if (x.status === "authorised") {
    await call("tamara", "/payments/capture", "POST", { order_id: row.pid, total_amount: { amount: row.a / 100, currency: "SAR" }, shipping_info: { shipped_at: new Date().toISOString(), shipping_company: "Digital delivery" } }).catch((e) => console.error("tamara capture", id, e));
    x = await call<TamaraOrder>("tamara", path, "GET");
  }
  if (x.status === "approved" || x.status === "authorised") throw new BnplError(`tamara ${id}: approved but not captured`);
  return tamaraMine(x, id, row) && x.status === "fully_captured";
}

/** Our payment for this id, in the shape every purchase already settles (src/lib/credits/checkout-settle.ts), or null: unknown id. */
export async function bnplPayment(id: string): Promise<Payment | null> {
  const row = await readBnpl(id);
  if (!row) return null;
  const ok = await captured(id.toLowerCase(), row);
  return {
    id: id.toLowerCase(),
    amount: row.a,
    currency: "SAR",
    status: ok ? "paid" : "unpaid",
    invoiceId: "",
    description: `${row.d} · ${BNPL_NAME[row.provider]}`,
    metadata: { kind: row.k, ref: row.ref, gateway: row.provider },
    createdMs: Date.parse(row.at),
  };
}

/** Our webhook address registered at the provider, once per key, by itself (the first session after the keys are set). Never throws. */
export async function ensureBnplWebhook(p: BnplProvider, origin: string): Promise<void> {
  try {
    if (!origin.startsWith("https://")) return;
    const url = `${origin}/api/checkout/bnpl/webhook?p=${p}`;
    const hash = createHash("sha256").update(`${url}|${env(p === "tabby" ? "TABBY_SECRET_KEY" : "TAMARA_API_TOKEN")}|${env("TABBY_MERCHANT_CODE")}`).digest("hex").slice(0, 24);
    const key = `bnplhook:${p}:${hash}`;
    // the line is claimed first, so two buyers at once never register it twice; a failure gives it back for the next one
    const { error } = await db().from("jawad_settings").insert({ key, value: { url, at: new Date().toISOString() }, updated_by: "bnpl" });
    if (error) return;
    try {
      if (p === "tabby") await call(p, "/api/v1/webhooks", "POST", { url });
      else await call(p, "/webhooks", "POST", { type: "order", events: ["order_approved", "order_authorised", "order_captured"], url });
    } catch (e) {
      await db().from("jawad_settings").delete().eq("key", key);
      throw e;
    }
  } catch (e) {
    console.error("bnpl webhook register", p, e);
  }
}
