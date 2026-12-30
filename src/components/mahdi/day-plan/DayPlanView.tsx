"use client";

// «نظام اليوم» (the owner, 30 December 2026): the 24 hours as a clock; an hour opens into its 60 minutes; nothing has to be filled.
// Under the clock: what is on now (done, ten minutes more, or not), where the day goes, one tip with the study behind it, the day
// as a list with its gaps, and what was kept at the end of it.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  balance, blockAt, clashes, clockText, dropBlock, durationText, freeSlots, hourLevel, hourText, inHour, isPrayer, isRepeating, isSleep, lengthOf, LEVELS, nearestFree, nextAfter, paintHour, PLAN_MAX, putBlock, review, runOn, shortDuration, templateBlocks,
  TEMPLATES, tipsFor, type Block, type DayDoc, type Level, type Plan, type Template,
} from "@/lib/mahdi/day-plan";
import { addDays, appDayMinute, dayGoals, diffDays, versionAt, weekday, type ISODate } from "@/lib/mahdi/engine";
import { fmtDate, fmtPct, fmtRelativeDay } from "@/lib/mahdi/i18n";
import Icon from "../Icon";
import { useMahdi } from "../Provider";
import Sheet from "../Sheet";
import { useBackClose } from "../useBackClose";
import BlockEditor, { type HabitPick } from "./BlockEditor";
import DayDial from "./DayDial";
import HourDial from "./HourDial";
import { at, dayDeg } from "./geometry";
import { newBlockId, useDayPlan } from "./useDayPlan";
import { useNowMinute } from "./useNowMinute";
import "./day-plan.css";

export default function DayPlanView() {
  const { state, store, toast, timeline, allHabits } = useMahdi();
  const { today } = state;
  const { profile } = state.snap;
  const [day, setDay] = useState<ISODate>(today);
  const { plan, blocks, startMin, pray, loaded, change, carry } = useDayPlan(day);
  const [hour, setHour] = useState<number | null>(null);
  const [draft, setDraft] = useState<Block | null>(null);
  const [saved, setSaved] = useState<Block | null>(null);
  const [ready, setReady] = useState(false);
  const editor = useRef<HTMLDivElement>(null);
  const minute = useNowMinute(profile.timeZone);
  const isToday = day === today;
  const now = isToday ? minute : null;
  /** minutes into this day (null: a day to come; the whole day for one that passed) */
  const into = isToday ? appDayMinute(minute, startMin) : day < today ? startMin + 1440 : null;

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
    return allHabits.filter((h) => !placed.has(h.id) && (due ? due.has(h.id) : true)).slice(0, 12).map((h) => ({ id: h.id, name: h.name }));
  }, [allHabits, timeline, day, today, blocks]);

  const start = (span: { from: number; to: number }, level: Level | null = null, more: Partial<Block> = {}) => {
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

  const undo = (before: Plan) => ({ label: "تراجع", run: () => void change(() => before) });
  const save = (b: Block) => {
    const clean = { ...b, title: b.title.trim(), cue: b.cue.trim() };
    change((p) => putBlock(p, clean, day, newBlockId));
    toast(saved ? `انحفظ «${clean.title}»` : `«${clean.title}» صار في يومك`);
    closeEditor();
  };
  const remove = (scope: "day" | "always") => {
    if (!saved) return;
    const before = change((p) => dropBlock(p, saved.id, day, scope));
    toast(`انشال «${saved.title}»`, undo(before));
    closeEditor();
  };

  /** Done / not / back to nothing; done ticks its habit too (a yes-no habit, or minutes added to a habit counted in minutes). */
  const mark = (b: Block, v: 1 | -1 | null) => {
    const before = change((p) => {
      const { [b.id]: _was, ...marks } = p.doc.marks;
      void _was;
      return { ...p, doc: { ...p.doc, marks: v ? { ...marks, [b.id]: v } : marks } };
    });
    const h = v === 1 && b.habitId && day <= today ? allHabits.find((x) => x.id === b.habitId) : null;
    const ver = h ? versionAt({ ...h, logs: {} }, day) : null;
    let back: (() => void) | null = null;
    if (h && ver) {
      const had = state.logs[h.id]?.[day] ?? 0;
      const next = ver.measure === "check" ? 1 : /دقيق|دقاي/.test(ver.unit) ? had + lengthOf(b) : null;
      if (next !== null && next !== had) {
        const prev = store.setLog(h.id, day, next);
        back = () => store.setLog(h.id, day, prev);
      }
    }
    if (v === null) return;
    try {
      navigator.vibrate?.(v === 1 ? [10, 30, 10] : 6);
    } catch {}
    toast(v === 1 ? (back ? `تم «${b.title}»، وانحسبت عادتك` : `تم «${b.title}»`) : `ما صار «${b.title}». كمّل باقي يومك`, {
      label: "تراجع",
      run: () => {
        change(() => before);
        back?.();
      },
    });
  };
  const more = (b: Block) => {
    const moved = runOn(blocks, b.id, 10, startMin);
    if (!moved) return toast("ما فيه وقت زيادة: اللي بعده لازم يبقى مكانه");
    // only this day changes: a repeating block that moved becomes this day's own
    const before = change((p) => moved.filter((m) => {
      const was = blocks.find((x) => x.id === m.id)!;
      return was.from !== m.from || was.to !== m.to;
    }).reduce((acc, m) => putBlock(acc, { ...m, days: [] }, day, newBlockId), p));
    toast("زدنا 10 دقايق، ورتّبنا اللي بعده", undo(before));
  };
  const onward = async (b: Block) => {
    const spot = await carry(b);
    toast(spot ? `«${b.title}» انتقل ${isToday ? "لبكرة" : "لليوم"} ${clockText(spot.from)}` : "ما قدرنا ننقله الحين. جرّب مرة ثانية");
  };

  const levelOf = (h: number) => hourLevel(plan.routine, plan.doc, h);
  const gone = (h: number) => into !== null && isToday && appDayMinute(h * 60, startMin) + 60 <= into;
  const addNext = () => {
    const from = isToday ? Math.ceil((minute + 1) / 5) * 5 : 960;
    const spot = nearestFree(blocks, from % 1440, 30, startMin) ?? { from: from % 1440, to: (from + 30) % 1440 };
    start(spot);
  };

  const card = draft && (
    <div ref={editor} className="dp-editor-in">
      <BlockEditor draft={draft} saved={saved} blocks={blocks} startMin={startMin} weekStart={profile.weekStart} habits={habits} onChange={setDraft} onSave={save} onDelete={remove} onClose={closeEditor} />
    </div>
  );

  if (hour !== null) {
    return (
      <HourView
        hour={hour}
        level={levelOf(hour)}
        everyDay={Boolean(plan.routine.hours[hour]) && plan.doc.hours[hour] === undefined}
        blocks={blocks}
        marks={plan.doc.marks}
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
        doc={plan.doc}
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
          {isToday && <Now current={current && !plan.doc.marks[current.id] && !isSleep(current) ? current : null} next={next} now={minute} startMin={startMin} blocks={blocks} habits={habits}
            onMark={mark} onMore={more}
            onStart={(h, len) => {
              const b: Block = { id: newBlockId(), title: h.name.slice(0, PLAN_MAX.title), from: minute, to: (minute + len) % 1440, level: 2, days: [], cue: "", habitId: h.id };
              const before = change((p) => putBlock(p, b, day, newBlockId));
              toast(`بدأت «${h.name}»`, undo(before));
            }} />}
          {blocks.length > 0 && <Balance sum={sum} />}
          <Tips key={day} tips={blocks.length ? tipsFor(blocks, levelOf) : []} />
          {blocks.length > 0 && <List blocks={blocks} marks={plan.doc.marks} startMin={startMin} into={into} canMark={day <= today} onEdit={edit} onMark={mark} onGap={(from, to) => start({ from: from % 1440, to: to % 1440 })} />}
          {blocks.length > 0 && into !== null && <Review blocks={blocks} doc={plan.doc} startMin={startMin} into={into} past={!isToday} onCarry={off >= -1 ? onward : null} />}
        </>
      )}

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
                acc = putBlock(acc, { ...d, id, habitId: null, days: always ? tp.days : [] }, day, newBlockId);
                if (over) acc = dropBlock(acc, id, day, "day");
              }
              return acc;
            });
            setReady(false);
            toast(added ? "انحط اليوم الجاهز. اضغط على أي شي وغيّره" : "ما بقى مكان فاضي له في يومك", added ? undo(before) : undefined);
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
                  {(b.cue || isRepeating(b)) && (
                    <span className="m-hint block truncate">
                      {isRepeating(b) && <Icon name="repeat" size={13} className="m-ico" />}
                      {b.cue}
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
