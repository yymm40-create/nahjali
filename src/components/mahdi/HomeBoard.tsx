"use client";

// «لأجل المهدي» — «اليوم» (phase 3 of the redesign, 26 November 2026): ONE screen — the day card (the design's own goals), the
// habits to tap (the design's own quick-tap style), and at most ONE card under them (an excuse day, a note to write, a day to make
// up, the notifications, or the day's verse and narration). Everything else — the priorities, the tasks, the week, the book, the
// health, the stories, the full list by project — can still be added, removed and moved («رتّب رئيسيتك», inside ⋯).

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { dayGoals, daySeries, dayScore, dayStreak, startOfWeek, weekScore, goalProgress } from "@/lib/mahdi/engine";
import { fmtDateLong, fmtHijri, fmtNum, fmtPct, t } from "@/lib/mahdi/i18n";
import { bySort, CHALLENGE_GROUP, groupProjects, pickPhrase, projectHref } from "@/lib/mahdi/client/derive";
import { mahdiFetch } from "@/lib/mahdi/client/fetch";
import { CONSISTENCY_THRESHOLD } from "@config/mahdi";
import { WIDGETS, arrangedWidgets, homeWidgets, moveWidget, widgetDef, withTied, type WidgetId } from "@/lib/mahdi/home-widgets";
import type { Profile, Project } from "@/lib/mahdi/types";
import BookletCard from "./BookletCard";
import DailyCard from "./DailyCard";
import ReviewHints from "./ReviewHints";
import ContestHome from "./contests/ContestHome";
import { DayMarkSheet, QadaCard, TodayExcuseCard } from "./DayMarks";
import DayBars from "./DayBars";
import DayPriorities from "./DayPriorities";
import DayTasks from "./DayTasks";
import HabitRow from "./HabitRow";
import HealthCard from "./health/HealthCard";
import KhatmaCard from "./khatma/KhatmaCard";
import DayPlanStrip from "./day-plan/DayPlanStrip";
import { useDayPlan } from "./day-plan/useDayPlan";
import MonthsHomeStrip from "./months/MonthsHomeStrip";
import FirstSteps from "./FirstSteps";
import GrowthCard from "./GrowthCard";
import Icon from "./Icon";
import ProgressRing from "./ProgressRing";
import ProjectForm from "./ProjectForm";
import { useMahdi } from "./Provider";
import ReadingCard from "./ReadingCard";
import ReviewNote from "./ReviewNote";
import { WeekNoteHome } from "./WeekNote";
import DesignGoals from "./home/DesignGoals";
import DesignQuick from "./home/DesignQuick";
import EmergencySetup from "./EmergencySetup";
import Tick, { TICK_SHAPES, useTickPref } from "./home/Tick";
import { shownPlace, useLook } from "./ThemeRoot";
import TasbihButton from "./Tasbih";
import ShrineArt from "./ShrineArt";
import { designOf } from "@config/mahdi";
import Sheet from "./Sheet";
import { StoriesBar } from "./social/Stories";
import { useReading } from "./useReading";

const LOCAL = "mahdi:home-widgets";

function readLocal(): unknown {
  try {
    const v = localStorage.getItem(LOCAL);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}

export default function HomeBoard() {
  const { state, store, toast } = useMahdi();
  const { profile } = state.snap;
  // the person's arrangement: on the account (migration 0062), else this device, else the standard home
  const [list, setList] = useState<WidgetId[]>(() => homeWidgets(profile.homeWidgets));
  // before migration 0062 the account keeps no layout: this device's copy is read once the page is on the screen
  // (never during the first render, which must match the server's)
  const [local, setLocal] = useState(false);
  const [emergency, setEmergency] = useState(false);
  const [menu, setMenu] = useState(false);
  const [excuse, setExcuse] = useState(false);
  useEffect(() => {
    if (local || profile.homeWidgets) return;
    const saved = readLocal();
    const t = setTimeout(() => {
      setLocal(true);
      if (saved) setList(homeWidgets(saved));
    }, 0);
    return () => clearTimeout(t);
  }, [local, profile.homeWidgets]);
  // «نظام اليوم»: what is in the hours and in the tasks or priorities too brings their card with it
  const { plan } = useDayPlan(state.today);
  const shown = useMemo(() => {
    const kinds = Object.values(plan.doc.links).map((l) => l.kind);
    return withTied(list, { priority: kinds.includes("priority"), task: kinds.includes("task") });
  }, [list, plan.doc.links]);
  const [arranging, setArranging] = useState(false);
  const [newProject, setNewProject] = useState(false);
  const hasProjects = state.snap.projects.some((p) => !p.archivedAt);
  // the holy shrine drawn on the home (a banner, or a skyline under the greeting), when that is where it shows
  const look = useLook();
  const design = designOf(look.theme);
  const where = shownPlace(look.place, design.place);
  const shrineName = look.shrine?.name ?? "";

  const save = async (next: WidgetId[]) => {
    setList(next);
    const kept = arrangedWidgets(next);
    try {
      localStorage.setItem(LOCAL, JSON.stringify(kept));
    } catch {}
    try {
      const { profile: p } = await mahdiFetch<{ profile: Profile }>("/api/mahdi/profile", { method: "PATCH", json: { homeWidgets: kept } });
      // before the migration the account keeps no layout: this device's copy stays the one used
      store.setProfile({ ...p, homeWidgets: p.homeWidgets ?? kept });
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <div className="space-y-5">
      {where === "banner" && (
        <div className="m-shrine-banner">
          <ShrineArt shrineId={look.shrine?.id ?? profile.shrineId} style={design.art} sky label={shrineName ? `رسمة ${shrineName}` : "رسمة الحرم"} />
          {shrineName && <span className="m-shrine-name">{shrineName}</span>}
        </div>
      )}
      <header className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="m-num text-sm m-muted">
            {fmtDateLong(state.today)}
            {profile.showHijri && <> · {fmtHijri(state.today, profile.hijriOffset)}</>}
          </p>
          <h1 className="m-display m-shadow-text text-2xl sm:text-3xl">أهلًا {profile.displayName.split(" ")[0]}</h1>
          <p className="m-shadow-text text-sm font-semibold m-gold">{t.greeting}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <TasbihButton />
          {/* ⋯: «رتّب رئيسيتك», «يوم عذر» and «خانة الطوارئ» live here, so the screen keeps one action */}
          <button type="button" className="m-menu-btn" onClick={() => setMenu(true)} aria-label="خيارات اليوم" aria-haspopup="dialog">
            <Icon name="more" size={24} strokeWidth={2.6} />
          </button>
        </div>
      </header>
      {/* «نظام اليوم»: one line, what is on now in the 24 hours */}
      <DayPlanStrip />
      {/* «أعمال الأشهر الثلاثة»: its own section, always there; its live line goes straight to the current month */}
      <MonthsHomeStrip />
      <FirstSteps />
      {where === "horizon" && <ShrineArt shrineId={look.shrine?.id ?? profile.shrineId} style={design.art} className="m-shrine-horizon" label={shrineName ? `رسمة ${shrineName}` : undefined} />}

      {!hasProjects ? (
        <section className="m-card m-empty">
          <span className="m-empty-ic" aria-hidden="true">
            <Icon name="target" size={26} />
          </span>
          <p className="m-muted">{t.home.emptyProjectsHint}</p>
          <button type="button" className="m-btn m-btn-primary" onClick={() => setNewProject(true)}>
            <Icon name="plus" /> {t.home.emptyProjects}
          </button>
        </section>
      ) : null}

      <div className="m-board">
        {shown.map((id) => (
          <Widget key={id} id={id} list={shown} />
        ))}
      </div>
      {shown.length === 0 && (
        <button type="button" className="m-card w-full p-6 text-center m-muted" onClick={() => setArranging(true)}>
          رئيسيتك فاضية. اضغط هنا وأضف اللي تبيه.
        </button>
      )}

      {/* ONE card at most: the first of these that has something to say today (the rest stay out of sight, see .m-one) */}
      <div className="m-one">
        <TodayExcuseCard />
        <ReviewHints />
      <ContestHome />
        {/* «ملاحظاتي على أسبوعي»: once a week, on the day the person picked */}
        <WeekNoteHome />
        <QadaCard />
        {!list.includes("daily") && <DailyCard />}
      </div>

      <Sheet open={arranging} onClose={() => setArranging(false)} title="رتّب رئيسيتك">
        <Arrange list={list} onChange={save} />
      </Sheet>
      <Sheet open={menu} onClose={() => setMenu(false)} title="خيارات اليوم">
        <div className="m-card m-rows">
          {[
            { icon: "pause" as const, label: "يوم عذر", hint: "سفر أو مرض أو عذر شرعي، أو أوقف عاداتك كم يوم", go: () => setExcuse(true), on: hasProjects },
            // «خانة الطوارئ»: pick the projects, then which of their habits get a smaller goal for emergency days
            { icon: "shield" as const, label: "خانة الطوارئ", hint: "هدف أصغر لعاداتك في الأيام الصعبة", go: () => setEmergency(true), on: hasProjects },
            { icon: "grip" as const, label: "رتّب رئيسيتك", hint: "أضف بطاقات أو شيلها ورتّبها", go: () => setArranging(true), on: true },
          ]
            .filter((o) => o.on)
            .map((o) => (
              <button
                key={o.label}
                type="button"
                className="m-row w-full text-start"
                onClick={() => {
                  setMenu(false);
                  o.go();
                }}
              >
                <span className="m-row-ic">
                  <Icon name={o.icon} size={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block">{o.label}</span>
                  <span className="m-hint block font-normal">{o.hint}</span>
                </span>
                <Icon name="chevronLeft" size={18} />
              </button>
            ))}
        </div>
      </Sheet>
      <DayMarkSheet open={excuse} onClose={() => setExcuse(false)} day={state.today} />
      <ProjectForm open={newProject} onClose={() => setNewProject(false)} />
      {emergency && <EmergencySetup open onClose={() => setEmergency(false)} />}
    </div>
  );
}

/** One card, in its place on the board. */
function Widget({ id, list }: { id: WidgetId; list: WidgetId[] }) {
  // the design draws the two goals its own way (one card for both) and lays out the habits to tap its own way
  const design = designOf(useLook().theme);
  const joined = design.goals !== "ring" && (id === "habits" || (id === "reading" && !list.includes("habits")));
  const size = widgetDef(id).size;
  const cls = joined ? "m-w-full m-w-wide" : size === "half" ? "" : id === "quick" || id === "projects" || id === "growth" ? "m-w-full m-w-wide" : "m-w-full";
  const body = (() => {
    switch (id) {
      case "growth":
        return <GrowthCard />;
      case "habits":
        return joined ? <DesignGoals style={design.goals} /> : <HabitsGoal />;
      case "reading":
        return joined ? <DesignGoals style={design.goals} /> : design.goals !== "ring" ? null : <ReadingGoal />;
      case "quick":
        return <DesignQuick style={design.quick} />;
      case "priorities":
        return <DayPriorities />;
      case "tasks":
        return <DayTasks />;
      case "week":
        return <Week />;
      case "book":
        return <ReadingCard />;
      case "phrase":
        return <Phrase />;
      case "projects":
        return <ByProject />;
      case "health":
        return <HealthCard />;
      case "khatma":
        return <KhatmaCard />;
      case "booklet":
        return <BookletCard />;
      case "stories":
        return <StoriesBar />;
      case "daily":
        return <DailyCard />;
      case "dayNote":
        return <DayNote />;
    }
  })();
  if (!body) return null;
  return <div className={`${cls} min-w-0`}>{body}</div>;
}

// ───────────────────────────── the two goals ─────────────────────────────

function useToday() {
  const { state, timeline } = useMahdi();
  const today = state.today;
  const day = dayGoals(timeline, today);
  const score = dayScore(timeline, today);
  const done = day.filter((i) => i.progress >= 1).length;
  const streak = dayStreak(timeline, CONSISTENCY_THRESHOLD);
  return { today, day, score, done, streak, timeline };
}

function HabitsGoal() {
  const { score, done, streak } = useToday();
  const v = score.score ?? 0;
  return (
    <section className="m-card m-widget m-goal h-full" aria-label="هدف العادات اليومي">
      <p className="m-widget-title">
        <Icon name="target" size={18} className="m-gold" /> عادات اليوم
      </p>
      <ProgressRing value={v} size={96} stroke={10} label={`عادات اليوم: ${fmtPct(score.score)}`}>
        <span className="m-goal-big m-num">{fmtPct(score.score)}</span>
      </ProgressRing>
      <p className="m-num text-sm font-semibold">{score.required ? `${done} من ${score.required}` : t.home.noGoalsToday}</p>
      {streak.current > 0 && (
        <span className="m-flame m-num" title={t.home.streak}>
          <Icon name="streak" size={15} />
          {streak.current}
        </span>
      )}
    </section>
  );
}

function ReadingGoal() {
  const { reading, summary } = useReading();
  const goal = goalProgress(reading.goals.daily, summary.today);
  const unit = (m: string, n: number) => (m === "minutes" ? `${fmtNum(n)} د` : m === "narrations" ? `${fmtNum(n)} رواية` : `${fmtNum(n)} ص`);
  return (
    <Link href={goal ? "/mahdi/reading" : "/mahdi/reading/goals"} className="m-card m-widget m-goal h-full" aria-label="هدف القراءة اليومي">
      <p className="m-widget-title">
        <Icon name="book" size={18} className="m-gold" /> القراءة اليوم
      </p>
      <ProgressRing value={goal?.share ?? 0} size={96} stroke={10} label={`القراءة اليوم: ${goal ? fmtPct(goal.share) : "بدون هدف"}`}>
        <span className="m-goal-big m-num">{goal ? fmtPct(goal.share) : "—"}</span>
      </ProgressRing>
      <p className="m-num text-sm font-semibold">{goal ? `${unit(goal.metric, goal.done)} من ${unit(goal.metric, goal.target)}` : "حدّد هدفك اليومي"}</p>
      {summary.streak > 0 && <span className="m-flame m-num">
          <Icon name="book" size={15} />
          {summary.streak}
        </span>}
    </Link>
  );
}

// ───────────────────────────── the other cards ─────────────────────────────

/** «ملاحظاتي على يومي»: today's own note, the same one as in the day's page and «حاسبوا أنفسكم». */
function DayNote() {
  const { state } = useMahdi();
  return <ReviewNote kind="day" start={state.today} />;
}

function Week() {
  const { state, timeline } = useMahdi();
  const { streak } = useToday();
  const week = weekScore(timeline, startOfWeek(state.today, state.snap.profile.weekStart));
  return (
    <section className="m-card m-widget space-y-3">
      <div className="flex items-center justify-between">
        <p className="m-widget-title">
          <Icon name="calendar" size={18} className="m-gold" /> {t.home.weekSoFar}
        </p>
        <span className="m-num text-xl font-semibold m-gold">{fmtPct(week.score)}</span>
      </div>
      <DayBars points={daySeries(timeline, state.today, 7)} today={state.today} />
      <div className="flex items-center justify-between text-sm">
        <span className="flex items-center gap-1.5">
          <Icon name="streak" size={18} className="m-gold" /> {t.home.streak}: {t.units.days(streak.current)}
        </span>
        <Link href="/mahdi/progress" className="m-gold font-semibold">
          {t.home.seeProgress}
        </Link>
      </div>
    </section>
  );
}

function Phrase() {
  const { state, items } = useMahdi();
  const { score, done } = useToday();
  void items;
  const all = score.required > 0 && done === score.required;
  const phrase = pickPhrase(state.snap.phrases, all ? "day_complete" : "home", state.today + state.snap.profile.userId);
  if (!phrase) return null;
  return (
    <section className="m-card m-widget flex items-start gap-3">
      <Icon name="quote" size={22} className="m-gold shrink-0" />
      <p className="font-semibold leading-relaxed">{phrase.text}</p>
    </section>
  );
}

/** The full list of today's habits, by project (the older home's list). */
function ByProject() {
  const { state, allHabits } = useMahdi();
  const { day, today } = useToday();
  const projects = useMemo(() => state.snap.projects.filter((p) => !p.archivedAt).sort(bySort), [state.snap.projects]);
  const byId = useMemo(() => new Map(allHabits.map((h) => [h.id, h])), [allHabits]);
  const challenge: Project = { id: CHALLENGE_GROUP, name: t.challenges.title, icon: "🕌", color: "gold", sortOrder: 9999, archivedAt: null };
  const groups = [...projects, ...groupProjects(state.snap), challenge].map((p) => ({ p, d: day.filter((i) => i.projectId === p.id) })).filter((g) => g.d.length);
  if (!groups.length) return null;
  return (
    <div className="space-y-4">
      {groups.map(({ p, d }) => (
        <section key={p.id} className={`m-card p-${p.color} px-4 py-3`} aria-labelledby={`hp-${p.id}`}>
          <h2 id={`hp-${p.id}`} className="flex items-center gap-2 font-semibold">
            <span className="m-dot" style={{ background: "var(--pc)" }} />
            <Link href={projectHref(p)}>
              {p.icon && <span aria-hidden="true">{p.icon} </span>}
              {p.name}
            </Link>
          </h2>
          <ul className="divide-y" style={{ borderColor: "var(--m-line)" }}>
            {d.map((i) => {
              const h = byId.get(i.itemId);
              return h ? <HabitRow key={i.key} habit={h} inst={i} date={today} project={p} /> : null;
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

// ───────────────────────────── arranging ─────────────────────────────

/** «شكل علامة الصح»: one shape for each project (تلقائي), or the same shape for all. Kept on this device. */
function TickPicker() {
  const [pref, setPref] = useTickPref();
  const opts = [{ id: "auto" as const, name: "تلقائي" }, ...TICK_SHAPES];
  return (
    <div className="space-y-2">
      <p className="m-eyebrow">شكل علامة الصح</p>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="شكل علامة الصح">
        {opts.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={pref === o.id} className="m-card flex flex-col items-center gap-1 p-2 text-sm font-semibold" style={pref === o.id ? { outline: "2px solid var(--m-gold)" } : undefined} onClick={() => setPref(o.id)}>
            {o.id === "auto" ? (
              <span className="flex gap-0.5" aria-hidden="true">
                {TICK_SHAPES.slice(0, 3).map((s) => (
                  <Tick key={s.id} shape={s.id} size={18} />
                ))}
              </span>
            ) : (
              <Tick shape={o.id} size={30} />
            )}
            {o.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** «رتّب رئيسيتك»: each card on or off, and up or down; «الافتراضي» brings the standard home back. */
function Arrange({ list, onChange }: { list: WidgetId[]; onChange: (l: WidgetId[]) => void }) {
  const off = WIDGETS.filter((w) => !list.includes(w.id));
  return (
    <div className="space-y-4">
      <p className="text-sm m-muted">شغّل اللي تبيه وطفّ الباقي، ورتّبها بالأسهم. يتحفظ على حسابك.</p>
      <ul className="space-y-2">
        {list.map((id, k) => {
          const w = widgetDef(id);
          return (
            <li key={id} className="m-arrange-row">
              <button type="button" role="switch" aria-checked="true" className="m-switch" onClick={() => onChange(list.filter((x) => x !== id))} aria-label={`أخفِ ${w.name}`} />
              <span className="min-w-0 flex-1">
                <b className="block truncate">{w.name}</b>
                <span className="block truncate text-xs m-muted">{w.hint}</span>
              </span>
              <button type="button" className="m-icon-btn" disabled={k === 0} onClick={() => onChange(moveWidget(list, id, -1))} aria-label={`${w.name} لفوق`}>
                <Icon name="arrowUp" size={18} />
              </button>
              <button type="button" className="m-icon-btn" disabled={k === list.length - 1} onClick={() => onChange(moveWidget(list, id, 1))} aria-label={`${w.name} لتحت`}>
                <Icon name="arrowDown" size={18} />
              </button>
            </li>
          );
        })}
      </ul>
      {off.length > 0 && (
        <>
          <p className="m-eyebrow">أضف للرئيسية</p>
          <ul className="space-y-2">
            {off.map((w) => (
              <li key={w.id} className="m-arrange-row opacity-80">
                <button type="button" role="switch" aria-checked="false" className="m-switch" onClick={() => onChange([...list, w.id])} aria-label={`أضف ${w.name}`} />
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{w.name}</b>
                  <span className="block truncate text-xs m-muted">{w.hint}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <TickPicker />
      <button type="button" className="m-btn m-btn-quiet w-full" onClick={() => onChange(homeWidgets(null))}>
        <Icon name="undo" size={18} /> رجّع الرئيسية الافتراضية
      </button>
    </div>
  );
}
