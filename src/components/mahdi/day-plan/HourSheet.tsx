"use client";

// «وين تحطه في ساعاتك؟»: a task, a priority or a habit given its place in «نظام اليوم» from where it is, without opening the clock.

import Link from "next/link";
import { useState } from "react";
import { clashWith, clockText, durationText, fromHHMM, lengthOf, nearestFree, shortDuration, toHHMM, type Block } from "@/lib/mahdi/day-plan";
import Icon from "../Icon";
import Sheet from "../Sheet";
import "./day-plan.css";

type Span = { from: number; to: number };
const LENGTHS = [10, 15, 30, 45, 60, 90];

interface Props {
  open: boolean;
  /** what is being placed */
  name: string;
  /** its block when it is in the hours already */
  block: Block | null;
  /** where it would go (a new one) */
  span: Span | null;
  blocks: Block[];
  startMin: number;
  /** a habit: the weekdays it can come back on at this time (or this day only) */
  repeats?: number[];
  onSave: (span: Span, every: boolean) => void;
  onRemove: () => void;
  onClose: () => void;
}

export default function HourSheet(p: Props) {
  return (
    <Sheet open={p.open} onClose={p.onClose} title={p.name}>
      {p.open && <Form {...p} />}
    </Sheet>
  );
}

function Form({ block, span, blocks, startMin, repeats, onSave, onRemove, onClose }: Props) {
  const [at, setAt] = useState<Span>(() => (block ? { from: block.from, to: block.to } : (span ?? { from: 960, to: 990 })));
  const [every, setEvery] = useState(block ? block.days.length > 0 : Boolean(repeats?.length));
  const len = lengthOf(at);
  const clash = clashWith(blocks, at, block?.id);
  const free = clash ? nearestFree(blocks, at.from, len, startMin, block?.id) : null;
  const move = (from: number, l = len) => setAt({ from: (from + 1440) % 1440, to: (from + l + 1440) % 1440 });
  return (
    <div className="dp space-y-4">
      <div className="dp-time">
        <span className="m-hint">يبدأ</span>
        <div className="dp-step">
          <button type="button" onClick={() => move(at.from - 5)} aria-label="قبل بخمس دقايق">
            <Icon name="minus" size={18} />
          </button>
          <label className="m-num text-lg">
            {clockText(at.from)}
            <input type="time" value={toHHMM(at.from)} aria-label="يبدأ" onChange={(e) => {
              const v = fromHHMM(e.target.value);
              if (v !== null) move(v);
            }} />
          </label>
          <button type="button" onClick={() => move(at.from + 5)} aria-label="بعد بخمس دقايق">
            <Icon name="plus" size={18} />
          </button>
        </div>
      </div>
      <div className="space-y-2">
        <p className="m-hint text-center">كم ياخذ؟</p>
        <div className="dp-lengths" role="radiogroup" aria-label="كم ياخذ؟">
          {(LENGTHS.includes(len) ? LENGTHS : [...LENGTHS, len].sort((a, b) => a - b)).map((l) => (
            <button key={l} type="button" role="radio" aria-checked={l === len} className="m-num" onClick={() => move(at.from, l)}>
              {shortDuration(l)}
            </button>
          ))}
        </div>
      </div>
      {repeats && repeats.length > 0 && (
        <div className="dp-seg3 dp-seg2" role="radiogroup" aria-label="التكرار">
          <button type="button" role="radio" aria-checked={every} onClick={() => setEvery(true)}>
            {repeats.length === 7 ? "كل يوم بهالوقت" : "كل أيامها بهالوقت"}
          </button>
          <button type="button" role="radio" aria-checked={!every} onClick={() => setEvery(false)}>
            هاليوم بس
          </button>
        </div>
      )}
      {clash ? (
        <div className="dp-clash" role="alert">
          <span>
            <Icon name="alert" size={16} className="m-ico" />
            هالوقت فيه «{clash.title}» ({clockText(clash.from)} – {clockText(clash.to)})
          </span>
          {free ? (
            <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => setAt(free)}>
              حطه {clockText(free.from)}، أقرب وقت فاضي
            </button>
          ) : (
            <span className="m-hint">ما فيه مكان فاضي بهالطول. قصّر الوقت.</span>
          )}
        </div>
      ) : (
        <p className="m-hint m-num text-center">
          من {clockText(at.from)} لين {clockText(at.to)}، {durationText(len)}
        </p>
      )}
      <div className="m-btn-pair flex gap-2">
        <button type="button" className="m-btn m-btn-primary flex-1" disabled={Boolean(clash)} onClick={() => (onSave(at, every), onClose())}>
          {block ? "احفظ" : "حطه في ساعاتي"}
        </button>
        {block && (
          <button type="button" className="m-btn m-btn-ghost flex-1" onClick={() => (onRemove(), onClose())}>
            شيله من الساعات
          </button>
        )}
      </div>
      <Link href="/mahdi/day-plan" className="m-btn m-btn-quiet w-full" onClick={onClose}>
        افتح ساعات يومي <Icon name="chevronLeft" size={18} />
      </Link>
    </div>
  );
}

/** Under a task or a priority: its time in the hours, or the way to give it one. */
export function HourTag({ block, onOpen }: { block: Block | null; onOpen: () => void }) {
  return (
    <button type="button" className="dp-tag m-num" data-on={block ? "1" : undefined} aria-label={block ? `في ساعاتك ${clockText(block.from)} – ${clockText(block.to)}` : undefined} onClick={onOpen}>
      <Icon name="clock" size={13} />
      {block ? `${clockText(block.from)} · ${shortDuration(lengthOf(block))}` : "حطه في ساعاتك"}
    </button>
  );
}

/** In the form of a new task: where it will go in the hours. A tap leaves it out. */
export function HourChoice({ span, on, onChange }: { span: Span | null; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" className="dp-chip m-num" aria-pressed={on && Boolean(span)} disabled={!span} onClick={() => onChange(!on)}>
      <Icon name={on && span ? "check" : "clock"} size={14} />
      {span ? `في ساعاتك ${clockText(span.from)}` : "ما بقى وقت فاضي في ساعاتك"}
    </button>
  );
}
