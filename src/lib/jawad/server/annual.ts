// «الخطة السنوية» (config/jawad/annual.ts): the purchase, the month's balance landing on the day of the purchase, and what is
// left of the month before taken back when the next lands (and when the year ends). Purchases are kept in jawad_settings under
// «annual:<user id>» (no new table); every balance moved carries a ref made of the payment and the month, so running it twice
// changes nothing. Run by the hourly cron (/api/cron/annual) and whenever the person opens the plan's page. Server only.

import { UserError } from "@/lib/api";
import { halalas, moyasarEnabled, type Payment } from "@/lib/credits/moyasar";
import { checkoutUrl, formEnabled, formPaymentPaid } from "@/lib/credits/checkout";
import { createAdminClient } from "@/lib/supabase/admin";
import { coinBalance, giftCoinsOnce } from "@/lib/coins";
import { giveNoSlowGift } from "./unlimited";
import { ANNUAL, annualLeftover, annualMonthAt, annualMonthsDue } from "@config/jawad/annual";

const db = () => createAdminClient();
const keyOf = (userId: string) => `annual:${userId}`;
const MONTH = ANNUAL.monthlySar * 100;

export interface AnnualBought {
  paymentId: string;
  paidAt: string;
}

export async function readAnnual(userId: string): Promise<AnnualBought[]> {
  const { data } = await db().from("jawad_settings").select("value").eq("key", keyOf(userId)).maybeSingle();
  const list = (data?.value as { bought?: unknown } | null)?.bought;
  return Array.isArray(list) ? (list as AnnualBought[]).filter((b) => b && typeof b.paymentId === "string" && Number.isFinite(Date.parse(b.paidAt))) : [];
}

async function writeAnnual(userId: string, bought: AnnualBought[]) {
  const { error } = await db().from("jawad_settings").upsert({ key: keyOf(userId), value: { bought }, updated_at: new Date().toISOString(), updated_by: userId });
  if (error) throw error;
}

const grantRef = (paymentId: string, n: number) => `annual:${paymentId}:m${n + 1}`;
const expireRef = (paymentId: string, n: number) => `annual:${paymentId}:x${n + 1}`;

async function seen(userId: string, ref: string) {
  const { data } = await db().from("smart_coin_ledger").select("id").eq("user_id", userId).eq("ref", ref).limit(1);
  return !!data?.length;
}

/** What was spent from the wallet from `fromMs` to `toMs` (charges less what came back of them; top-ups and gifts not counted). */
async function spentBetween(userId: string, fromMs: number, toMs: number): Promise<number> {
  const { data, error } = await db()
    .from("smart_coin_ledger")
    .select("delta")
    .eq("user_id", userId)
    .in("reason", ["reserve", "settle", "refund"])
    .gte("created_at", new Date(fromMs).toISOString())
    .lt("created_at", new Date(toMs).toISOString());
  if (error) throw error;
  return Math.max(0, -((data ?? []) as { delta: number }[]).reduce((n, r) => n + (Number(r.delta) || 0), 0));
}

/** Takes back what is left of month `n` of a purchase, once (it ended at the start of month n + 1). */
async function expireMonth(userId: string, b: AnnualBought, n: number) {
  const ref = expireRef(b.paymentId, n);
  if (await seen(userId, ref)) return;
  const from = annualMonthAt(Date.parse(b.paidAt), n);
  const to = annualMonthAt(Date.parse(b.paidAt), n + 1);
  const left = annualLeftover(MONTH, await spentBetween(userId, from, to), Math.max(0, (await coinBalance(userId)) ?? 0));
  // a zero is written too, so the month is closed once
  const { error } = await db().rpc("adjust_smart_coins", { p_user: userId, p_delta: -left, p_reason: "expire", p_ref: ref, p_label: `انتهى رصيد الشهر ${n + 1} من ${ANNUAL.name}`, p_allow_negative: false });
  if (error) throw error;
}

/**
 * Brings one person's annual plans up to `now`: every month that landed gets its balance (once), and before it the month
 * before is closed (what is left taken back); a year that ended closes its last month.
 */
export async function settleAnnual(userId: string, now = Date.now()): Promise<void> {
  for (const b of await readAnnual(userId)) {
    const paid = Date.parse(b.paidAt);
    const due = annualMonthsDue(paid, now);
    for (let n = 0; n < due; n++) {
      if (await seen(userId, grantRef(b.paymentId, n))) continue;
      if (n > 0) await expireMonth(userId, b, n - 1);
      await giftCoinsOnce(userId, MONTH, grantRef(b.paymentId, n), `${ANNUAL.name}: رصيد الشهر ${n + 1} من ${ANNUAL.months}`);
    }
    // the year is over: its last month closes
    if (due === ANNUAL.months && annualMonthAt(paid, ANNUAL.months) <= now) await expireMonth(userId, b, ANNUAL.months - 1);
  }
}

/** Everyone with an annual plan still running (or ended within the last day): brought up to now. For the cron. */
export async function settleAllAnnual(now = Date.now()): Promise<number> {
  const { data } = await db().from("jawad_settings").select("key").like("key", "annual:%");
  let n = 0;
  for (const r of data ?? []) {
    const userId = String(r.key).slice("annual:".length);
    if (!/^[0-9a-f-]{36}$/i.test(userId)) continue;
    await settleAnnual(userId, now).then(() => n++, (e) => console.error("annual settle", userId, e));
  }
  return n;
}

export interface AnnualStatus {
  paidAt: string;
  /** the month running now (1 … 12), or 0 once the year is over */
  month: number;
  /** when the next month's balance lands, or null after the last */
  next: string | null;
  /** when the year ends */
  end: string;
  /** what is left of this month's balance (halalas) */
  monthLeft: number;
}

/** The person's annual plans as the page shows them (settled first). */
export async function annualStatus(userId: string, now = Date.now()): Promise<AnnualStatus[]> {
  await settleAnnual(userId, now).catch((e) => console.error("annual settle", userId, e));
  const out: AnnualStatus[] = [];
  const balance = Math.max(0, (await coinBalance(userId)) ?? 0);
  for (const b of await readAnnual(userId)) {
    const paid = Date.parse(b.paidAt);
    const end = annualMonthAt(paid, ANNUAL.months);
    const due = annualMonthsDue(paid, now);
    const over = now >= end;
    const from = annualMonthAt(paid, Math.max(0, due - 1));
    out.push({
      paidAt: b.paidAt,
      month: over ? 0 : due,
      next: due < ANNUAL.months ? new Date(annualMonthAt(paid, due)).toISOString() : null,
      end: new Date(end).toISOString(),
      monthLeft: over ? 0 : annualLeftover(MONTH, await spentBetween(userId, from, now).catch(() => 0), balance),
    });
  }
  return out;
}

// ───────── buying ─────────

const refOf = (userId: string) => `${userId}|${ANNUAL.key}`;

/** Starts a purchase: our checkout page for the plan's price, tied to this account. */
export async function startAnnual(user: { id: string }, origin: string): Promise<{ url: string }> {
  if (!moyasarEnabled() || !formEnabled()) throw new UserError("الدفع بالبطاقة غير متاح الحين، تواصل معنا.", 503);
  const description = `${ANNUAL.name} · رصيد ${ANNUAL.monthlySar} SAR كل شهر لمدة ${ANNUAL.months} شهر (${ANNUAL.priceSar} SAR)`;
  return { url: checkoutUrl(origin, { k: "annual", ref: refOf(user.id), a: halalas(ANNUAL.priceSar), d: description, back: ANNUAL.path }) };
}

/** A payment READ from Moyasar by the caller: paid, for the plan's price, made for this ref → the year starts (once per payment). */
export async function settleAnnualPayment(ref: string, p: Payment): Promise<{ paid: boolean }> {
  const [userId, key] = ref.split("|");
  if (!/^[0-9a-f-]{36}$/i.test(userId ?? "") || key !== ANNUAL.key) return { paid: false };
  if (!formPaymentPaid(p, "annual", ref, halalas(ANNUAL.priceSar))) return { paid: false };
  const bought = await readAnnual(userId);
  const now = Date.now();
  if (!bought.some((b) => b.paymentId === p.id)) await writeAnnual(userId, [...bought, { paymentId: p.id, paidAt: new Date(now).toISOString() }]);
  await giveNoSlowGift(userId, ANNUAL.giftPass, ANNUAL.giftHours, `annual:${p.id}`, now).catch((e) => console.error("annual gift", userId, e));
  await settleAnnual(userId, now);
  return { paid: true };
}
