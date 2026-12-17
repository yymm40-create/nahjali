import { listAllUsers } from "@/lib/supabase/admin";
import { requireJawadOwnerPage } from "@/lib/jawad/server/access";
import { pastSubscriptions, subscribersNow } from "@/lib/jawad/server/subscriptions";
import { PERIOD_LABEL, secondsText, subPlan } from "@config/jawad/subscriptions";
import Riyal from "@/components/Riyal";

export const metadata = { title: "الاشتراكات" };
export const dynamic = "force-dynamic";

const day = (iso: string) => new Date(iso).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { timeZone: "Asia/Riyadh", day: "numeric", month: "short" });

/** The owner: everyone with a weekly / monthly plan (config/jawad/subscriptions.ts), and what is left of today's share. */
export default async function SubscriptionsAdmin() {
  await requireJawadOwnerPage("/jawad-ai/admin/subscriptions");
  const [people, past, users] = await Promise.all([subscribersNow(), pastSubscriptions().catch(() => []), listAllUsers().catch(() => [])]);
  const email = new Map(users.map((u) => [u.id, u.email ?? u.id]));
  const rows = people.flatMap((p) => p.subs.map((s) => ({ ...s, userId: p.userId })));
  const income = rows.reduce((n, s) => n + (subPlan(s.plan)?.price[s.period] ?? 0), 0);
  return (
    <div className="space-y-4 p-4" dir="rtl">
      <header className="space-y-1">
        <h1 className="text-2xl font-extrabold">📅 الاشتراكات</h1>
        <p className="text-sm opacity-75">
          {people.length} مشترك · {rows.length} اشتراك شغّال أو قادم · مجموعها <Riyal halalas={income * 100} size={13} />. الحصة تتجدد ١٢ بالليل بتوقيت الرياض.
        </p>
      </header>
      {!rows.length && <p className="opacity-70">ما فيه أحد مشترك للحين.</p>}
      <div className="space-y-2">
        {rows.map((s) => {
          const later = !s.live;
          return (
            <div key={`${s.userId}:${s.plan}:${s.start}`} className="rounded-xl border border-black/10 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b dir="ltr">{email.get(s.userId) ?? s.userId}</b>
                <span>
                  {s.name} · {PERIOD_LABEL[s.period]} · {later ? `يبدأ ${day(s.start)}` : `لين ${day(s.end)}`}
                  {s.endsSoon && " · ⏳ ينتهي قريب"}
                </span>
              </div>
              {!later && (
                <p className="mt-1 opacity-80">
                  باقي اليوم:{" "}
                  {[
                    s.images ? `صور ${s.images.fastLeft}/${s.images.daily} (بطيء ${s.images.slowLeft})` : "",
                    s.video ? `فيديو ${secondsText(s.video.fastLeft)}/${secondsText(s.video.daily)} (بطيء ${secondsText(s.video.slowLeft)})` : "",
                    s.robots ? `ردود ~${s.robots.repliesLeft}/${s.robots.replies} (الخفيف ${s.robots.slowLeft})` : "",
                  ].filter(Boolean).join(" · ")}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <section className="space-y-2">
        <h2 className="text-lg font-extrabold">🗂️ السجل السابق ({past.length})</h2>
        {!past.length && <p className="text-sm opacity-70">ما فيه اشتراكات منتهية.</p>}
        {past.map((s) => (
          <div key={`${s.userId}:${s.plan}:${s.start}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/10 p-3 text-sm opacity-80">
            <b dir="ltr">{email.get(s.userId) ?? s.userId}</b>
            <span>
              {s.name} · {PERIOD_LABEL[s.period]} · {day(s.start)} ← {day(s.end)}
              {s.contact && ` · ${s.contact.name} ${s.contact.phone}`}
            </span>
          </div>
        ))}
      </section>
    </div>
  );
}
