// What follows a card payment once its purchase has succeeded (called by settleFormPayment, however many times it settles): the payment is
// written down with the account that made it («cardpay:<payment id>», what the contest's payment condition reads), and the account's
// inviter gets their share («ادعُ واربح»). Never throws and never changes the purchase. Server only.

import { payCommission } from "@/lib/referral/server";
import { settingsRows } from "@/lib/settings-rows";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CheckoutKind } from "./checkout";
import type { Payment } from "./moyasar";

const PREFIX = "cardpay:";
const UUID = /^[0-9a-f-]{36}$/i;

export interface CardPayment {
  user: string;
  kind: string;
  /** halalas */
  amount: number;
  /** when it was paid (ISO) */
  at: string;
}

/** The account behind a payment: the order's (credits, a course), or the first part of the ref (the others). */
export const payerId = (p: Pick<Payment, "metadata">, orderUser?: string | null): string | null => {
  const id = orderUser === undefined ? (p.metadata.ref ?? "").split("|")[0] : (orderUser ?? "");
  return UUID.test(id) ? id : null;
};

/** `orderUser`: the order's account when the purchase has an order (null: bought without one); left out, the ref names the account. */
export async function afterPaid(kind: CheckoutKind, p: Payment, orderUser?: string | null): Promise<void> {
  const user = payerId(p, orderUser);
  if (!user || p.status !== "paid" || p.currency !== "SAR") return;
  try {
    const value: CardPayment = { user, kind, amount: p.amount, at: new Date(Number.isFinite(p.createdMs) ? p.createdMs! : Date.now()).toISOString() };
    // the first settle writes it; the same payment again changes nothing
    await createAdminClient().from("jawad_settings").upsert({ key: `${PREFIX}${p.id}`, value, updated_by: "checkout" }, { onConflict: "key", ignoreDuplicates: true });
  } catch (e) {
    console.error("card payment record", p.id, e);
  }
  await payCommission(kind, p, user);
}

/** This account's paid card payments: the ones written down here, and the top-ups confirmed by the card gateway before that. */
export async function cardPaymentsOf(userId: string): Promise<{ amount: number; at: string }[]> {
  const [rows, { data: orders }] = await Promise.all([
    settingsRows<CardPayment>(PREFIX, { field: "user", is: userId }),
    createAdminClient().from("credit_orders").select("price_sar,confirmed_at").eq("user_id", userId).eq("status", "confirmed").in("confirmed_by", ["moyasar", "paylink"]),
  ]);
  return [
    ...rows.map((r) => ({ amount: r.value.amount, at: r.value.at })),
    ...((orders ?? []) as { price_sar: number; confirmed_at: string | null }[]).filter((o) => o.confirmed_at).map((o) => ({ amount: Math.round(Number(o.price_sar) * 100), at: o.confirmed_at! })),
  ];
}
