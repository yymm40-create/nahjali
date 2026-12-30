"use client";

// What goes in the stretch that was taken: the thing itself, its minutes (− and + go minute by minute), its colour, whether it
// repeats, and what it comes after. If the time is taken, it says by what and offers the nearest free place.

import { useState } from "react";
import { clashWith, clockText, durationText, fromHHMM, isRepeating, lengthOf, LEVELS, nearestFree, PLAN_MAX, toHHMM, type Block, type Level } from "@/lib/mahdi/day-plan";
import { orderedWeekdays, t } from "@/lib/mahdi/i18n";
import Icon from "../Icon";

export interface HabitPick {
  id: string;
  name: string;
}

interface Props {
  draft: Block;
  /** already in the plan (null: new) */
  saved: Block | null;
  blocks: Block[];
  startMin: number;
  weekStart: number;
  habits: HabitPick[];
  onChange: (b: Block) => void;
  onSave: (b: Block, scope: "day" | "always") => void;
  onDelete: (scope: "day" | "always") => void;
  onClose: () => void;
}

const CUES = ["بعد صلاة الفجر", "بعد الغدا", "بعد صلاة المغرب", "قبل النوم"];
const WORDS: Record<number, string> = { 0: "أحد", 1: "اثنين", 2: "ثلاثاء", 3: "أربعاء", 4: "خميس", 5: "جمعة", 6: "سبت" };

export default function BlockEditor({ draft, saved, blocks, startMin, weekStart, habits, onChange, onSave, onDelete, onClose }: Props) {
  const [cueOpen, setCueOpen] = useState(Boolean(draft.cue));
  const [asking, setAsking] = useState(false);
  const set = (p: Partial<Block>) => onChange({ ...draft, ...p });
  const len = lengthOf(draft);
  const clash = clashWith(blocks, draft, saved?.id);
  const free = clash ? nearestFree(blocks, draft.from, len, startMin, saved?.id) : null;
  const wasRepeating = saved ? isRepeating(saved) : false;
  const ok = draft.title.trim() && !clash;
  const all = draft.days.length === 7;
  const step = (which: "from" | "to", by: number) => {
    const v = (draft[which] + by + 1440) % 1440;
    if (which === "from" ? v !== draft.to : v !== draft.from) set({ [which]: v });
  };

  return (
    <section className="m-card dp-editor" aria-label={saved ? "تعديل" : "شي جديد"} data-level={draft.level}>
      <div className="flex items-center gap-2">
        <input
          className="m-field flex-1 text-lg font-semibold"
          value={draft.title}
          maxLength={PLAN_MAX.title}
          placeholder="شنو بتسوي؟"
          aria-label="شنو بتسوي؟"
          enterKeyHint="done"
          onChange={(e) => set({ title: e.target.value, habitId: draft.habitId && habits.find((h) => h.id === draft.habitId)?.name === e.target.value ? draft.habitId : null })}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        <button type="button" className="m-icon-btn" onClick={onClose} aria-label={t.common.close}>
          <Icon name="close" />
        </button>
      </div>
      {!saved && habits.length > 0 && (
        <div className="m-scroll-x dp-chips" role="group" aria-label="من عاداتك">
          {habits.map((h) => (
            <button key={h.id} type="button" className="dp-chip" aria-pressed={draft.habitId === h.id} onClick={() => set({ title: h.name.slice(0, PLAN_MAX.title), habitId: h.id })}>
              <Icon name="check" size={14} />
              {h.name}
            </button>
          ))}
        </div>
      )}

      <div className="dp-times">
        {(["from", "to"] as const).map((w) => (
          <div key={w} className="dp-time">
            <span className="m-hint">{w === "from" ? "من" : "لين"}</span>
            <div className="dp-step">
              <button type="button" onClick={() => step(w, -1)} aria-label={`${w === "from" ? "من" : "لين"}: قبل بدقيقة`}>
                <Icon name="minus" size={18} />
              </button>
              <label className="m-num">
                {clockText(draft[w])}
                <input type="time" value={toHHMM(draft[w])} aria-label={w === "from" ? "من" : "لين"} onChange={(e) => {
                  const v = fromHHMM(e.target.value);
                  if (v !== null && v !== draft[w === "from" ? "to" : "from"]) set({ [w]: v });
                }} />
              </label>
              <button type="button" onClick={() => step(w, 1)} aria-label={`${w === "from" ? "من" : "لين"}: بعد بدقيقة`}>
                <Icon name="plus" size={18} />
              </button>
            </div>
          </div>
        ))}
      </div>
      {clash ? (
        <div className="dp-clash" role="alert">
          <span>
            <Icon name="alert" size={16} className="m-ico" />
            هالوقت فيه «{clash.title}» ({clockText(clash.from)} – {clockText(clash.to)})
          </span>
          {free ? (
            <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => set(free)}>
              حطه {clockText(free.from)}، أقرب وقت فاضي
            </button>
          ) : (
            <span className="m-hint">ما فيه مكان فاضي بهالطول. قصّر الوقت.</span>
          )}
        </div>
      ) : (
        <p className="m-hint m-num text-center">{durationText(len)}</p>
      )}

      <div className="dp-levels" role="radiogroup" aria-label="الأهمية">
        {LEVELS.map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={draft.level === l.id} data-level={l.id} onClick={() => set({ level: l.id as Level })}>
            <i aria-hidden="true" />
            {l.name}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        <div className="dp-seg3" role="radiogroup" aria-label="التكرار">
          <button type="button" role="radio" aria-checked={!draft.days.length} onClick={() => set({ days: [] })}>
            هاليوم بس
          </button>
          <button type="button" role="radio" aria-checked={all} onClick={() => set({ days: [0, 1, 2, 3, 4, 5, 6] })}>
            كل يوم
          </button>
          <button type="button" role="radio" aria-checked={draft.days.length > 0 && !all} onClick={() => set({ days: all || !draft.days.length ? [0, 1, 2, 3, 4] : draft.days })}>
            أيام أختارها
          </button>
        </div>
        {draft.days.length > 0 && !all && (
          <div className="dp-days" role="group" aria-label="الأيام">
            {orderedWeekdays(weekStart).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={draft.days.includes(d)}
                onClick={() => {
                  const days = draft.days.includes(d) ? draft.days.filter((x) => x !== d) : [...draft.days, d].sort((a, b) => a - b);
                  if (days.length) set({ days });
                }}
              >
                {WORDS[d]}
              </button>
            ))}
          </div>
        )}
      </div>

      {cueOpen ? (
        <div className="space-y-2">
          <input className="m-field" value={draft.cue} maxLength={PLAN_MAX.cue} placeholder="بعد شنو؟ مثل: بعد صلاة المغرب على طول" aria-label="بعد شنو؟" onChange={(e) => set({ cue: e.target.value })} />
          <div className="m-scroll-x dp-chips">
            {CUES.map((c) => (
              <button key={c} type="button" className="dp-chip" aria-pressed={draft.cue === c} onClick={() => set({ cue: draft.cue === c ? "" : c })}>
                {c}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <button type="button" className="dp-link" onClick={() => setCueOpen(true)}>
          <Icon name="link" size={16} className="m-ico" />
          اربطه بشي ثابت عشان ما يطوف (بعد شنو؟)
        </button>
      )}

      {asking ? (
        <div className="space-y-2">
          <p className="text-center text-sm font-semibold">«{saved?.title}» يتكرر. تشيله من وين؟</p>
          <div className="m-btn-pair flex gap-2">
            <button type="button" className="m-btn m-btn-ghost flex-1" onClick={() => onDelete("day")}>
              هاليوم بس
            </button>
            <button type="button" className="m-btn m-btn-danger flex-1" onClick={() => onDelete("always")}>
              من كل الأيام
            </button>
          </div>
        </div>
      ) : (
        <div className="m-btn-pair flex gap-2">
          <button type="button" className="m-btn m-btn-primary flex-1" disabled={!ok} onClick={() => onSave(draft, "always")}>
            {wasRepeating && draft.days.length ? "احفظ لكل الأيام" : "احفظ"}
          </button>
          {wasRepeating && draft.days.length > 0 && (
            <button type="button" className="m-btn m-btn-ghost flex-1" disabled={!ok} onClick={() => onSave({ ...draft, days: [] }, "day")}>
              هاليوم بس
            </button>
          )}
          {saved && (
            <button type="button" className="m-icon-btn" aria-label={`شيل «${saved.title}»`} onClick={() => (wasRepeating ? setAsking(true) : onDelete("day"))}>
              <Icon name="trash" />
            </button>
          )}
        </div>
      )}
    </section>
  );
}
