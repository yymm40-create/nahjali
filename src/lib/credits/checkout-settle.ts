// The return and the webhook of «صفحة الدفع» (src/lib/credits/checkout.ts): the payment is READ from Moyasar by its id, and its
// metadata says which purchase it is for; that purchase checks it against its own record. Server only.

import { settleCourseFormPayment } from "@/lib/course/orders";
import { settleOffer10Payment } from "@/lib/jawad/server/offer10";
import { settleUnlimitedPayment } from "@/lib/jawad/server/unlimited";
import { settleSubPayment } from "@/lib/jawad/server/subscriptions";
import { settleAnnualPayment } from "@/lib/jawad/server/annual";
import { UNLIMITED } from "@config/jawad/unlimited";
import { COURSE } from "@config/course";
import { OFFER10 } from "@config/jawad/offer10";
import { afterPaid } from "./after-paid";
import { CHECKOUT_KINDS, landing, type CheckoutKind } from "./checkout";
import { bnplPayment } from "./bnpl";
import { getPayment, moyasarEnabled, type Payment } from "./moyasar";
import { settleCreditFormPayment } from "./orders";
import { notifyPaid } from "./paid-telegram";

const kindOf = (v: unknown): CheckoutKind | "" => (CHECKOUT_KINDS.includes(v as CheckoutKind) ? (v as CheckoutKind) : "");

/** Settles the purchase behind this payment (once, however many times it runs) and says where the buyer goes. */
export async function settleFormPayment(paymentId: string, hint = ""): Promise<{ kind: CheckoutKind | ""; paid: boolean; to: string }> {
  const id = paymentId.trim().slice(0, 80);
  const fallback = kindOf(hint);
  const paths = { coursePath: COURSE.base, offerPath: OFFER10.path, unlimitedPath: UNLIMITED.path };
  const unpaid = { kind: fallback, paid: false, to: landing(fallback, false, { ...paths, paymentId: fallback === "pay" ? id : undefined }) };
  if (!moyasarEnabled() || !/^[0-9a-f-]{36}$/i.test(id)) return unpaid;
  const p = await getPayment(id).catch((e) => {
    console.error("checkout getPayment", id, e);
    return null;
  });
  if (!p || p.id !== id) return unpaid;
  return settleRead(p, fallback);
}

/** «تابي» / «تمارا»: the same, for our own id of a payment there (src/lib/credits/bnpl.ts). Null: we know no such payment. */
export async function settleBnpl(id: string): Promise<{ kind: CheckoutKind | ""; paid: boolean; to: string } | null> {
  const p = await bnplPayment(id);
  return p && settleRead(p, "");
}

/** The purchase behind a payment that was READ from its gateway. */
async function settleRead(p: Payment, fallback: CheckoutKind | ""): Promise<{ kind: CheckoutKind | ""; paid: boolean; to: string }> {
  const paths = { coursePath: COURSE.base, offerPath: OFFER10.path, unlimitedPath: UNLIMITED.path };
  const kind = kindOf(p.metadata.kind) || fallback;
  const ref = p.metadata.ref ?? "";
  switch (kind) {
    case "credits": {
      const r = await settleCreditFormPayment(ref, p);
      if (r?.paid) {
        await notifyPaid(kind, p, { email: r.order.email, name: r.order.name });
        await afterPaid(kind, p, r.order.userId);
      }
      return { kind, paid: !!r?.paid, to: landing(kind, !!r?.paid, { ...paths, ref: r?.order.id }) };
    }
    case "course": {
      const r = await settleCourseFormPayment(ref, p);
      if (r?.paid) {
        await notifyPaid(kind, p, { email: r.order.email, name: r.order.name });
        await afterPaid(kind, p, r.order.userId);
      }
      return { kind, paid: !!r?.paid, to: landing(kind, !!r?.paid, { ...paths, courseId: r?.order.courseId ?? undefined }) };
    }
    case "offer10": {
      const paid = await settleOffer10Payment(ref, p);
      if (paid) {
        await notifyPaid(kind, p);
        await afterPaid(kind, p);
      }
      return { kind, paid, to: landing(kind, paid, paths) };
    }
    case "unlim": {
      const r = await settleUnlimitedPayment(ref, p);
      if (r.paid) {
        await notifyPaid(kind, p);
        await afterPaid(kind, p);
      }
      return { kind, paid: r.paid, to: landing(kind, r.paid, { ...paths, unlimitedPath: `${UNLIMITED.path}${r.kind ? `/${r.kind === "video" ? "video" : "images"}` : ""}` }) };
    }
    case "sub": {
      // «الاشتراكات»: a weekly / monthly plan (a renewal starts where the running one ends)
      const r = await settleSubPayment(ref, p);
      if (r.paid) {
        await notifyPaid(kind, p);
        await afterPaid(kind, p);
      }
      return { kind, paid: r.paid, to: landing(kind, r.paid, paths) };
    }
    case "annual": {
      // «الخطة السنوية»: paid once, the month's balance lands now and every month on the same day
      const r = await settleAnnualPayment(ref, p);
      if (r.paid) {
        await notifyPaid(kind, p);
        await afterPaid(kind, p);
      }
      return { kind, paid: r.paid, to: landing(kind, r.paid, paths) };
    }
    case "pay":
      // a plain payment to JAWAD AI: nothing to add; the done page reads the payment again and shows it
      if (p.status === "paid") await notifyPaid(kind, p);
      return { kind, paid: p.status === "paid", to: landing(kind, p.status === "paid", { paymentId: p.id, bnpl: !!p.metadata.gateway }) };
    default:
      return { kind: fallback, paid: false, to: landing(fallback, false, paths) };
  }
}
