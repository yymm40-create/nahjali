"use client";

// «الشهر»: the 30 nights as moons — the occasion, the fast and the deeds of each day; a tap opens the day. The person's own
// crescent («رؤية الهلال عندي») shifts the month by a day.

import Link from "next/link";
import { useMemo } from "react";
import Icon from "@/components/mahdi/Icon";
import Sheet from "@/components/mahdi/Sheet";
import { fmtDateShort, fmtNum } from "@/lib/mahdi/i18n";
import { KIND_LABEL, fastDaysIn, itemsOnIn, occasionsIn, type IndexItem } from "@/lib/mahdi/months/catalog";
import { COUNTERS, targetOf } from "@/lib/mahdi/months/plan";
import { parseDay, readHref } from "@/lib/mahdi/months/route";
import { arNum, dateOfDay, moonPhase, weekdayOfDay, WEEKDAYS, type Adjust, type DayTime } from "@/lib/mahdi/months/season";
import { useView } from "@/components/mahdi/health/useView";
import { KindIcon, Tick } from "./bits";
import Moon from "./Moon";
import { useDeeds } from "./useDeeds";

export default function CalendarView({ index, fastTexts }: { index: IndexItem[]; fastTexts: { id: string; title: string; instruction: string }[] }) {
  const d = useDeeds();
  const { season, plan, moment } = d;
  const view = useView();
  const open = parseDay(view.get("day"), season.length);
  const occ = useMemo(() => occasionsIn(index, season, plan.adjust), [index, season, plan.adjust]);
  const named = useMemo(() => new Set(fastDaysIn(index, season, plan.adjust)), [index, season, plan.adjust]);
  const days = Array.from({ length: season.length }, (_, i) => i + 1);
  const deedsOf = (n: number, t: DayTime) => itemsOnIn(index, n, t, season, plan.adjust).filter((i) => i.kind !== "info");
  const allDone = (n: number) => {
    const list = [...deedsOf(n, "night").map((i) => ["n", i.id]), ...deedsOf(n, "day").map((i) => ["d", i.id])];
    return list.length > 0 && list.every(([t, id]) => d.isDone(`${t}${n}`, id));
  };
  const doneCount = Object.entries(plan.done).filter(([k]) => /^[nd]\d+$/.test(k)).reduce((a, [, v]) => a + v.length, 0);
  const today = moment.phase === "in" ? moment.day : null;
  const counters = plan.picks.filter((p) => COUNTERS[p]);
  const counterShare = counters.length ? Math.round((counters.reduce((a, k) => a + Math.min(1, (plan.counters[k] ?? 0) / targetOf(plan, k)), 0) / counters.length) * 100) : null;
  const setAdjust = (a: Adjust) => d.save((p) => ({ ...p, adjust: a }));

  return (
    <div className="space-y-4">
      <section className="grid grid-cols-3 gap-2 text-center">
        <div className="m-card p-3"><p className="text-xl font-extrabold">{arNum(plan.fasts.length)}</p><p className="text-xs m-muted">أيام صمتها</p></div>
        <div className="m-card p-3"><p className="text-xl font-extrabold">{arNum(doneCount)}</p><p className="text-xs m-muted">عمل خاص سويته</p></div>
        <div className="m-card p-3"><p className="text-xl font-extrabold">{counterShare === null ? "—" : `${fmtNum(counterShare)}٪`}</p><p className="text-xs m-muted">من عدّاداتك</p></div>
      </section>

      {fastTexts.length > 0 && (
        <details className="m-card p-4">
          <summary className="cursor-pointer font-bold">الصيام في مفاتيح الجنان · صمت {arNum(plan.fasts.length)}</summary>
          <div className="mt-3 space-y-3">
            {fastTexts.map((f) => (
              <div key={f.id} className="space-y-1">
                <p className="text-sm font-semibold">{f.title}</p>
                <p className="mo-instruction">{f.instruction}</p>
                <Link href={readHref(f.id)} className="text-sm m-gold">افتح النص كامل</Link>
              </div>
            ))}
            <p className="text-xs m-muted">الأيام المذكورة لصيامها في أعمال الليالي والأيام: {[...named].map(arNum).join("، ")}.</p>
          </div>
        </details>
      )}

      <div className="mo-grid" role="list" aria-label="ليالي رجب">
        {days.map((n) => {
          const o = occ[n];
          const date = dateOfDay(season, n, plan.adjust);
          return (
            <button
              key={n}
              type="button"
              role="listitem"
              className="mo-cell"
              aria-current={n === today ? "date" : undefined}
              data-past={today && n < today ? 1 : 0}
              onClick={() => view.set({ day: n })}
              aria-label={`${arNum(n)} رجب، ${WEEKDAYS[weekdayOfDay(season, n, plan.adjust)]}${o ? `، ${[...o.night, ...o.day].join("، ")}` : ""}`}
            >
              <Moon phase={moonPhase(n)} size={28} />
              <span className="n">{arNum(n)}</span>
              <span className="g">{fmtDateShort(date)}</span>
              <span className="mo-dots" aria-hidden="true">
                {o && <span className="mo-dot occ" />}
                {plan.fasts.includes(n) && <span className="mo-dot fast" />}
                {allDone(n) && <span className="mo-dot done" />}
              </span>
            </button>
          );
        })}
      </div>

      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs m-muted">
        <span><span className="mo-dot occ inline-block" /> مناسبة</span>
        <span><span className="mo-dot fast inline-block" /> صمته</span>
        <span><span className="mo-dot done inline-block" /> خلّصت أعماله</span>
      </p>

      <section className="m-card space-y-2 p-4" aria-labelledby="mo-hilal">
        <h2 id="mo-hilal" className="font-bold">رؤية الهلال عندي</h2>
        <p className="text-sm m-muted">إذا رجب بدأ عندك قبل أو بعد هالتاريخ بيوم، حرّك الشهر كله.</p>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="رؤية الهلال عندي">
          {([[-1, "قبل بيوم"], [0, "مثل التطبيق"], [1, "بعد بيوم"]] as [Adjust, string][]).map(([a, l]) => (
            <button key={a} type="button" role="radio" aria-checked={plan.adjust === a} className="m-option min-h-11 text-sm font-semibold" onClick={() => setAdjust(a)}>
              {l}
            </button>
          ))}
        </div>
      </section>

      <Sheet open={open !== null} onClose={() => view.set({ day: null })} title={open ? `${arNum(open)} رجب · ${WEEKDAYS[weekdayOfDay(season, open, plan.adjust)]}` : ""}>
        {open && (
          <div className="space-y-4">
            {(["night", "day"] as DayTime[]).map((t) => {
              const list = itemsOnIn(index, open, t, season, plan.adjust);
              const names = occ[open]?.[t] ?? [];
              return (
                <section key={t} className="space-y-2">
                  <h3 className="font-bold">{t === "night" ? "الليلة" : "اليوم"}{names.length ? ` · ${names.join(" · ")}` : ""}</h3>
                  {list.filter((i) => i.kind !== "info").length ? (
                    <div className="mo-rows">
                      {list
                        .filter((i) => i.kind !== "info")
                        .map((i) => (
                          <div key={i.id} className="mo-row" data-done={d.isDone(`${t === "night" ? "n" : "d"}${open}`, i.id) ? 1 : 0}>
                            <KindIcon kind={i.kind} />
                            <Link href={`${readHref(i.id)}?d=${open}&t=${t}`} className="mo-row-main">
                              <span className="block font-semibold">{i.title}</span>
                              <span className="mo-row-sub">{KIND_LABEL[i.kind]}</span>
                            </Link>
                            <Tick on={d.isDone(`${t === "night" ? "n" : "d"}${open}`, i.id)} label={i.title} onToggle={() => d.toggle(`${t === "night" ? "n" : "d"}${open}`, i.id)} />
                          </div>
                        ))}
                    </div>
                  ) : (
                    <p className="text-sm m-muted">ما فيه عمل خاص.</p>
                  )}
                </section>
              );
            })}
            <label className="mo-row">
              <span className="mo-row-ic" aria-hidden="true"><Icon name="crescent" size={20} /></span>
              <span className="mo-row-main">
                <span className="block font-semibold">صمت هذا اليوم</span>
                {named.has(open) && <span className="mo-row-sub">من الأيام اللي ذكر صيامها مفاتيح الجنان</span>}
              </span>
              <input
                type="checkbox"
                role="switch"
                className="size-6 accent-[var(--m-accent)]"
                checked={plan.fasts.includes(open)}
                onChange={(e) => d.save((p) => ({ ...p, fasts: e.target.checked ? [...new Set([...p.fasts, open])].sort((a, b) => a - b) : p.fasts.filter((x) => x !== open) }))}
              />
            </label>
          </div>
        )}
      </Sheet>
    </div>
  );
}
