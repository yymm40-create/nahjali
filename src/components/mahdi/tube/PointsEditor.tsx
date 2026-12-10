"use client";

// «أهم اللحظات»: the owner types a time (1:30) and a few words; tapping a moment on the watch screen jumps to it. One
// list for the whole source — each moment is saved with the part that plays its second.

import { fmtClock, parseClock } from "@/lib/mahdi/tube/split";
import { TUBE_LIMITS, type TubePoint } from "@/lib/mahdi/tube/types";
import Icon from "../Icon";

export interface PointDraft {
  at: string;
  text: string;
}

export const draftsOf = (points: readonly TubePoint[]): PointDraft[] => points.map((p) => ({ at: fmtClock(p.at), text: p.text }));

/** The typed moments as seconds — or what is wrong with them (an empty row is skipped). */
export function pointsOf(drafts: readonly PointDraft[]): { points: TubePoint[]; error: string } {
  const points: TubePoint[] = [];
  for (const d of drafts) {
    if (!d.at.trim() && !d.text.trim()) continue;
    const at = parseClock(d.at);
    if (at === null) return { points: [], error: `وقت غير مفهوم في «أهم اللحظات»: ${d.at || "فاضي"} (اكتبه مثل 1:30).` };
    if (!d.text.trim()) return { points: [], error: `اكتب وش يصير عند ${fmtClock(at)}.` };
    points.push({ at, text: d.text.trim() });
  }
  return { points: points.sort((a, b) => a.at - b.at), error: "" };
}

export default function PointsEditor({ drafts, onChange, now }: { drafts: PointDraft[]; onChange: (next: PointDraft[]) => void; /** the second the player is at, for «الحين» */ now?: () => number }) {
  const set = (i: number, patch: Partial<PointDraft>) => onChange(drafts.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  return (
    <div className="space-y-2">
      {drafts.map((d, i) => (
        <div key={i} className="flex items-center gap-2">
          <input className="m-field m-num w-24 shrink-0 text-center" dir="ltr" inputMode="numeric" placeholder="1:30" value={d.at} onChange={(e) => set(i, { at: e.target.value })} aria-label={`وقت اللحظة ${i + 1}`} />
          <input className="m-field min-w-0 flex-1" placeholder="وش يصير هنا؟" maxLength={TUBE_LIMITS.pointText} value={d.text} onChange={(e) => set(i, { text: e.target.value })} aria-label={`وصف اللحظة ${i + 1}`} />
          <button type="button" className="m-icon-btn shrink-0" onClick={() => onChange(drafts.filter((_, j) => j !== i))} aria-label={`احذف اللحظة ${i + 1}`}>
            <Icon name="close" size={18} />
          </button>
        </div>
      ))}
      <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => onChange([...drafts, { at: now ? fmtClock(now()) : "", text: "" }])}>
        <Icon name="plus" size={16} /> {now ? "أضف لحظة عند الوقت الحالي" : "أضف لحظة"}
      </button>
    </div>
  );
}
