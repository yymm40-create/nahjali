"use client";

// «نظام اليوم» (the owner, 30 December 2026): the 24 hours as a clock; an hour opens into its 60 minutes; nothing has to be filled.
// Under the clock: what is on now (done, ten minutes more, or not), where the day goes, one tip with the study behind it, the day
// as a list with its gaps, and what was kept at the end of it.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  balance, blockAt, clashes, clockText, dropBlock, durationText, freeSlots, habitNamed, habitValue, hourGone, hourLevel, hourText, inHour, isPrayer, isRepeating, isSleep, lengthOf, LEVELS, nearestFree, nextAfter, nextFree, paintHour, PLAN_MAX, putBlock, review, runOn, shortDuration, templateBlocks,
  TEMPLATES, tipsFor, undoTo, linkTo, fromHHMM, type Block, type DayDoc, type Level, type Plan, type Template,
} from "@/lib/mahdi/day-plan";
import { addDays, appDayMinute, dayGoals, diffDays, inQuietHours, periodGoalsOn, versionAt, weekday, type Instance, type ISODate, type Version } from "@/lib/mahdi/engine";
import type { Habit } from "@/lib/mahdi/types";
import { fmtDate, fmtNum, fmtPct, fmtRelativeDay } from "@/lib/mahdi/i18n";
import Icon from "../Icon";
import LogSheet from "../LogSheet";
import { useMahdi } from "../Provider";
import Sheet from "../Sheet";
import { useBackClose } from "../useBackClose";
import { usePriorityDone } from "../usePriorityDone";
import BlockEditor, { type Draft, type HabitPick, type TaskPick } from "./BlockEditor";
import DayDial from "./DayDial";
import HourDial from "./HourDial";
import { at, dayDeg } from "./geometry";
import RingButton from "./RingButton";
import { habitDays, newBlockId, useDayMarks, useLiveHabits, useDayPlan } from "./useDayPlan";
import { useCarry, useKeepLinks, useTaskHours } from "./useTaskHours";
import { useNowMinute } from "./useNowMinute";
import "./day-plan.css";

export default function DayPlanView() {
  const { state, store, toast, timeline, allHabits } = useMahdi();
  const { today } = state;
  const { profile } = state.snap;
  const [day, setDay] = useState<ISODate>(today);
  const api = useDayPlan(day);
  const { plan, blocks, startMin, pray, loaded, change } = api;
  // the hours, the habits, the tasks and the priorities say the same thing, whichever side it was done from
  useKeepLinks(day, api);
  const live = useLiveHabits(day);
  const marks = useDayMarks(api, day);
  const doc = useMemo<DayDoc>(() => ({ ...plan.doc, marks }), [plan.doc, marks]);
  const { carry, tick } = useCarry(day);
  const hours = useTaskHours();
  const { isDone, want } = usePriorityDone();
  const [hour, setHour] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState<Block | null>(null);
  const [ready, setReady] = useState(false);
  const [linking, setLinking] = useState(false);
  /** a habit whose goal is by the week or the month: how much was done is asked */
  const [asked, setAsked] = useState<{ habit: Habit; version: Version; inst: Instance; block: string; had: number } | null>(null);
  const editor = useRef<HTMLDivElement>(null);
  const minute = useNowMinute(profile.timeZone);
  const isToday = day === today;
  const now = isToday ? minute : null;
  /** minutes into this day (null: a day to come; the whole day for one that passed) */
  const into = isToday ? appDayMinute(minute, startMin) : day < today ? startMin + 1440 : null;

  // the reminders of the hours keep to the same quiet hours as every other one («التذكير»)
  const { quietStart, quietEnd } = state.snap.notifications;
  const [q0, q1] = [fromHHMM(quietStart), fromHHMM(quietEnd)];
  const quietText = q0 === null || q1 === null || q0 === q1 ? null : `من ${clockText(q0)} لين ${clockText(q1)}`;
  const quietAt = (from: number) => (inQuietHours(from, quietStart, quietEnd) ? quietText : null);

  const closeEditor = () => {
    setDraft(null);
    setSaved(null);
  };
  const closeHour = () => {
    setHour(null);
    closeEditor();
  };
  useBackClose(hour !== null, closeHour);
  useBackClose(hour === null && draft !== null, closeEditor);

  // «من عاداتك»: this day's habits that are not in the plan yet
  const habits = useMemo<HabitPick[]>(() => {
    const due = day <= today ? new Set(dayGoals(timeline, day).filter((i) => i.progress < 1).map((i) => i.itemId)) : null;
    const placed = new Set(blocks.map((b) => b.habitId));
    return allHabits.filter((h) => !placed.has(h.id) && (due ? due.has(h.id) : true)).slice(0, 12).map((h) => ({ id: h.id, name: h.name, days: habitDays(h, day) }));
  }, [allHabits, timeline, day, today, blocks]);

  // «ما لها وقت»: today's tasks and priorities that are not in the hours
  const { tasks: listed, tasksReady } = state.snap;
  const loose = isToday && loaded ? listed.filter((x) => !isDone(x) && !hours.seatOf(x)) : [];
  const picks: TaskPick[] = loose.map((x) => ({ id: x.id, title: x.title, kind: x.priority ? "priority" : "task", habitId: x.habitId, at: x.at && !x.priority ? fromHHMM(x.at) : null }));

  const start = (span: { from: number; to: number }, level: Level | null = null, more: Partial<Draft> = {}) => {
    setSaved(null);
    setDraft((d) => ({ id: newBlockId(), title: "", level: level ?? 2, days: [], cue: "", habitId: null, ...(d && !saved ? d : {}), ...span, ...more }));
  };
  const edit = (b: Block) => {
    setSaved(b);
    setDraft({ ...b, days: [...b.days] });
  };
  const drafting = draft !== null;
  useEffect(() => {
    if (drafting && hour === null) editor.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [drafting, hour]);

  /** one «تراجع» at a time: it brings the whole plan back, so an older one must not stay on the screen */
  const say = (message: string, action?: Parameters<typeof toast>[1]) => toast(message, action, "day-plan");
  const undo = (before: Plan) => ({ label: "تراجع", run: () => void change((p) => undoTo(p, before)) });
  const save = ({ take, ...b }: Draft) => {
    const clean: Block = { ...b, title: b.title.trim(), cue: b.cue.trim() };
    const task = take ? picks.find((x) => x.id === take) : null;
    change((p) => {
      const next = putBlock(p, clean, day, newBlockId);
      return task ? linkTo(next, clean.id, { id: task.id, kind: task.kind, title: clean.title, from: task.at }) : next;
    });
    say(saved ? `انحفظ «${clean.title}»` : `«${clean.title}» صار في يومك`);
    closeEditor();
  };
  const remove = (scope: "day" | "always", keepTask = false) => {
    if (!saved) return;
    const before = change((p) => dropBlock(keepTask ? linkTo(p, saved.id, null) : p, saved.id, day, scope));
    say(`انشال «${saved.title}»`, undo(before));
    closeEditor();
  };

  /** What a block's «تم» (or taking it back) makes of its habit on this day; null: nothing to say. */
  const habitAfter = (b: Block, done: boolean) => {
    const habit = b.habitId && day <= today ? allHabits.find((x) => x.id === b.habitId) : null;
    const version = habit ? versionAt({ ...habit, logs: {} }, day) : null;
    if (!habit || !version) return null;
    const had = store.getState().logs[habit.id]?.[day] ?? 0;
    const goal = want(habit, day);
    const next = habitValue({ measure: version.measure, unit: version.unit, goal, had, minutes: lengthOf(b), done, gave: plan.doc.gave[b.id] });
    return { habit, version, goal, had, next };
  };
  /** The block's mark and what it gave its habit, on the plan. */
  const setMark = (p: Plan, id: string, v: 1 | -1 | null, added: number): Plan => {
    const { [id]: _mark, ...rest } = p.doc.marks;
    const { [id]: _gave, ...gave } = p.doc.gave;
    void _mark;
    void _gave;
    return { ...p, doc: { ...p.doc, marks: v ? { ...rest, [id]: v } : rest, gave: added > 0 ? { ...gave, [id]: added } : gave } };
  };
  /** Done / not / back to nothing, told to its habit and its task too. */
  const mark = (b: Block, v: 1 | -1 | null) => {
    const done = v === 1;
    const turned = (marks[b.id] === 1) !== done;
    const link = turned ? (plan.doc.links[b.id] ?? null) : null;
    const h = turned ? habitAfter(b, done) : null;
    const told = h && h.next !== null && h.next !== h.had ? { ...h, next: h.next } : null;
    const before = change((p) => setMark(p, b.id, v, done && told ? told.next - told.had : 0));
    if (told) store.setLog(told.habit.id, day, told.next);
    if (link) void tick(link.id, done);
    // a goal by the week or the month in pages: how much is asked
    const inst = h && h.next === null ? periodGoalsOn(timeline, day).find((i) => i.itemId === h.habit.id) : null;
    if (h && inst) setAsked({ habit: h.habit, version: h.version, inst, block: b.id, had: h.had });
    if (v === null && !told && !link) return;
    try {
      navigator.vibrate?.(done ? [10, 30, 10] : 6);
    } catch {}
    const count = told && done && told.version.measure !== "check" && told.goal ? ` (${fmtNum(told.next)} من ${fmtNum(told.goal)})` : "";
    const places = [told && `عاداتك${count}`, link && (link.kind === "priority" ? "أولوياتك" : "مهامك")].filter(Boolean).join(" و");
    const words = done ? `تم «${b.title}»${places ? `، وانحسب في ${places}` : ""}` : v === -1 ? `ما صار «${b.title}». كمّل باقي يومك` : `رجع «${b.title}» مب مخلص${places ? `، وفي ${places} بعد` : ""}`;
    say(words, {
      label: "تراجع",
      run: () => {
        change((p) => setMark(p, b.id, before.doc.marks[b.id] ?? null, before.doc.gave[b.id] ?? 0));
        if (told) store.setLog(told.habit.id, day, told.had);
        if (link) void tick(link.id, !done);
      },
    });
  };
  /** A thing with no time yet, opened at the next free place of the day (ready to save, or to change first). */
  const place = (x: { title: string; habitId: string | null; at: string | null }, level: Level, more: Partial<Draft>) => {
    const spot = isToday ? hours.suggest(x) : (nextFree(blocks, 960, 30, startMin) ?? nextFree(blocks, startMin, 30, startMin));
    if (!spot) return say("ما بقى وقت فاضي في يومك");
    start(spot, level, { title: x.title.slice(0, PLAN_MAX.title), habitId: x.habitId, ...more });
  };
  /** Every loose task in the next free places of the day. */
  const placeAll = async () => {
    let n = 0;
    for (const x of loose) if (await hours.place(x)) n++;
    say(n === loose.length ? "انحطوا كلهم في ساعاتك. اضغط على أي واحد وغيّر وقته" : n ? `انحط ${n} من ${loose.length}، وما بقى مكان للباقي` : "ما بقى وقت فاضي في يومك");
  };
  const more = (b: Block) => {
    const moved = runOn(blocks, b.id, 10, startMin);
    if (!moved) return say("ما فيه وقت زيادة: اللي بعده لازم يبقى مكانه");
    // only this day changes: a repeating block that moved becomes this day's own
    const before = change((p) => moved.filter((m) => {
      const was = blocks.find((x) => x.id === m.id)!;
      return was.from !== m.from || was.to !== m.to;
    }).reduce((acc, m) => putBlock(acc, { ...m, days: [] }, day, newBlockId), p));
    say("زدنا 10 دقايق، ورتّبنا اللي بعده", undo(before));
  };
  const onward = async (b: Block) => {
    const spot = await carry(b);
    say(spot ? `«${b.title}» انتقل ${isToday ? "لبكرة" : "لليوم"} ${clockText(spot.from)}` : "ما قدرنا ننقله الحين. جرّب مرة ثانية");
  };

  const levelOf = (h: number) => hourLevel(plan.routine, plan.doc, h);
  const gone = (h: number) => into !== null && isToday && hourGone(h, into, startMin);
  const addNext = () => {
    const from = isToday ? Math.ceil((minute + 1) / 5) * 5 : 960;
    const spot = (isToday ? nextFree(blocks, from % 1440, 30, startMin) : null) ?? nearestFree(blocks, from % 1440, 30, startMin) ?? { from: from % 1440, to: (from + 30) % 1440 };
    start(spot);
  };

  const card = draft && (
    <div ref={editor} className="dp-editor-in">
      <BlockEditor draft={draft} saved={saved} blocks={blocks} startMin={startMin} weekStart={profile.weekStart} habits={habits} tasks={picks} auto={day >= today && tasksReady ? plan.routine.auto.out : null} isToday={isToday} ring={day >= today && plan.routine.ring ? { quiet: quietAt(draft.from) } : null} named={draft.habitId || draft.take ? null : habitNamed(draft.title, live)} listed={saved ? (plan.doc.links[saved.id]?.kind ?? null) : null} onChange={setDraft} onSave={save} onDelete={remove} onClose={closeEditor} />
    </div>
  );

  if (hour !== null) {
    return (
      <HourView
        hour={hour}
        level={levelOf(hour)}
        everyDay={Boolean(plan.routine.hours[hour]) && plan.doc.hours[hour] === undefined}
        blocks={blocks}
        marks={marks}
        draft={draft}
        now={now !== null && Math.floor(now / 60) === hour ? now % 60 : null}
        onHour={(h) => {
          closeEditor();
          setHour(h);
        }}
        onBack={closeHour}
        onPaint={(lv, every) => void change((p) => paintHour(p, hour, lv, every))}
        onDraft={(a, z) => {
          const inside = draft ? inHour(draft, hour) : null;
          // a block that runs past this hour keeps its far end unless that end is the one being moved
          const from = draft && inside && a === inside[0] ? draft.from : hour * 60 + a;
          const to = draft && inside && z === inside[1] ? draft.to : (hour * 60 + z) % 1440;
          if (draft) setDraft({ ...draft, from, to });
          else start({ from, to }, levelOf(hour));
        }}
        onBlock={edit}
      >
        {card}
      </HourView>
    );
  }

  const current = now === null ? null : blockAt(blocks, now);
  const next = now === null ? null : nextAfter(blocks, now, startMin);
  const sum = balance(blocks);
  const off = diffDays(day, today);

  return (
    <div className="dp space-y-4">
      <header className="flex items-center justify-between gap-2">
        <button type="button" className="m-icon-btn" aria-label="اليوم اللي قبل" disabled={off <= -PLAN_MAX.back} onClick={() => { closeEditor(); setDay(addDays(day, -1)); }}>
          <Icon name="chevronRight" />
        </button>
        <div className="text-center">
          <h1 className="m-display text-xl">{Math.abs(off) <= 1 ? `نظام ${fmtRelativeDay(day, today)}` : fmtRelativeDay(day, today)}</h1>
          {off === 0 ? <p className="m-hint m-num">{fmtDate(day)}</p> : (
            <button type="button" className="dp-link" onClick={() => { closeEditor(); setDay(today); }}>
              ارجع لليوم
            </button>
          )}
        </div>
        <button type="button" className="m-icon-btn" aria-label="اليوم اللي بعد" disabled={off >= PLAN_MAX.ahead} onClick={() => { closeEditor(); setDay(addDays(day, 1)); }}>
          <Icon name="chevronLeft" />
        </button>
      </header>

      <DayDial
        blocks={blocks}
        doc={doc}
        routine={plan.routine}
        now={now}
        gone={gone}
        pray={pray}
        draft={draft}
        onHour={(h) => {
          closeEditor();
          setHour(h);
        }}
        onSpan={(from, to) => start({ from, to }, levelOf(from / 60))}
      >
        <Centre now={now} current={current} next={next} into={into} startMin={startMin} blocks={blocks} />
      </DayDial>
      <ul className="dp-pray m-num" aria-label="أوقات الصلاة على الساعة">
        {([["الفجر", pray.fajr], ["الظهر", pray.dhuhr], ["المغرب", pray.maghrib]] as const).map(([n, m]) => m !== null && (
          <li key={n}>
            {n} <b>{clockText(m)}</b>
          </li>
        ))}
      </ul>

      {card}

      {!draft && loaded && (
        <>
          {blocks.length === 0 ? (
            <section className="m-card space-y-3 p-4 text-center">
              <p className="font-semibold">اضغط على أي ساعة وتنفتح لك دقايقها</p>
              <p className="m-hint">أو اضغط مطوّل على ساعة واسحب، تاخذ كم ساعة مع بعض. ومب لازم تعبّي كل اليوم.</p>
              <div className="m-btn-pair flex gap-2">
                <button type="button" className="m-btn m-btn-primary flex-1" onClick={addNext}>
                  <Icon name="plus" /> أضف أول شي
                </button>
                <button type="button" className="m-btn m-btn-ghost flex-1" onClick={() => setReady(true)}>
                  يوم جاهز
                </button>
              </div>
            </section>
          ) : (
            <div className="m-btn-pair flex gap-2">
              <button type="button" className="m-btn m-btn-primary flex-1" onClick={addNext}>
                <Icon name="plus" /> أضف
              </button>
              <button type="button" className="m-btn m-btn-ghost flex-1" onClick={() => setReady(true)}>
                يوم جاهز
              </button>
            </div>
          )}
          {isToday && <Now current={current && !marks[current.id] && !isSleep(current) ? current : null} next={next} now={minute} startMin={startMin} blocks={blocks} habits={habits}
            onMark={mark} onMore={more}
            onStart={(h, len) => {
              const b: Block = { id: newBlockId(), title: h.name.slice(0, PLAN_MAX.title), from: minute, to: (minute + len) % 1440, level: 2, days: [], cue: "", habitId: h.id };
              const before = change((p) => putBlock(p, b, day, newBlockId));
              say(`بدأت «${h.name}»`, undo(before));
            }} />}
          {day >= today && habits.length + picks.length > 0 && (
            <section className="m-card space-y-3 p-4" aria-label="ما لها وقت">
              <div>
                <p className="font-semibold">ما لها وقت في يومك</p>
                <p className="m-hint">اضغط على أي وحدة وحطها في ساعاتك.</p>
              </div>
              {habits.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-semibold">عاداتك</p>
                  <div className="flex flex-wrap gap-2">
                    {habits.map((h) => (
                      <button key={h.id} type="button" className="dp-chip dp-chip-wrap" onClick={() => place({ title: h.name, habitId: h.id, at: null }, 2, { days: h.days, take: undefined, list: undefined })}>
                        <Icon name="repeat" size={14} />
                        {h.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {picks.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">أولوياتك ومهامك</p>
                    {loose.length > 1 && (
                      <button type="button" className="dp-link shrink-0" onClick={() => void placeAll()}>
                        رتّبها كلها
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {picks.map((x, i) => (
                      <button key={x.id} type="button" className="dp-chip dp-chip-wrap" onClick={() => place(loose[i], x.kind === "priority" ? 1 : 2, { days: [], take: x.id, list: x.kind })}>
                        <Icon name={x.kind === "priority" ? "sparkle" : "check"} size={14} />
                        {x.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
          {blocks.length > 0 && <Balance sum={sum} />}
          <Tips key={day} tips={blocks.length ? tipsFor(blocks, levelOf) : []} />
          {blocks.length > 0 && <List blocks={blocks} marks={marks} startMin={startMin} into={into} canMark={day <= today} onEdit={edit} onMark={mark} onGap={(from, to) => start({ from: from % 1440, to: to % 1440 })} />}
          {blocks.length > 0 && into !== null && <Review blocks={blocks} doc={doc} startMin={startMin} into={into} past={!isToday} onCarry={off >= -1 ? onward : null} />}
          <RingButton on={plan.routine.ring} quiet={quietText} onToggle={() => void change((p) => ({ ...p, routine: { ...p.routine, ring: !p.routine.ring } }))} />
          {tasksReady && (
            <button type="button" className="m-btn m-btn-quiet w-full" onClick={() => setLinking(true)}>
              <Icon name="link" size={18} /> الربط بالمهام والأولويات والعادات
            </button>
          )}
        </>
      )}

      {asked && (
        <LogSheet
          open
          onClose={() => setAsked(null)}
          habit={asked.habit}
          version={asked.version}
          inst={asked.inst}
          date={day}
          dayValue={state.logs[asked.habit.id]?.[day] ?? 0}
          commit={(value) => {
            store.setLog(asked.habit.id, day, value);
            change((p) => setMark(p, asked.block, 1, value - asked.had));
          }}
        />
      )}
      <Sheet open={linking} onClose={() => setLinking(false)} title="الربط">
        <Links auto={plan.routine.auto} onToggle={(k) => void change((p) => ({ ...p, routine: { ...p.routine, auto: { ...p.routine.auto, [k]: !p.routine.auto[k] } } }))} />
      </Sheet>
      <Sheet open={ready} onClose={() => setReady(false)} title="يوم جاهز">
        <Ready
          day={day}
          onPick={(tp, always) => {
            const p0 = { fajr: pray.fajr ?? 290, dhuhr: pray.dhuhr ?? 710, maghrib: pray.maghrib ?? 1060 };
            let added = 0;
            const before = change((p) => {
              let acc = p;
              for (const d of templateBlocks(tp.id, p0)) {
                if (blocks.some((b) => clashes(b, d))) continue;
                // what is over by now does not come into today
                const over = isToday && appDayMinute(d.from, startMin) + lengthOf(d) <= appDayMinute(minute, startMin);
                if (over && !always) continue;
                added++;
                const id = newBlockId();
                acc = putBlock(acc, { ...d, id, habitId: null, list: null, days: always ? tp.days : [] }, day, newBlockId);
                if (over) acc = dropBlock(acc, id, day, "day");
              }
              return acc;
            });
            setReady(false);
            say(added ? "انحط اليوم الجاهز. اضغط على أي شي وغيّره" : "ما بقى مكان فاضي له في يومك", added ? undo(before) : undefined);
          }}
        />
      </Sheet>
    </div>
  );
}

// ───────────────────────────── the clock's centre, and «الحين» ─────────────────────────────

function Centre({ now, current, next, into, startMin, blocks }: { now: number | null; current: Block | null; next: Block | null; into: number | null; startMin: number; blocks: Block[] }) {
  if (now === null || into === null) {
    const b = balance(blocks);
    return (
      <>
        <strong className="dp-big m-num">{b.used ? durationText(b.used) : "24 ساعة"}</strong>
        <span className="m-hint">{b.used ? "مجدولة" : "كلها لك"}</span>
      </>
    );
  }
  const left = current ? appDayMinute(current.from, startMin) + lengthOf(current) - into : next ? appDayMinute(next.from, startMin) - into : null;
  return (
    <>
      <strong className="dp-big m-num">{clockText(now)}</strong>
      <span className="dp-what">{current ? current.title : "فاضي الحين"}</span>
      {left !== null && left > 0 && (
        <span className="m-hint m-num">
          {current ? "باقي" : "لين الجاي"} {durationText(left)}
        </span>
      )}
    </>
  );
}

function Now({ current, next, now, startMin, blocks, habits, onMark, onMore, onStart }: {
  current: Block | null; next: Block | null; now: number; startMin: number; blocks: Block[]; habits: HabitPick[];
  onMark: (b: Block, v: 1 | -1) => void; onMore: (b: Block) => void; onStart: (h: HabitPick, len: number) => void;
}) {
  const into = appDayMinute(now, startMin);
  if (current) {
    const s = appDayMinute(current.from, startMin);
    const share = Math.min(1, (into - s) / lengthOf(current));
    return (
      <section className="m-card dp-now-card" data-level={current.level} aria-label="الحين">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="m-eyebrow">الحين</p>
            <p className="truncate text-lg font-bold">{current.title}</p>
            {current.cue && <p className="m-hint">{current.cue}</p>}
          </div>
          <span className="m-num shrink-0 text-sm font-semibold">لين {clockText(current.to)}</span>
        </div>
        <div className="dp-bar" role="progressbar" aria-valuenow={Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="كم مضى من وقته">
          <span style={{ width: `${share * 100}%` }} />
        </div>
        <div className="m-btn-pair flex gap-2">
          <button type="button" className="m-btn m-btn-primary flex-1" onClick={() => onMark(current, 1)}>
            <Icon name="check" /> خلصت
          </button>
          <button type="button" className="m-btn m-btn-ghost" onClick={() => onMore(current)}>
            زيد 10 د
          </button>
          {!isPrayer(current) && (
            <button type="button" className="m-btn m-btn-quiet" onClick={() => onMark(current, -1)}>
              ما قدرت
            </button>
          )}
        </div>
      </section>
    );
  }
  if (blockAt(blocks, now) || !habits.length) return null;
  const room = next ? appDayMinute(next.from, startMin) - into : 60;
  if (room < 10) return null;
  const len = Math.min(15, room);
  return (
    <section className="m-card space-y-3 p-4" aria-label="وقت فاضي">
      <p className="font-semibold">
        <Icon name="bolt" size={18} className="m-ico" />
        {next ? `فاضي ${durationText(room)} قبل «${next.title}»` : "وقتك فاضي الحين"}
      </p>
      <p className="m-hint">ابدأ وحدة من عاداتك الحين، {durationText(len)} بس:</p>
      <div className="flex flex-wrap gap-2">
        {habits.slice(0, 3).map((h) => (
          <button key={h.id} type="button" className="dp-chip" onClick={() => onStart(h, len)}>
            <Icon name="play" size={14} />
            {h.name}
          </button>
        ))}
      </div>
    </section>
  );
}

// ───────────────────────────── one hour ─────────────────────────────

function HourView({ hour, level, everyDay, blocks, marks, draft, now, onHour, onBack, onPaint, onDraft, onBlock, children }: {
  hour: number; level: Level | null; everyDay: boolean; blocks: Block[]; marks: Record<string, 1 | -1>; draft: Block | null; now: number | null;
  onHour: (h: number) => void; onBack: () => void; onPaint: (lv: Level | null, every: boolean) => void; onDraft: (a: number, z: number) => void; onBlock: (b: Block) => void; children: React.ReactNode;
}) {
  const [every, setEvery] = useState(everyDay);
  const inside = blocks.filter((b) => inHour(b, hour));
  const d = draft ? inHour(draft, hour) : null;
  const taken = inside.reduce((s, b) => {
    const p = inHour(b, hour)!;
    return s + p[1] - p[0];
  }, 0);
  // it grows out of its own place on the day's clock
  const [ox, oy] = at(147, dayDeg(hour * 60 + 30));
  return (
    <div className="dp space-y-4">
      <header className="flex items-center justify-between gap-2">
        <button type="button" className="m-icon-btn" aria-label={`الساعة ${hourText((hour + 23) % 24)}`} onClick={() => onHour((hour + 23) % 24)}>
          <Icon name="chevronRight" />
        </button>
        <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={onBack}>
          <Icon name="clock" size={18} /> ارجع للـ24 ساعة
        </button>
        <button type="button" className="m-icon-btn" aria-label={`الساعة ${hourText((hour + 1) % 24)}`} onClick={() => onHour((hour + 1) % 24)}>
          <Icon name="chevronLeft" />
        </button>
      </header>
      <div key={hour} className="dp-open" style={{ transformOrigin: `${ox / 4}% ${oy / 4}%` }}>
        <HourDial hour={hour} blocks={blocks} marks={marks} draft={d && draft ? { a: d[0], z: d[1], level: draft.level, id: draft.id } : null} now={now} onDraft={onDraft} onBlock={onBlock}>
          <span className="m-hint">الساعة</span>
          <strong className="dp-big m-num">{hourText(hour)}</strong>
          <span className="m-hint m-num">{d ? `${d[0]} ← ${d[1]}` : taken ? `باقي ${durationText(60 - taken) || "شي"}` : "60 دقيقة فاضية"}</span>
        </HourDial>
      </div>
      {children ?? (
        <>
          <p className="m-hint text-center">{taken >= 60 ? "الساعة مليانة. اضغط على أي شي وعدّله." : "اسحب على الدقايق، أو اضغط على أي دقيقة"}</p>
          <section className="m-card space-y-3 p-4" aria-label="أهمية الساعة">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold">أهمية هالساعة</p>
              <button type="button" className="dp-chip" aria-pressed={every} onClick={() => {
                const v = !every;
                setEvery(v);
                if (level) onPaint(level, v);
              }}>
                <Icon name="repeat" size={14} />
                كل يوم
              </button>
            </div>
            <div className="dp-levels" role="radiogroup" aria-label="لون الساعة">
              {LEVELS.map((l) => (
                <button key={l.id} type="button" role="radio" aria-checked={level === l.id} data-level={l.id} onClick={() => onPaint(level === l.id ? null : l.id, every)}>
                  <i aria-hidden="true" />
                  {l.name}
                </button>
              ))}
            </div>
            <p className="m-hint">{level ? LEVELS[level - 1].hint : "لوّن ساعاتك القوية بالأحمر، وحط فيها أهم شي."}</p>
          </section>
          {inside.length > 0 && (
            <ul className="m-card m-rows">
              {inside.map((b) => (
                <li key={b.id}>
                  <button type="button" className="m-row w-full text-start" onClick={() => onBlock(b)}>
                    <span className="dp-dot" data-level={isSleep(b) ? "sleep" : b.level} />
                    <span className="min-w-0 flex-1 truncate">{b.title}</span>
                    <span className="m-hint m-num">
                      {clockText(b.from)} – {clockText(b.to)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

// ───────────────────────────── where the day goes, and the tips ─────────────────────────────

function Balance({ sum }: { sum: ReturnType<typeof balance> }) {
  const parts = [
    { k: "1", n: "الأهم", v: sum[1] },
    { k: "2", n: "مهم", v: sum[2] },
    { k: "3", n: "خفيف", v: sum[3] },
    { k: "sleep", n: "نوم", v: sum.sleep },
    { k: "free", n: "فاضي", v: sum.free },
  ].filter((p) => p.v > 0);
  return (
    <section className="m-card space-y-3 p-4" aria-label="وين يروح يومك">
      <p className="font-semibold">وين يروح يومك؟</p>
      <div className="dp-stack" aria-hidden="true">
        {parts.map((p) => (
          <span key={p.k} data-level={p.k} style={{ flexGrow: p.v }} />
        ))}
      </div>
      <ul className="dp-legend">
        {parts.map((p) => (
          <li key={p.k}>
            <span className="dp-dot" data-level={p.k} />
            <span>{p.n}</span>
            <b className="m-num">{shortDuration(p.v)}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Tips({ tips }: { tips: ReturnType<typeof tipsFor> }) {
  const [k, setK] = useState(0);
  const [why, setWhy] = useState(false);
  if (!tips.length) return null;
  const tip = tips[k % tips.length];
  return (
    <section className="m-card dp-tip" aria-label="نصيحة ليومك">
      <Icon name="sparkle" size={22} className="shrink-0" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold leading-relaxed">{tip.text}</p>
        {why && (
          <p className="m-hint leading-relaxed">
            {tip.why} {tip.source ? <span className="block">المصدر: {tip.source}</span> : <span className="block">نصيحة عملية، مب دراسة.</span>}
          </p>
        )}
        <div className="flex gap-4">
          <button type="button" className="dp-link" aria-expanded={why} onClick={() => setWhy(!why)}>
            {why ? "تمام" : "ليش؟"}
          </button>
          {tips.length > 1 && (
            <button type="button" className="dp-link" onClick={() => { setWhy(false); setK(k + 1); }}>
              غيرها
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

// ───────────────────────────── the day as a list, and «محاسبة اليوم» ─────────────────────────────

function List({ blocks, marks, startMin, into, canMark, onEdit, onMark, onGap }: {
  blocks: Block[]; marks: Record<string, 1 | -1>; startMin: number; into: number | null; canMark: boolean;
  onEdit: (b: Block) => void; onMark: (b: Block, v: 1 | null) => void; onGap: (from: number, to: number) => void;
}) {
  const rows = [
    ...blocks.map((b) => ({ at: appDayMinute(b.from, startMin), b, gap: null as [number, number] | null })),
    ...freeSlots(blocks, startMin).filter(([s, e]) => e - s >= 20 && (into === null || e > into)).map((g) => ({ at: g[0], b: null as Block | null, gap: g })),
  ].sort((a, b) => a.at - b.at);
  return (
    <section className="m-card overflow-hidden" aria-label="جدول اليوم">
      <p className="px-4 pb-1 pt-4 font-semibold">جدول اليوم</p>
      <ul className="dp-list">
        {rows.map(({ b, gap }) =>
          b ? (
            <li key={b.id} data-level={isSleep(b) ? "sleep" : b.level} data-mark={marks[b.id]}>
              <button type="button" className="dp-row" onClick={() => onEdit(b)}>
                <span className="dp-when m-num">
                  {clockText(b.from)}
                  <small>{shortDuration(lengthOf(b))}</small>
                </span>
                <span className="dp-line" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="dp-title">{b.title}</span>
                  {(b.cue || b.list || b.habitId || isRepeating(b)) && (
                    <span className="m-hint block truncate">
                      {isRepeating(b) && <Icon name="repeat" size={13} className="m-ico" />}
                      {[b.list === "priority" ? "أولوية" : b.list === "task" ? "مهمة" : null, b.habitId ? "عادة" : null, b.cue].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </span>
              </button>
              {canMark && !isSleep(b) && (
                <button type="button" className="dp-check" aria-pressed={marks[b.id] === 1} aria-label={`${b.title}: تم`} onClick={() => onMark(b, marks[b.id] === 1 ? null : 1)}>
                  <Icon name="check" size={18} strokeWidth={3} />
                </button>
              )}
            </li>
          ) : (
            <li key={`g${gap![0]}`} className="dp-gap">
              <button type="button" onClick={() => onGap(gap![0], Math.min(gap![1], gap![0] + 60))}>
                <Icon name="plus" size={14} className="m-ico" />
                فاضي {durationText(gap![1] - gap![0])}
              </button>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

function Review({ blocks, doc, startMin, into, past, onCarry }: { blocks: Block[]; doc: DayDoc; startMin: number; into: number; past: boolean; onCarry: ((b: Block) => void) | null }) {
  const r = review(blocks, doc, startMin, past ? null : into);
  if (!r.came) return null;
  const share = r.share ?? 0;
  return (
    <section className="m-card space-y-3 p-4" aria-label="محاسبة اليوم">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-semibold">محاسبة اليوم</p>
          <p className="m-hint m-num">
            {r.done} من {r.came} صاروا{r.top > 0 && ` · ${durationText(r.top)} على الأهم`}
          </p>
        </div>
        <span className="m-num text-2xl font-bold">{fmtPct(share)}</span>
      </div>
      <div className="dp-bar">
        <span style={{ width: `${share * 100}%` }} />
      </div>
      {onCarry && r.left.length > 0 && (
        <ul className="space-y-2">
          {r.left.map((b) => (
            <li key={b.id} className="flex items-center gap-2">
              <span className="dp-dot" data-level={b.level} />
              <span className="min-w-0 flex-1 truncate">{b.title}</span>
              <button type="button" className="dp-chip" onClick={() => onCarry(b)}>
                {past ? "انقله لليوم" : "انقله لبكرة"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ───────────────────────────── «الربط» ─────────────────────────────

function Links({ auto, onToggle }: { auto: Plan["routine"]["auto"]; onToggle: (k: "out" | "in") => void }) {
  const rows = [
    { k: "out" as const, name: "من الساعات للقوائم", hint: "الأحمر يطلع في أولوياتك، والأصفر في مهامك. وتقدر تغيّرها لكل شي وأنت تكتبه." },
    { k: "in" as const, name: "من القوائم للساعات", hint: "المهمة أو الأولوية الجديدة تنحط في وقتها، أو في أقرب وقت فاضي." },
  ];
  return (
    <div className="space-y-4">
      {rows.map((r) => (
        <div key={r.k} className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-semibold">{r.name}</p>
            <p className="m-hint">{r.hint}</p>
          </div>
          <button type="button" role="switch" aria-checked={auto[r.k]} aria-label={r.name} className="m-switch" onClick={() => onToggle(r.k)} />
        </div>
      ))}
      <p className="m-soft p-3 text-sm">«تم» مشتركة دايمًا: تقولها في الساعات أو في المهام أو في العادة، وتنحسب في الباقي.</p>
    </div>
  );
}

// ───────────────────────────── «يوم جاهز» ─────────────────────────────

function Ready({ day, onPick }: { day: ISODate; onPick: (tp: Template, always: boolean) => void }) {
  const [id, setId] = useState<Template["id"]>(TEMPLATES.find((x) => x.days.includes(weekday(day)))?.id ?? "school");
  const tp = TEMPLATES.find((x) => x.id === id)!;
  return (
    <div className="space-y-4">
      <div className="space-y-2" role="radiogroup" aria-label="الأيام الجاهزة">
        {TEMPLATES.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={id === x.id} className="m-option w-full p-4 text-start" onClick={() => setId(x.id)}>
            <span className="block font-bold">{x.name}</span>
            <span className="m-hint">{x.hint}</span>
          </button>
        ))}
      </div>
      <p className="m-hint">ينبني حول أوقات صلاتك، وينحط في الفاضي بس: اللي سويته يبقى مكانه.</p>
      <div className="m-btn-pair flex gap-2">
        <button type="button" className="m-btn m-btn-primary flex-1" onClick={() => onPick(tp, false)}>
          هاليوم بس
        </button>
        <button type="button" className="m-btn m-btn-ghost flex-1" onClick={() => onPick(tp, true)}>
          {tp.id === "off" ? "كل جمعة وسبت" : "من الأحد للخميس"}
        </button>
      </div>
    </div>
  );
}
