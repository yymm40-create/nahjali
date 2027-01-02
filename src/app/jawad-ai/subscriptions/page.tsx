import type { Metadata } from "next";
import { jawadLogin, jawadSession } from "@/lib/jawad/server/access";
import { subsToday } from "@/lib/jawad/server/subscriptions";
import { SUB_PLANS, isSubPeriod, subNow, subOfferOn } from "@config/jawad/subscriptions";
import Link from "next/link";
import Riyal from "@/components/Riyal";
import { ANNUAL } from "@config/jawad/annual";
import PlanPicker from "./PlanPicker";
import { OfferHead } from "@/components/jawad/SubsOffer";
import "@/components/jawad/landing.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "الاشتراكات · حصة يومية بدون نقاط",
  description: "اشتراك أسبوعي أو شهري: حصة صور وفيديو وردود روبوتات تتجدد كل يوم، وبعدها تكمل مجانًا بانتظار (ما عدا ردود صانع الأفلام).",
};

/** «الاشتراكات» (config/jawad/subscriptions.ts): the plans, weekly or monthly, and the person's own with today's share left. */
export default async function SubscriptionsPage({ searchParams }: { searchParams: Promise<{ paid?: string; unpaid?: string; p?: string }> }) {
  const sp = await searchParams;
  const { user } = await jawadSession();
  const now = subNow();
  const mine = user ? await subsToday(user.id).catch(() => []) : [];
  return (
    <div className="ul" dir="rtl">
      <header className="ul-hero ul-hero-s">
        <div className="ul-in">
          <span className="ul-pill">📅 الاشتراكات</span>
          <h1 className="ul-h1">
            حصتك <span className="ul-hl">كل يوم</span>
            <br />
            وما توقف أبدًا
          </h1>
          <p className="ul-sub">بدون نقاط وبدون عدّ رصيد: حصة صور وفيديو وردود تتجدد كل يوم الساعة ١٢ بالليل، وإذا خلصت تكمل مجانًا بانتظار بسيط. ما عدا ردود روبوتات صانع الأفلام: بعد حصتها بالسعر العادي من رصيدك.</p>
        </div>
      </header>
      {subOfferOn(now) && <div className="ul-in so so-on"><div className="so-box"><OfferHead now={now} /></div></div>}
      <div className="ul-in pt-4">
        <Link href={ANNUAL.path} className="block rounded-2xl bg-white p-4 text-center shadow-sm ring-2 ring-[var(--u-accent)]">
          <b>🗓️ {ANNUAL.name}: رصيد <Riyal halalas={ANNUAL.monthlySar * ANNUAL.months * 100} size={15} /> بـ<Riyal halalas={ANNUAL.priceSar * 100} size={15} /></b>
          <span className="block text-sm opacity-80">رصيد <Riyal halalas={ANNUAL.monthlySar * 100} size={13} /> كل شهر لمدة سنة + هدية ٣ أيام أنمي سريع ببلاش ←</span>
        </Link>
      </div>
      {sp.paid && <p className="ul-ok">تم الدفع ✓ اشتراكك شغّال.</p>}
      {sp.unpaid && <p className="ul-err">ما وصلنا الدفع. إذا انخصم منك، تواصل معنا ونضبطها لك.</p>}
      <PlanPicker plans={SUB_PLANS} mine={mine} login={user ? null : jawadLogin("/jawad-ai/subscriptions")} initialPeriod={isSubPeriod(sp.p) ? sp.p : "month"} now={now} />
    </div>
  );
}
