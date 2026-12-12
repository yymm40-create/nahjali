"use client";

// «خطتي»: ① a level by time, or «أختار بنفسي» ② the deeds with their numbers ③ «أدخلها في عاداتي». After that: the plan's
// dashboard — each habit today and over the month, the counters, the once-in-the-month deeds, the fasting. A picked deed
// goes into «عاداتي» by itself (MonthsProvider); ③ stays for whoever wants to choose the project.

import Link from "next/link";
import { useState } from "react";
import Icon from "@/components/mahdi/Icon";
import { useMahdi } from "@/components/mahdi/Provider";
import { addDays, isDueOn, minDate, maxDate, versionAt, type ISODate } from "@/lib/mahdi/engine";
import { fmtNum } from "@/lib/mahdi/i18n";
import { projectHref } from "@/lib/mahdi/client/derive";
import type { IndexItem } from "@/lib/mahdi/months/catalog";
import { applyLevel, COUNTERS, COUNTER_IDS, dailyShare, HABITS, HABIT_KEYS, habitsFor, itemOfPick, LEVELS, ONCE, ONCE_HINT, SPECIAL, targetOf, type Level, liveLinks } from "@/lib/mahdi/months/plan";
import { countHref, readHref } from "@/lib/mahdi/months/route";
import { arNum, dateOfDay } from "@/lib/mahdi/months/season";
import { useView } from "@/components/mahdi/health/useView";
import { InHabits, Tick } from "./bits";
import FinishCard from "./FinishCard";
import { useDeeds } from "./useDeeds";

type Step = "level" | "items" | "apply" | "done";
const STEPS: Step[] = ["level", "items", "apply", "done"];

function Choices({ value, options, unit, onPick, label }: { value: number; options: number[]; unit: string; onPick: (n: number) => void; label: string }) {
  if (options.length < 2) return null;
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
      {options.map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} className={`m-chip ${value === n ? "m-chip-gold" : ""}`} onClick={() => onPick(n)}>
          {fmtNum(n)} {unit}
        </button>
      ))}
    </div>
  );
}

export default function PlanView({ index }: { index: IndexItem[] }) {
  const d = useDeeds();
  const { plan, save, season, moment, today } = d;
  const { state, store, toast } = useMahdi();
  const view = useView();
  const titleOf = (id: string) => index.find((i) => i.id === id)?.title ?? id;
  const rawStep = view.get("step");
  const step: Step | null = STEPS.includes(rawStep as Step) ? (rawStep as Step) : null;
  const [where, setWhere] = useState<"new" | "existing">("new");
  const projects = state.snap.projects.filter((p) => !p.archivedAt && p.kind !== "goal");
  const [projectId, setProjectId] = useState<string>(plan.projectId ?? projects[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<string[]>([]);

  const toggle = (k: string) => save((p) => ({ ...p, level: "custom", picks: p.picks.includes(k) ? p.picks.filter((x) => x !== k) : [...p.picks, k] }));
  const setTarget = (k: string, n: number) => save((p) => ({ ...p, targets: { ...p.targets, [k]: n } }));

  if (step === "level" || (!step && plan.picks.length === 0)) {
    return (
      <div className="space-y-4">
        <header className="space-y-1">
          <p className="m-eyebrow">١ من ٣</p>
          <h1 className="m-display text-2xl">كم وقتك لرجب؟</h1>
          <p className="m-muted text-sm">اقتراح بحسب وقتك — وتغيّر أي شي بعدين.</p>
        </header>
        <div className="grid gap-2">
          {LEVELS.map((l) => (
            <button key={l.id} type="button" className="m-option p-4 text-start" aria-pressed={plan.level === l.id} onClick={() => { save((p) => applyLevel(p, l.id)); view.set({ step: "items" }); }}>
              <span className="block text-lg font-extrabold">{l.name} · <span className="text-base font-semibold m-muted">{l.time}</span></span>
              <span className="mt-1 block text-sm m-muted">{l.picks.map((k) => HABITS[k]?.name ?? COUNTERS[k]?.name).join("، ")}</span>
            </button>
          ))}
          <button type="button" className="m-option p-4 text-start" onClick={() => { save((p) => ({ ...p, level: "custom" as Level })); view.set({ step: "items" }); }}>
            <span className="block text-lg font-extrabold">أختار بنفسي</span>
            <span className="mt-1 block text-sm m-muted">تشوف كل الأعمال وتختار اللي تبيه.</span>
          </button>
        </div>
      </div>
    );
  }

  if (step === "items") {
    return (
      <div className="space-y-5">
        <header className="space-y-1">
          <p className="m-eyebrow">٢ من ٣</p>
          <h1 className="m-display text-2xl">أعمالك في رجب</h1>
          <p className="m-muted text-sm">علّم اللي تبيه، واختر العدد إذا فيه اختيار. اضغط الاسم تقرأ النص.</p>
        </header>
        <section className="space-y-2">
          <h2 className="mo-section-title">كل يوم (تدخل في عاداتك)</h2>
          <div className="mo-rows">
            {HABIT_KEYS.map((k) => {
              const h = HABITS[k];
              const on = plan.picks.includes(k);
              return (
                <div key={k} className="mo-row items-start" data-done={on ? 1 : 0}>
                  <span className="mo-row-ic" aria-hidden="true">{h.icon}</span>
                  <div className="mo-row-main space-y-1.5">
                    <Link href={readHref(h.itemId)} className="block font-semibold">{h.name}</Link>
                    <span className="mo-row-sub block">{h.days.includes(5) ? "يوم الجمعة" : "كل يوم"}{h.measure === "count" && h.choices.length === 1 ? ` · ${fmtNum(h.choices[0])} ${h.unit}` : ""}</span>
                    {on && <Choices value={targetOf(plan, k)} options={h.choices} unit={h.unit} onPick={(n) => setTarget(k, n)} label={`عدد ${h.name}`} />}
                    {on && h.hint && <span className="m-hint block">{h.hint}</span>}
                  </div>
                  <Tick on={on} label={h.name} onToggle={() => toggle(k)} />
                </div>
              );
            })}
          </div>
        </section>
        <section className="space-y-2">
          <h2 className="mo-section-title">عدّادات الشهر</h2>
          <p className="text-sm m-muted">عدد على الشهر كله، والتطبيق يقسمه لك حصة كل يوم.</p>
          <div className="mo-rows">
            {COUNTER_IDS.map((k) => {
              const on = plan.picks.includes(k);
              return (
                <div key={k} className="mo-row items-start" data-done={on ? 1 : 0}>
                  <span className="mo-row-ic" aria-hidden="true"><Icon name="beads" size={20} /></span>
                  <div className="mo-row-main space-y-1.5">
                    <Link href={readHref(k)} className="block font-semibold">{COUNTERS[k].name}</Link>
                    {on && <Choices value={targetOf(plan, k)} options={COUNTERS[k].targets} unit="مرة" onPick={(n) => setTarget(k, n)} label={`عدد ${COUNTERS[k].name}`} />}
                  </div>
                  <Tick on={on} label={COUNTERS[k].name} onToggle={() => toggle(k)} />
                </div>
              );
            })}
          </div>
        </section>
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="mo-section-title">مرة في الشهر</h2>
            <InHabits habitId={d.habitOf(SPECIAL)?.id} />
          </div>
          <div className="mo-rows">
            {ONCE.map((k) => {
              const on = plan.picks.includes(k);
              return (
                <div key={k} className="mo-row" data-done={on ? 1 : 0}>
                  <span className="mo-row-ic" aria-hidden="true"><Icon name="star" size={20} /></span>
                  <Link href={readHref(k)} className="mo-row-main">
                    <span className="block font-semibold">{titleOf(k)}</span>
                    {ONCE_HINT[k] && <span className="mo-row-sub">{ONCE_HINT[k]}</span>}
                  </Link>
                  <Tick on={on} label={titleOf(k)} onToggle={() => toggle(k)} />
                </div>
              );
            })}
          </div>
        </section>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="m-btn m-btn-ghost" onClick={() => view.set({ step: "level" })}>رجوع</button>
          <button type="button" className="m-btn m-btn-primary" disabled={!plan.picks.length} onClick={() => view.set({ step: "apply" })}>التالي</button>
        </div>
      </div>
    );
  }

  // a link to a habit the person deleted or archived no longer counts: that deed can be added again
  const links = liveLinks(plan.links, state.snap.habits);
  const specs = habitsFor({ ...plan, links });
  const dailyPicked = plan.picks.some((k) => HABITS[k]);
  if (step === "apply") {
    const run = async () => {
      setBusy(true);
      try {
        const r = await store.mutate<{ made: number; links: Record<string, string>; projectId: string }>("/api/mahdi/months/apply", "POST", {
          season: season.id,
          picks: plan.picks,
          targets: plan.targets,
          links,
          where,
          projectId: where === "existing" ? projectId : undefined,
        });
        setMade(specs.map((s) => s.name));
        save((p) => ({ ...p, links: { ...p.links, ...r.links }, projectId: r.projectId }));
        view.set({ step: "done" });
      } catch (e) {
        toast((e as Error).message);
      } finally {
        setBusy(false);
      }
    };
    return (
      <div className="space-y-4">
        <header className="space-y-1">
          <p className="m-eyebrow">٣ من ٣</p>
          <h1 className="m-display text-2xl">أدخلها في عاداتي</h1>
        </header>
        {specs.length ? (
          <>
            <ul className="m-card space-y-1 p-4 text-sm">
              {specs.map((s) => (
                <li key={s.key}>{s.icon} {s.name}{s.measure === "count" ? ` · ${fmtNum(s.target)} ${s.unit}` : ""}{s.freq === "days" ? " · الجمعة" : ""}</li>
              ))}
            </ul>
            <div className="grid gap-2" role="radiogroup" aria-label="وين تدخل">
              <button type="button" role="radio" aria-checked={where === "new"} className="m-option p-3 text-start" onClick={() => setWhere("new")}>
                <span className="font-bold">🌙 مشروع جديد «شهر رجب»</span>
              </button>
              {projects.length > 0 && (
                <button type="button" role="radio" aria-checked={where === "existing"} className="m-option p-3 text-start" onClick={() => setWhere("existing")}>
                  <span className="font-bold">في مشروع عندي</span>
                </button>
              )}
              {where === "existing" && (
                <select className="m-field" value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="المشروع">
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.icon} {p.name}</option>
                  ))}
                </select>
              )}
            </div>
            <p className="m-hint">عدّادات الشهر وأعمال الليالي والأيام واللي مرة بالشهر لها عاداتها في «شهر رجب»، تنضاف بنفسها.</p>
            <button type="button" className="m-btn m-btn-primary w-full" disabled={busy || (where === "existing" && !projectId)} onClick={run}>
              {busy ? "لحظة…" : `أدخل ${arNum(specs.length)} ${specs.length === 1 ? "عادة" : "عادات"}`}
            </button>
          </>
        ) : (
          <div className="m-card space-y-2 p-4 text-sm">
            {dailyPicked ? (
              <p>كل الأعمال اللي اخترتها صارت في «عاداتي». خطتك محفوظة هنا، واللي تخلّصه هنا ينحسب هناك.</p>
            ) : (
              <>
                <p className="font-semibold">ما اخترت ولا عمل من «كل يوم».</p>
                <p className="m-muted">عدّادات الشهر والأعمال اللي مرة بالشهر لها عاداتها في «شهر رجب» وتنضاف بنفسها. إذا تبي عادات يومية ارجع واختر من «كل يوم».</p>
              </>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="m-btn m-btn-ghost" onClick={() => view.set({ step: "items" })}>{specs.length || dailyPicked ? "رجوع" : "اختر من «كل يوم»"}</button>
          <button type="button" className={`m-btn ${specs.length ? "m-btn-quiet" : "m-btn-primary"}`} onClick={() => view.set({ step: null, edit: null })}>{specs.length ? "خلّها بدون عادات" : "احفظ خطتي"}</button>
        </div>
      </div>
    );
  }

  if (step === "done") {
    const project = state.snap.projects.find((p) => p.id === plan.projectId);
    return (
      <div className="space-y-4 text-center">
        <span className="m-empty-ic mx-auto" aria-hidden="true"><Icon name="check" size={28} /></span>
        <h1 className="m-display text-2xl">صارت في عاداتك</h1>
        {made.length > 0 && <ul className="m-card space-y-1 p-4 text-start text-sm">{made.map((n) => <li key={n}>{n}</li>)}</ul>}
        <div className="grid gap-2">
          {project && <Link href={projectHref(project)} className="m-btn m-btn-primary">افتح {project.name}</Link>}
          <Link href="/mahdi/projects" className="m-btn m-btn-ghost">عاداتي</Link>
          <button type="button" className="m-btn m-btn-quiet" onClick={() => view.set({ step: null })}>لوحة خطتي</button>
        </div>
      </div>
    );
  }

  // the dashboard
  const first = dateOfDay(season, 1, plan.adjust);
  const upTo: ISODate = minDate(today, dateOfDay(season, season.length, plan.adjust));
  const consistency = (key: string) => {
    const h = d.habitOf(key);
    if (!h || upTo < first) return null;
    const item = { id: h.id, projectId: h.projectId, versions: h.versions, logs: {} };
    let due = 0, ok = 0;
    for (let x = maxDate(first, h.versions[0]?.effectiveFrom ?? first); x <= upTo; x = addDays(x, 1)) {
      const v = versionAt(item, x);
      if (!isDueOn(v, x)) continue;
      due++;
      if ((state.logs[h.id]?.[x] ?? 0) >= (v!.measure === "check" ? 1 : v!.target)) ok++;
    }
    return due ? { ok, due } : null;
  };
  const habitKeys = plan.picks.filter((k) => HABITS[k]);
  const counters = plan.picks.filter((k) => COUNTERS[k]);
  const once = plan.picks.filter((k) => (ONCE as readonly string[]).includes(k));
  const daysLeft = moment.phase === "in" ? moment.daysLeft : moment.phase === "before" ? season.length : 1;

  return (
    <div className="space-y-5">
      <FinishCard />
      <header className="flex items-end justify-between gap-3">
        <div>
          <p className="m-eyebrow">{plan.level === "custom" ? "اخترتها بنفسك" : LEVELS.find((l) => l.id === plan.level)?.name ?? "خطتك"}</p>
          <h1 className="m-display text-2xl">خطتي في رجب</h1>
        </div>
        <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => view.set({ step: "items" })}>
          <Icon name="edit" size={16} /> عدّل خطتي
        </button>
      </header>

      {habitKeys.length > 0 && (
        <section className="space-y-2">
          <h2 className="mo-section-title">عاداتك اليومية</h2>
          <div className="mo-rows">
            {habitKeys.map((k) => {
              const h = HABITS[k];
              const s = d.habitState(k);
              const c = consistency(k);
              return (
                <div key={k} className="mo-row" data-done={d.pickDone(k) ? 1 : 0}>
                  <span className="mo-row-ic" aria-hidden="true">{h.icon}</span>
                  <Link href={readHref(itemOfPick(k))} className="mo-row-main">
                    <span className="block font-semibold">{h.name}</span>
                    <span className="mo-row-sub">
                      {s ? (s.measure === "check" ? (s.done ? "اليوم: تمّ" : "اليوم: باقي") : `اليوم ${fmtNum(s.value)} / ${fmtNum(s.target)}`) : "ما دخلت عاداتك"}
                      {c ? ` · الشهر ${arNum(c.ok)} من ${arNum(c.due)}` : ""}
                    </span>
                  </Link>
                  <InHabits habitId={s?.habit.id} />
                  <Tick on={d.pickDone(k)} label={h.name} onToggle={() => d.togglePick(k)} />
                </div>
              );
            })}
          </div>
          {specs.length > 0 && (
            <button type="button" className="m-btn m-btn-primary w-full" onClick={() => view.set({ step: "apply" })}>
              أدخل {arNum(specs.length)} في عاداتي
            </button>
          )}
        </section>
      )}

      {counters.length > 0 && (
        <section className="space-y-2">
          <h2 className="mo-section-title">عدّادات الشهر</h2>
          <div className="mo-rows">
            {counters.map((k) => {
              const total = plan.counters[k] ?? 0;
              const target = targetOf(plan, k);
              const share = dailyShare(total, target, daysLeft);
              return (
                <div key={k} className="mo-row" data-done={total >= target ? 1 : 0}>
                  <span className="mo-row-ic" aria-hidden="true"><Icon name="beads" size={20} /></span>
                  <Link href={countHref(k)} className="mo-row-main">
                    <span className="block font-semibold">{COUNTERS[k].name}</span>
                    <span className="mo-row-sub">{fmtNum(total)} / {fmtNum(target)}{share ? ` · حصة اليوم ${fmtNum(share)}` : " · خلّصته"}</span>
                    <span className="m-bar mt-1 block"><span style={{ width: `${Math.min(100, (total / target) * 100)}%` }} /></span>
                  </Link>
                  <InHabits habitId={d.habitOf(k)?.id} />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {once.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="mo-section-title">مرة في الشهر</h2>
            <InHabits habitId={d.habitOf(SPECIAL)?.id} />
          </div>
          <div className="mo-rows">
            {once.map((k) => {
              const on = d.isDone("once", k);
              return (
                <div key={k} className="mo-row" data-done={on ? 1 : 0}>
                  <span className="mo-row-ic" aria-hidden="true"><Icon name="star" size={20} /></span>
                  <Link href={readHref(k)} className="mo-row-main">
                    <span className="block font-semibold">{titleOf(k)}</span>
                    {ONCE_HINT[k] && <span className="mo-row-sub">{ONCE_HINT[k]}</span>}
                  </Link>
                  <Tick on={on} label={titleOf(k)} onToggle={() => d.toggle("once", k)} />
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="m-card flex items-center justify-between gap-3 p-4">
        <span className="font-semibold">الصيام: {arNum(plan.fasts.length)} {plan.fasts.length === 1 ? "يوم" : "أيام"}</span>
        <Link href="/mahdi/months/rajab/calendar" className="m-btn m-btn-ghost m-btn-sm">علّمها في «الشهر»</Link>
      </section>
    </div>
  );
}
