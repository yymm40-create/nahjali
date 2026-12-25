// Card payments that are NOT a top-up or a course — «لامحدود», the subscriptions, the annual plan, the 25-riyal offer and the
// plain «ادفع المبلغ» link — never pass through credit_orders / course_orders, so the profit page did not see them (the owner,
// 25 December 2026: the page said a loss while these were paid). Every paid payment on our checkout page leaves one line in
// jawad_settings («paylog:<payment id>»: its kind, its amount, when); payments made before that are found from the records
// each purchase keeps (and the Telegram claim of a payment) and read once from Moyasar. Server only, but the sums are pure.

import { createAdminClient } from "@/lib/supabase/admin";
import type { CheckoutKind } from "./checkout";
import { getPayment, moyasarEnabled, type Payment } from "./moyasar";

/** The kinds the profit page adds on top of the top-ups and the courses (those two it reads from their own orders). */
export const OTHER_KINDS = ["unlim", "sub", "annual", "offer10", "pay"] as const;
export type OtherKind = (typeof OTHER_KINDS)[number];
export const OTHER_LABEL: Record<OtherKind, string> = {
  unlim: "⚡ لامحدود",
  sub: "📅 الاشتراكات",
  annual: "🗓️ الخطة السنوية",
  offer10: "🎁 عرض الـ٢٥ ريال",
  pay: "💸 دفعات بالمبلغ اللي يبيه",
};
const isOther = (k: unknown): k is OtherKind => (OTHER_KINDS as readonly string[]).includes(String(k));

export interface PaidLine {
  kind: string;
  /** halalas */
  amount: number;
  /** ISO moment it was paid */
  at: string;
}

export interface OtherIncome {
  kinds: { kind: OtherKind; label: string; halalas: number; count: number }[];
  total: number;
  /** payments we know of but whose amount could not be read (Moyasar did not answer): not in the total */
  unknown: number;
}

/** The sum of the other kinds since a moment (null: from the start) and before `until` (null: up to now), a kind at a time. Pure. */
export function sumOtherIncome(lines: readonly PaidLine[], since: string | null, unknown = 0, until: string | null = null): OtherIncome {
  const from = since ? Date.parse(since) : -Infinity;
  const to = until ? Date.parse(until) : Infinity;
  const map = new Map<OtherKind, { halalas: number; count: number }>();
  for (const l of lines) {
    if (!isOther(l.kind) || !(l.amount > 0)) continue;
    const t = Date.parse(l.at);
    if (!Number.isFinite(t) || t < from || t >= to) continue;
    const e = map.get(l.kind) ?? { halalas: 0, count: 0 };
    e.halalas += l.amount;
    e.count++;
    map.set(l.kind, e);
  }
  const kinds = OTHER_KINDS.filter((k) => map.has(k)).map((k) => ({ kind: k, label: OTHER_LABEL[k], ...map.get(k)! }));
  return { kinds, total: kinds.reduce((s, k) => s + k.halalas, 0), unknown };
}

const db = () => createAdminClient();
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
const keyOf = (paymentId: string) => `paylog:${paymentId}`.slice(0, 64);

/** Writes a paid payment's line (once; a second settle of the same payment changes nothing). Never throws. */
export async function logCardPayment(kind: CheckoutKind, p: Pick<Payment, "id" | "amount" | "status">, at = new Date().toISOString()): Promise<void> {
  try {
    if (p.status !== "paid" || !UUID.test(p.id) || !(p.amount > 0)) return;
    await db().from("jawad_settings").upsert({ key: keyOf(p.id), value: { kind, amount: p.amount, at }, updated_by: "paylog" }, { onConflict: "key", ignoreDuplicates: true });
  } catch (e) {
    console.error("paylog", p.id, e);
  }
}

type Row = { key: string; value: unknown };
async function rowsLike(prefix: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; from < 20_000; from += 1000) {
    const { data, error } = await db().from("jawad_settings").select("key,value").like("key", `${prefix}%`).order("key").range(from, from + 999);
    if (error || !data) break;
    out.push(...(data as Row[]));
    if (data.length < 1000) break;
  }
  return out;
}
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(obj) : []);

/** The payments the purchases themselves remember (before the «paylog» line existed): id → kind and when. Pure. */
export function rememberedPayments(src: { tgpaid: Row[]; unlimited: Row[]; subs: Row[]; annual: Row[] }): Map<string, { kind: OtherKind; at: string }> {
  const found = new Map<string, { kind: OtherKind; at: string }>();
  const add = (id: unknown, kind: OtherKind, at: unknown) => {
    if (typeof id !== "string" || !UUID.test(id) || found.has(id)) return;
    if (typeof at === "string" && Number.isFinite(Date.parse(at))) found.set(id, { kind, at });
  };
  // a gift's id starts with «gift:» and a code's with «code:»: not a payment, and the id check drops them
  for (const r of src.unlimited) for (const b of list(obj(r.value).bought)) if (!b.gift) add(b.paymentId, "unlim", b.paidAt);
  for (const r of src.subs) for (const b of list(obj(r.value).bought)) add(b.paymentId, "sub", b.start);
  for (const r of src.annual) for (const b of list(obj(r.value).bought)) add(b.paymentId, "annual", b.paidAt);
  for (const r of src.tgpaid) {
    const v = obj(r.value);
    if (isOther(v.kind)) add(r.key.slice("tgpaid:".length), v.kind, v.at);
  }
  return found;
}

/** What the other kinds brought in since a moment (and before `until`). Reads an old payment's amount from Moyasar once, then keeps it. */
export async function loadOtherIncome(since: string | null, until: string | null = null): Promise<OtherIncome> {
  const [logged, tgpaid, unlimited, subs, annual] = await Promise.all([rowsLike("paylog:"), rowsLike("tgpaid:"), rowsLike("unlimited:"), rowsLike("subs:"), rowsLike("annual:")]);
  const lines = new Map<string, PaidLine>();
  for (const r of logged) {
    const v = obj(r.value);
    if (typeof v.kind === "string" && typeof v.at === "string") lines.set(r.key.slice("paylog:".length), { kind: v.kind, amount: Number(v.amount) || 0, at: v.at });
  }
  const missing = [...rememberedPayments({ tgpaid, unlimited, subs, annual })].filter(([id]) => !lines.has(id)).slice(0, 120);
  let unknown = 0;
  if (missing.length && !moyasarEnabled()) unknown = missing.length;
  else
    for (let i = 0; i < missing.length; i += 8) {
      await Promise.all(
        missing.slice(i, i + 8).map(async ([id, m]) => {
          const p = await getPayment(id).catch(() => null);
          if (!p || p.id !== id || !Number.isFinite(p.amount)) {
            unknown++;
            return;
          }
          if (p.status !== "paid") return;
          lines.set(id, { kind: m.kind, amount: p.amount, at: m.at });
          await logCardPayment(m.kind, p, m.at);
        }),
      );
    }
  return sumOtherIncome([...lines.values()], since, unknown, until);
}
