"use client";

import Link from "next/link";
import { useState } from "react";
import { doneByEmergency, versionAt, type ISODate, type Instance } from "@/lib/mahdi/engine";
import { fmtNum, t } from "@/lib/mahdi/i18n";
import { habitColorHex } from "@config/mahdi";
import { describeGoal, habitTint, quantity } from "@/lib/mahdi/client/derive";
import type { Habit, Project } from "@/lib/mahdi/types";
import { clockText } from "@/lib/mahdi/day-plan";
import AlertBell from "./AlertBell";
import { useHabitBlock } from "./day-plan/useDayPlan";
import Icon from "./Icon";
import LogSheet from "./LogSheet";
import ProgressRing from "./ProgressRing";
import { useMahdi } from "./Provider";
import { bySort } from "@/lib/mahdi/client/derive";
import Tick, { shapeFor, useTickPref } from "./home/Tick";
import { useMonthsLink } from "./months/useMonthsLink";

/**
 * One habit on a day. The round button logs in one tap (done ↔ not done, or +1); amounts open a number pad.
 * The ring shows the goal's progress (the day's, or the week's / month's for "X per week" habits).
 */
export default function HabitRow({ habit, inst, date, project }: { habit: Habit; inst: Instance; date: ISODate; project?: Project }) {
  const { store, state, toast } = useMahdi();
  const [pref] = useTickPref();
  const shape = shapeFor(pref, habit.projectId, state.snap.projects.filter((p) => !p.archivedAt).sort(bySort));
  const [open, setOpen] = useState(false);
  const [bump, setBump] = useState(0);
  // «الرابط»: a habit made from a deed of Rajab opens that deed
  const months = useMonthsLink(habit.id);
  // «نظام اليوم»: its time in today's hours
  const placed = useHabitBlock(habit.id);
  const v = versionAt({ ...habit, logs: {} }, date);
  const own = state.snap.habits.some((h) => h.id === habit.id);
  if (!v) return null;

  const dayValue = state.logs[habit.id]?.[date] ?? 0;
  const done = inst.progress >= 1;
  const todayDone = v.measure === "check" && dayValue >= 1;
  // «طوارئ»: a day lowered to the emergency goal wears the emergency colour (a full day keeps the habit's own)
  const color = inst.emergency ? "var(--m-emergency)" : habitColorHex(habit.color) ?? `var(--p-${project?.color ?? "gold"})`;
  const weekly = inst.kind !== "day";
  const periodLabel = inst.kind === "week" ? t.home.thisWeek : inst.kind === "month" ? t.home.thisMonth : "";

  const commit = (value: number) => {
    const prev = store.setLog(habit.id, date, value);
    try {
      navigator.vibrate?.(8);
    } catch {}
    toast(t.habit.logged(habit.name), { label: t.habit.undo, run: () => store.setLog(habit.id, date, prev) }, habit.id);
  };

  const tap = () => {
    if (v.measure === "check") commit(dayValue >= 1 ? 0 : 1);
    else if (v.measure === "count") {
      commit(dayValue + 1);
      setBump((b) => b + 1);
    } else setOpen(true);
  };

  const progressText =
    v.measure === "check" && !weekly
      ? done
        ? t.home.done
        : describeGoal(v, state.snap.profile.weekStart)
      : `${fmtNum(inst.value)} / ${v.measure === "check" ? t.units.days(inst.target) : quantity(v, inst.target)}${periodLabel ? ` · ${periodLabel}` : ""}`;

  const tapLabel =
    v.measure === "check"
      ? todayDone
        ? t.habit.markUndone(habit.name)
        : t.habit.markDone(habit.name)
      : v.measure === "count"
        ? `${t.habit.plusOne}: ${habit.name}`
        : `${t.habit.addAmount}: ${habit.name}`;

  return (
    <li className={`p-${project?.color ?? "gold"} flex items-center gap-3 py-2.5`} style={habitTint(habit)} data-emergency={inst.emergency ? "1" : undefined}>
      <button type="button" onClick={tap} className="m-tap" data-done={done || todayDone} aria-label={tapLabel} aria-pressed={v.measure === "check" ? todayDone : undefined}>
        <ProgressRing value={inst.progress} size={52} stroke={4} color={color}>
          {done || todayDone ? (
            <span className="m-tap-check grid size-9 place-items-center" style={{ "--pc": color } as React.CSSProperties}>
              <Tick shape={shape} size={34} />
            </span>
          ) : v.measure === "check" ? (
            <span className="block size-9 rounded-full border-2" style={{ borderColor: "var(--m-line)" }} />
          ) : (
            <span className="grid size-9 place-items-center rounded-full" style={{ background: "var(--m-surface-2)", color: "var(--m-ink)" }}>
              <Icon name="plus" size={18} strokeWidth={2.2} />
            </span>
          )}
        </ProgressRing>
      </button>

      <button type="button" className="min-w-0 flex-1 text-start" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="flex items-center gap-1.5">
          {habit.icon && <span aria-hidden="true">{habit.icon}</span>}
          <span className={`truncate font-semibold ${done ? "opacity-80" : ""}`}>{habit.name}</span>
        </span>
        <span key={bump} className={`m-num block truncate text-sm m-muted ${bump ? "m-bump" : ""}`}>
          {progressText}
          {placed && date === state.today && (
            <>
              {" · "}
              <Icon name="clock" size={13} className="m-ico" />
              {clockText(placed.from)}
            </>
          )}
        </span>
        {inst.emergency && (
          <span className="m-emergency-chip mt-1">
            <Icon name="shield" size={13} /> {doneByEmergency(inst) ? "تمّت بالطوارئ" : "طوارئ"}
            <span className="m-num">({fmtNum(inst.target)} بدل {fmtNum(inst.fullTarget ?? inst.target)})</span>
          </span>
        )}
        {inst.over > 0 && (
          <span className="m-chip m-chip-success mt-1" title={t.habit.overachieved}>
            <Icon name="sparkle" size={14} /> {t.habit.overachieved}
            <span className="m-num">(+{fmtNum(inst.over)})</span>
          </span>
        )}
      </button>

      {/* «اجعله تنبيهًا»: the habit's own reminder time (one of the person's own habits; a challenge's or a group's is not theirs to change) */}
      {own && (
        <AlertBell
          name={habit.name}
          time={habit.reminderTime ? habit.reminderTime.slice(0, 5) : null}
          hint={t.alert.habitHint}
          onSave={async (time) => {
            await store.mutate(`/api/mahdi/habits/${habit.id}`, "PATCH", { reminderTime: time });
          }}
        />
      )}

      {months && (
        <Link href={months.href} className="m-icon-btn shrink-0" aria-label={`افتح في أعمال رجب: ${habit.name}`} title="افتح في أعمال رجب">
          <Icon name="moon" size={18} />
        </Link>
      )}

      <LogSheet open={open} onClose={() => setOpen(false)} habit={habit} version={v} inst={inst} date={date} commit={commit} dayValue={dayValue} />
    </li>
  );
}
