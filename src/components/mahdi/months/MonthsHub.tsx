"use client";

// «الأشهر الثلاثة»: the road Rajab → Sha'ban → شهر رمضان. Rajab is live with the person's progress; the other two are
// «قريبًا». Before the season a countdown, after it a short closing state. Under it Mafatih's own opening sentence.

import Link from "next/link";
import Icon from "@/components/mahdi/Icon";
import { RAJAB } from "@/lib/mahdi/months/route";
import { arNum, momentTitle, moonPhase } from "@/lib/mahdi/months/season";
import FinishCard from "./FinishCard";
import Moon from "./Moon";
import { useMonths } from "./MonthsProvider";

export default function MonthsHub({ about }: { about: string | null }) {
  const { moment, season, plan } = useMonths();
  const done = Object.entries(plan.done).filter(([k]) => /^[nd]\d+$/.test(k)).reduce((a, [, v]) => a + v.length, 0);
  const status =
    moment.phase === "before"
      ? moment.toStart && moment.toStart <= 1
        ? "يبدأ الليلة"
        : `باقي ${arNum(moment.toStart ?? 0)} أيام`
      : moment.phase === "after"
        ? "انتهى، تقبّل الله"
        : `${momentTitle(season, moment.day, moment.time)} · باقي ${arNum(moment.daysLeft)} يوم`;
  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="m-display text-3xl">أعمال الأشهر الثلاثة</h1>
        <p className="m-muted">رجب، ثم شعبان، ثم شهر رمضان: طريق واحد.</p>
      </header>
      <FinishCard />
      <div className="mo-road">
        <Link href={RAJAB} className="mo-stage" data-live="1">
          <span className="mo-stage-moon"><Moon phase={moment.phase === "in" ? moonPhase(moment.day) : 0.03} size={32} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-extrabold">شهر رجب</span>
            <span className="block text-sm m-muted">{status}</span>
            {plan.picks.length > 0 && (
              <span className="mt-1 block text-xs m-muted">خطتك: {arNum(plan.picks.length)} عمل · صمت {arNum(plan.fasts.length)} · أعمال خاصة {arNum(done)}</span>
            )}
          </span>
          <Icon name="chevronLeft" size={20} />
        </Link>
        {["شهر شعبان", "شهر رمضان"].map((n) => (
          <div key={n} className="mo-stage" data-live="0" aria-disabled="true">
            <span className="mo-stage-moon"><Moon phase={0.03} size={32} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-extrabold">{n}</span>
              <span className="block text-sm m-muted">قريبًا</span>
            </span>
          </div>
        ))}
      </div>
      {plan.picks.length === 0 && moment.phase !== "after" && (
        <Link href={`${RAJAB}/plan`} className="m-btn m-btn-primary w-full">ابنِ خطتك في رجب</Link>
      )}
      {about && (
        <section className="m-card space-y-2 p-4">
          <h2 className="font-bold">ما هي الأشهر الثلاثة؟</h2>
          <p className="mo-instruction">{about}</p>
          <p className="text-xs m-muted">من مفاتيح الجنان، الشيخ عباس القمي.</p>
        </section>
      )}
    </div>
  );
}
