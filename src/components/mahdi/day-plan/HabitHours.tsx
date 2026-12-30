"use client";

// A habit's place in «نظام اليوم», from the habit itself: its time today, or the way to give it one (every day, or today only).

import { useState } from "react";
import { clockText, dropBlock, isRepeating, nextFree, PLAN_MAX, putBlock, undoTo, type Block } from "@/lib/mahdi/day-plan";
import type { Habit } from "@/lib/mahdi/types";
import Icon from "../Icon";
import { useMahdi } from "../Provider";
import HourSheet from "./HourSheet";
import { habitDays, newBlockId, useDayPlan, useHabitBlock } from "./useDayPlan";
import { useNowMinute } from "./useNowMinute";

export function HabitHoursButton({ habit, onOpen }: { habit: Habit; onOpen: () => void }) {
  const block = useHabitBlock(habit.id);
  return (
    <button type="button" className="m-btn m-btn-ghost w-full" onClick={onOpen}>
      <Icon name="clock" size={18} />
      {block ? (
        <span className="m-num">
          في ساعاتك {clockText(block.from)} – {clockText(block.to)}
        </span>
      ) : (
        "حطها في ساعات يومك"
      )}
    </button>
  );
}

/** The button with its sheet, for the habit's own page. */
export function HabitHours({ habit }: { habit: Habit }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <HabitHoursButton habit={habit} onOpen={() => setOpen(true)} />
      {open && <HabitHoursSheet habit={habit} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Mounted while it is open. */
export function HabitHoursSheet({ habit, onClose }: { habit: Habit; onClose: () => void }) {
  const { state, toast } = useMahdi();
  const { today } = state;
  const { blocks, startMin, change } = useDayPlan(today);
  const now = useNowMinute(state.snap.profile.timeZone);
  const block = blocks.find((b) => b.habitId === habit.id) ?? null;
  const own = habitDays(habit, today);
  return (
    <HourSheet
      open
      name={habit.name}
      block={block}
      span={nextFree(blocks, Math.ceil((now + 1) / 5) * 5, 30, startMin)}
      blocks={blocks}
      startMin={startMin}
      repeats={own}
      onSave={(span, every) => {
        const days = !every ? [] : block && isRepeating(block) ? block.days : own;
        const b: Block = { ...(block ?? { id: newBlockId(), title: habit.name.slice(0, PLAN_MAX.title), level: 2, cue: "", habitId: habit.id }), ...span, days };
        const before = change((p) => putBlock(p, b, today, newBlockId));
        toast(`«${habit.name}» في ساعاتك ${clockText(span.from)}${!days.length ? "" : days.length === 7 ? "، كل يوم" : "، في أيامها"}`, { label: "تراجع", run: () => void change((p) => undoTo(p, before)) });
      }}
      onRemove={() => {
        if (!block) return;
        const before = change((p) => dropBlock(p, block.id, today, isRepeating(block) ? "always" : "day"));
        toast(`انشالت «${habit.name}» من ساعاتك`, { label: "تراجع", run: () => void change((p) => undoTo(p, before)) });
      }}
      onClose={onClose}
    />
  );
}
