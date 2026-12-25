import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { applePayOn, formEnabled, publishableKey, readTicket } from "@/lib/credits/checkout";
import { bnplFor, BNPL_NAME, isBnpl, refusal } from "@/lib/credits/bnpl";
import { contactOf } from "@/lib/contact";
import { createClient } from "@/lib/supabase/server";
import CheckoutForm from "./CheckoutForm";
import LaterForm from "./LaterForm";
import "@/components/jawad/landing.css";
import "../pay/pay.css";
import "./checkout.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "إتمام الدفع", robots: { index: false } };

/** Why the buyer is back from «تابي» / «تمارا» without paying (`later` = way-reason). */
function laterNote(later: string): string {
  const [way, why] = later.split("-");
  if (!isBnpl(way)) return "";
  if (why === "cancel") return "لقد ألغيت الدفعة. فضلاً حاول مجددًا أو اختر طريقة دفع أخرى.";
  if (why === "failure") return refusal(way);
  if (why === "wait") return `ما وصلنا تأكيد ${BNPL_NAME[way]} للحين. إذا كملت الدفع انتظر دقيقتين وشوف حسابك قبل ما تدفع مرة ثانية.`;
  return "";
}

/**
 * «صفحة الدفع»: Moyasar's own card form inside our site (src/lib/credits/checkout.ts). The ticket in the address says what is
 * being paid for; it is signed, so the amount and the line shown are ours.
 */
export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ t?: string; later?: string }> }) {
  const { t = "", later = "" } = await searchParams;
  const ticket = readTicket(t);
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "www.aljawadai.app";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const origin = `${proto}://${host}`;
  const user = ticket ? ((await (await createClient()).auth.getUser()).data.user ?? null) : null;
  const ways = bnplFor(user?.email);
  const contact = user ? contactOf(user) : { name: "", phone: "" };
  return (
    <div className="ld pl" dir="rtl">
      <header className="ld-hero pl-hero">
        <div className="ld-in">
          {ticket && formEnabled() ? (
            <>
              <h1>
                إتمام <span className="ld-grad">الدفع</span>
              </h1>
              <CheckoutForm
                amount={ticket.a}
                description={ticket.d}
                kind={ticket.k}
                refId={ticket.ref}
                publishableKey={publishableKey()}
                callbackUrl={`${origin}/api/checkout/return?k=${ticket.k}`}
                back={ticket.back}
                applePay={applePayOn()}
              >
                {ways.length > 0 && <LaterForm ticket={t} amount={ticket.a} ways={ways} name={contact.name} phone={contact.phone} email={user?.email ?? ""} note={laterNote(later)} />}
              </CheckoutForm>
            </>
          ) : (
            <>
              <h1>رابط الدفع انتهى</h1>
              <p className="ld-sub">ارجع للصفحة اللي كنت فيها واضغط الدفع مرة ثانية.</p>
              <Link className="ld-cta" href="/jawad-ai">الصفحة الرئيسية</Link>
            </>
          )}
        </div>
      </header>
    </div>
  );
}
