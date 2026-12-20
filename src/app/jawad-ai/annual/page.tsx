import type { Metadata } from "next";
import Link from "next/link";
import Riyal from "@/components/Riyal";
import { jawadLogin, jawadSession } from "@/lib/jawad/server/access";
import { annualStatus } from "@/lib/jawad/server/annual";
import { loadRuntime } from "@/lib/jawad/server/runtime";
import { evaluate, priceTable } from "@/lib/jawad/engine";
import { generatorById } from "@config/jawad/generators";
import { ANNUAL, ANNUAL_SAMPLES, ANNUAL_SAVE_PCT, ANNUAL_TERMS, ANNUAL_TOTAL_SAR } from "@config/jawad/annual";
import BuyAnnual from "./BuyAnnual";
import "@/components/jawad/landing.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "الخطة السنوية · رصيد ١٥٠٠ بـ١٢٠٠",
  description: "تدفع مرة وحدة: رصيد ١٢٥ كل شهر لمدة سنة، تصرفه على كل شي في الجواد الذكي، وهدية ٣ أيام أنمي سريع ببلاش.",
};

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("ar", { timeZone: "Asia/Riyadh", day: "numeric", month: "long", year: "numeric" });

/** One generation's usual price on the site (the live price table), or null when it cannot be quoted. */
function priceOf(generatorId: string, settings: Record<string, string | number | boolean>, rt: Awaited<ReturnType<typeof loadRuntime>> | null): number | null {
  const def = generatorById(generatorId);
  if (!def || (rt && !rt.generators.some((g) => g.id === generatorId && g.live))) return null;
  try {
    const e = evaluate(def, { settings, prompt: "x".repeat(200), instructions: "", refStyle: "none", refs: [] }, rt?.prices[def.id] ?? priceTable(def, undefined));
    return e.price.ok && e.price.coins > 0 ? e.price.coins : null;
  } catch {
    return null;
  }
}

/** «الخطة السنوية» (config/jawad/annual.ts): what it gives, the prices of the generators before buying, the terms and one button. */
export default async function AnnualPage({ searchParams }: { searchParams: Promise<{ paid?: string; unpaid?: string }> }) {
  const sp = await searchParams;
  const [{ user }, rt] = await Promise.all([jawadSession(), loadRuntime().catch(() => null)]);
  const mine = user ? await annualStatus(user.id).catch(() => []) : [];
  const running = mine.filter((m) => m.month > 0);
  const month = ANNUAL.monthlySar * 100;
  const prices = ANNUAL_SAMPLES.flatMap((s) => {
    const h = priceOf(s.generatorId, s.settings, rt);
    return h ? [{ ...s, halalas: h, count: Math.floor(month / h) }] : [];
  });

  return (
    <div className="ul" dir="rtl">
      <header className="ul-hero ul-hero-s">
        <div className="ul-in">
          <span className="ul-pill">🗓️ {ANNUAL.name}</span>
          <h1 className="ul-h1">
            رصيد <span className="ul-hl">{ANNUAL_TOTAL_SAR}</span>
            <br />
            بـ{ANNUAL.priceSar} بس
          </h1>
          <p className="ul-sub">تدفع مرة وحدة بالسنة، وكل شهر ينزل لك رصيد <Riyal halalas={month} size={15} /> بنفس يوم شرائك. تصرفه على كل شي في الجواد الذكي، والروبوتات معها.</p>
        </div>
      </header>

      {sp.paid && <p className="ul-ok">تم الدفع ✓ خطتك السنوية شغّالة، ورصيد أول شهر نزل في محفظتك، وهدية الأنمي السريع بدأت.</p>}
      {sp.unpaid && <p className="ul-err">ما وصلنا الدفع. إذا انخصم منك، تواصل معنا ونضبطها لك.</p>}

      <div className="ul-in space-y-6 pt-6">
        {running.map((m) => (
          <section key={m.paidAt} className="rounded-2xl bg-white p-4 shadow-sm" aria-label="خطتك">
            <b>خطتك السنوية · الشهر {m.month} من {ANNUAL.months}</b>
            <p className="mt-2 text-sm">
              باقي من رصيد هالشهر: <Riyal halalas={m.monthLeft} size={14} className="font-extrabold" />
            </p>
            <p className="text-xs opacity-70">
              {m.next ? `رصيد الشهر الجاي ينزل ${fmtDate(m.next)}، واللي يبقى من هالشهر ما ينتقل.` : `آخر شهر، والخطة تخلص ${fmtDate(m.end)}.`}
            </p>
          </section>
        ))}

        <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-2 ring-[var(--u-accent)]" aria-label="الخطة">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <b className="text-lg">{ANNUAL.name}</b>
            <span className="rounded-full bg-[var(--u-accent)] px-3 py-1 text-xs font-bold text-white">توفّر {ANNUAL_SAVE_PCT}٪</span>
          </div>
          <ul className="space-y-1 text-sm leading-7">
            <li>💰 <b>رصيد <Riyal halalas={month} size={14} /> كل شهر</b> لمدة {ANNUAL.months} شهر (<Riyal halalas={ANNUAL_TOTAL_SAR * 100} size={14} /> بالسنة)</li>
            <li>🧩 تصرفه على كل شي: الصور، الفيديو، الروبوتات، صانع الأفلام، صانع المحتوى، ستوديو الأنمي…</li>
            <li>🎁 هدية: <b>٣ أيام أنمي سريع ببلاش</b> في ستوديو الأنمي (Kling 4.5 بدقة 480p، {ANNUAL.giftFastSec} ثانية كل ١٢ ساعة)</li>
          </ul>
          <div className="flex items-center gap-3 pt-1">
            <Riyal halalas={ANNUAL.priceSar * 100} was={ANNUAL_TOTAL_SAR * 100} size={22} className="text-2xl font-extrabold" />
            <span className="text-xs opacity-70">مرة وحدة بالسنة</span>
          </div>
          <BuyAnnual login={user ? null : jawadLogin(ANNUAL.path)} label={`اشترِ ${ANNUAL.name}`} />
        </section>

        {prices.length > 0 && (
          <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm" aria-label="أسعار المولدات">
            <b className="text-base">أسعار المولدات، ووش يطلع لك برصيد <Riyal halalas={month} size={14} /> كل شهر</b>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-right opacity-70">
                    <th className="py-1 font-bold">التوليد</th>
                    <th className="py-1 font-bold">السعر</th>
                    <th className="py-1 font-bold">بالشهر</th>
                  </tr>
                </thead>
                <tbody>
                  {prices.map((p) => (
                    <tr key={p.label} className="border-t border-black/5">
                      <td className="py-2">{p.label}</td>
                      <td className="py-2"><Riyal halalas={p.halalas} size={13} /></td>
                      <td className="py-2 font-bold">{p.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs opacity-70">الأسعار الحالية في الموقع لتوليد واحد بالإعدادات المكتوبة. و«بالشهر» لو صرفت رصيد الشهر كله على هالتوليد بس.</p>
          </section>
        )}

        <section className="space-y-1 rounded-2xl bg-white p-4 text-xs leading-6 opacity-85" aria-label="الشروط">
          <b className="text-sm">الشروط</b>
          {ANNUAL_TERMS.map((t) => (
            <p key={t}>• {t}</p>
          ))}
        </section>

        <p className="text-center text-sm">
          تبي حصة يومية بدل الرصيد؟ <Link href="/jawad-ai/subscriptions" className="font-bold underline">الاشتراكات الأسبوعية والشهرية</Link>
        </p>
      </div>
    </div>
  );
}
