"use client";

// «الآن»: the night or the day of Rajab the person is in — its deeds, their own daily plan, their counters, today's fast —
// turning by itself at Maghrib and at Fajr.

import Link from "next/link";
import Icon from "@/components/mahdi/Icon";
import { KIND_LABEL, itemsOnIn, occasionsIn, type IndexItem } from "@/lib/mahdi/months/catalog";
import { COUNTERS, HABITS, SPECIAL, dailyShare, itemOfPick, targetOf } from "@/lib/mahdi/months/plan";
import { countHref, readHref, RAJAB } from "@/lib/mahdi/months/route";
import { arNum, momentTitle, moonPhase, weekdayOfDay, WEEKDAYS } from "@/lib/mahdi/months/season";
import { fmtNum } from "@/lib/mahdi/i18n";
import { InHabits, KindIcon, Tick } from "./bits";
import Moon from "./Moon";
import { useDeeds } from "./useDeeds";
import FinishCard from "./FinishCard";

export interface DayPoint {
  scholar: string;
  videoId: string;
  title: string;
  text: string;
  atSec: number;
}

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function NowView({ index, points }: { index: IndexItem[]; points: DayPoint[] }) {
  const d = useDeeds();
  const { season, moment, plan } = d;
  if (moment.phase !== "in") {
    return (
      <div className="space-y-4">
        <section className="mo-hero">
          {moment.phase === "before" ? (
            <>
              <p className="m-eyebrow">شهر رجب</p>
              <h1>{moment.toStart && moment.toStart <= 1 ? "أول ليلة من رجب الليلة" : `باقي ${arNum(moment.toStart ?? 0)} أيام على رجب`}</h1>
              <p className="m-muted mt-1 text-sm">جهّز خطتك من الحين.</p>
            </>
          ) : (
            <>
              <p className="m-eyebrow">شهر رجب</p>
              <h1>انتهى رجب</h1>
              <p className="m-muted mt-1 text-sm">تقبّل الله أعمالك. الجاي: شعبان، قريبًا هنا.</p>
            </>
          )}
        </section>
        <FinishCard />
        <Link href={`${RAJAB}/plan`} className="m-btn m-btn-primary w-full">
          <Icon name="target" size={18} /> {moment.phase === "before" ? "ابنِ خطتك في رجب" : "شوف خطتك"}
        </Link>
      </div>
    );
  }

  const { day, time } = moment;
  const occ = occasionsIn(index, season, plan.adjust)[day]?.[time] ?? [];
  const due = itemsOnIn(index, day, time, season, plan.adjust);
  const infos = due.filter((i) => i.kind === "info");
  const deeds = due.filter((i) => i.kind !== "info");
  const dk = d.datedKey(time, day);
  const habitPicks = plan.picks.filter((p) => HABITS[p] && (!HABITS[p].days.length || HABITS[p].days.includes(weekdayOfDay(season, day, plan.adjust))));
  const counterPicks = plan.picks.filter((p) => COUNTERS[p]);
  const point = points.length ? points[(day - 1) % points.length] : null;
  const fasted = plan.fasts.includes(day);

  return (
    <div className="space-y-5">
      <section className="mo-hero" data-time={time}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="m-eyebrow">{time === "night" ? `ليلة ${WEEKDAYS[weekdayOfDay(season, day, plan.adjust)]}` : WEEKDAYS[weekdayOfDay(season, day, plan.adjust)]}</p>
            <h1>{momentTitle(season, day, time)}</h1>
            {occ.length > 0 && <p className="mo-occasion mt-1">{occ.join(" · ")}</p>}
            <p className="m-muted mt-1 text-sm">باقي {arNum(moment.daysLeft)} يوم من الشهر</p>
          </div>
          <Moon phase={moonPhase(day)} size={56} label={`القمر في ${momentTitle(season, day, "night")}`} />
        </div>
      </section>

      <section className="space-y-2" aria-labelledby="mo-now-deeds">
        <div className="flex items-center justify-between gap-2">
          <h2 id="mo-now-deeds" className="mo-section-title">{time === "night" ? "أعمال هذه الليلة" : "أعمال هذا اليوم"}</h2>
          <InHabits habitId={d.habitOf(SPECIAL)?.id} />
        </div>
        {infos.map((i) => (
          <Link key={i.id} href={readHref(i.id)} className="mo-info block">
            <b>{i.occasion ?? i.title}</b> · <span className="m-muted">{i.title}</span>
          </Link>
        ))}
        {deeds.length ? (
          <div className="mo-rows">
            {deeds.map((i) => {
              const on = d.isDone(dk, i.id);
              return (
                <div key={i.id} className="mo-row" data-done={on ? 1 : 0}>
                  <KindIcon kind={i.kind} />
                  <Link href={`${readHref(i.id)}?d=${day}&t=${time}`} className="mo-row-main">
                    <span className="block font-semibold">{i.title}</span>
                    <span className="mo-row-sub">{[KIND_LABEL[i.kind], i.number].filter(Boolean).join(" · ")}</span>
                  </Link>
                  <Tick on={on} label={i.title} onToggle={() => d.toggle(dk, i.id)} />
                </div>
              );
            })}
          </div>
        ) : (
          <p className="m-muted text-sm">ما فيه عمل خاص {time === "night" ? "بهالليلة" : "بهاليوم"} في مفاتيح الجنان؛ وردك اليومي تحت.</p>
        )}
      </section>

      {plan.picks.length === 0 ? (
        <Link href={`${RAJAB}/plan`} className="mo-big-card block">
          <p className="m-eyebrow">خطتك</p>
          <p className="mt-1 text-xl font-extrabold">ابنِ خطتك في رجب</p>
          <p className="m-muted mt-1 text-sm">اختر وقتك (خفيفة، متوسطة، كاملة) أو اختر بنفسك، وتدخل في عاداتك.</p>
        </Link>
      ) : (
        <section className="space-y-2" aria-labelledby="mo-now-wird">
          <h2 id="mo-now-wird" className="mo-section-title">وِردك اليوم</h2>
          <div className="mo-rows">
            {habitPicks.map((k) => {
              const h = HABITS[k];
              const s = d.habitState(k);
              const on = d.pickDone(k);
              const counted = s && s.measure !== "check" && s.target > 1;
              return (
                <div key={k} className="mo-row" data-done={on ? 1 : 0}>
                  <span className="mo-row-ic" aria-hidden="true">{h.icon}</span>
                  <Link href={readHref(itemOfPick(k))} className="mo-row-main">
                    <span className="block font-semibold">{h.name}</span>
                    <span className="mo-row-sub">{counted ? `${fmtNum(s.value)} / ${fmtNum(s.target)} ${h.unit}` : s ? "من عاداتك" : h.measure === "count" ? `${fmtNum(targetOf(plan, k))} ${h.unit}` : "اقرأه وعلّمه"}</span>
                  </Link>
                  <InHabits habitId={s?.habit.id} />
                  {counted ? (
                    <Link href={readHref(itemOfPick(k))} className="m-btn m-btn-ghost m-btn-sm">عدّ</Link>
                  ) : (
                    <Tick on={on} label={h.name} onToggle={() => d.togglePick(k)} />
                  )}
                </div>
              );
            })}
            {counterPicks.map((k) => {
              const total = plan.counters[k] ?? 0;
              const target = targetOf(plan, k);
              const share = dailyShare(total, target, moment.daysLeft);
              return (
                <Link key={k} href={countHref(k)} className="mo-row" data-done={total >= target ? 1 : 0}>
                  <span className="mo-row-ic" aria-hidden="true"><Icon name="beads" size={20} /></span>
                  <span className="mo-row-main">
                    <span className="block font-semibold">{COUNTERS[k].name}</span>
                    <span className="mo-row-sub">{fmtNum(total)} / {fmtNum(target)}{share > 0 ? ` · حصة اليوم ${fmtNum(share)}` : " · خلّصته"}</span>
                  </span>
                  <Icon name="chevronLeft" size={18} />
                </Link>
              );
            })}
            {time === "day" && (
              <div className="mo-row" data-done={fasted ? 1 : 0}>
                <span className="mo-row-ic" aria-hidden="true"><Icon name="crescent" size={20} /></span>
                <span className="mo-row-main">
                  <span className="block font-semibold">صايم اليوم؟</span>
                  <span className="mo-row-sub">صمت {arNum(plan.fasts.length)} {plan.fasts.length === 1 ? "يوم" : "أيام"} من رجب</span>
                </span>
                <Tick on={fasted} label="صيام اليوم" onToggle={() => d.save((p) => ({ ...p, fasts: fasted ? p.fasts.filter((x) => x !== day) : [...p.fasts, day].sort((a, b) => a - b) }))} />
              </div>
            )}
          </div>
        </section>
      )}

      {point && (
        <section className="m-card space-y-2 p-4" aria-labelledby="mo-now-majlis">
          <h2 id="mo-now-majlis" className="mo-section-title">من المجالس</h2>
          <p className="text-sm m-muted">مما جاء في محاضرة {point.scholar} · د {mmss(point.atSec)}</p>
          <p className="leading-8">{point.text}</p>
          <Link href={`${RAJAB}/majalis?v=${point.videoId}&t=${point.atSec}`} className="m-btn m-btn-ghost m-btn-sm">
            <Icon name="play" size={16} /> اسمعها من الدقيقة
          </Link>
        </section>
      )}
    </div>
  );
}
