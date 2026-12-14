"use client";

// A month counter: the total so far against the number chosen, «حصة اليوم», the turba misbaha to tap (TurbaMisbaha) (and a long press to add a
// number done away from the phone), and «تراجع». Every count also goes to the counter's habit in «عاداتي» (today's value
// = what was counted today).

import Link from "next/link";
import { useRef, useState } from "react";
import Icon from "@/components/mahdi/Icon";
import Sheet from "@/components/mahdi/Sheet";
import TurbaMisbaha from "@/components/mahdi/TurbaMisbaha";
import { fmtNum } from "@/lib/mahdi/i18n";
import { COUNTERS, dailyShare, targetOf } from "@/lib/mahdi/months/plan";
import { readHref } from "@/lib/mahdi/months/route";
import { arNum } from "@/lib/mahdi/months/season";
import { InHabits, vibrate } from "./bits";
import { useMonths } from "./MonthsProvider";

export default function CounterView({ id, title, text }: { id: string; title: string; text: string | null }) {
  const { plan, save, moment, season, addTo, habitOf } = useMonths();
  const c = COUNTERS[id];
  const total = plan.counters[id] ?? 0;
  const target = targetOf(plan, id);
  const daysLeft = moment.phase === "in" ? moment.daysLeft : moment.phase === "before" ? season.length : 1;
  const share = dailyShare(total, target, daysLeft);
  const [last, setLast] = useState<number[]>([]);
  const [sheet, setSheet] = useState(false);
  const [amount, setAmount] = useState("");
  const press = useRef<number | null>(null);
  const long = useRef(false);

  const add = (n: number) => {
    if (!n) return;
    save((p) => ({ ...p, picks: p.picks.includes(id) ? p.picks : [...p.picks, id], counters: { ...p.counters, [id]: Math.max(0, Math.min(100_000, (p.counters[id] ?? 0) + n)) } }));
    addTo(id, n);
    setLast((l) => [...l.slice(-19), n]);
    vibrate(total + n >= target && total < target ? 80 : 12);
  };
  const undo = () => {
    const n = last[last.length - 1];
    if (!n) return;
    setLast((l) => l.slice(0, -1));
    addTo(id, -n);
    save((p) => ({ ...p, counters: { ...p.counters, [id]: Math.max(0, (p.counters[id] ?? 0) - n) } }));
  };

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <p className="m-eyebrow">عدّاد الشهر</p>
        <h1 className="m-display text-2xl">{c.name}</h1>
        <p className="text-sm m-muted">{title}</p>
        <InHabits habitId={habitOf(id)?.id} />
      </header>
      {c.targets.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="عددك في الشهر">
          {c.targets.map((n) => (
            <button key={n} type="button" role="radio" aria-checked={target === n} className={`m-chip ${target === n ? "m-chip-gold" : ""}`} onClick={() => save((p) => ({ ...p, targets: { ...p.targets, [id]: n } }))}>
              {fmtNum(n)}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="m-card p-3"><p className="text-xl font-extrabold m-num">{fmtNum(total)} / {fmtNum(target)}</p><p className="text-xs m-muted">إلى الحين</p></div>
        <div className="m-card p-3"><p className="text-xl font-extrabold m-num">{share ? fmtNum(share) : "—"}</p><p className="text-xs m-muted">{share ? `حصة اليوم (باقي ${arNum(daysLeft)} يوم)` : "خلّصت العدد"}</p></div>
      </div>
      <span className="m-bar block"><span style={{ width: `${Math.min(100, (total / target) * 100)}%` }} /></span>
      {text && <p className="mo-recite text-center" style={{ fontSize: "1.5rem" }}>{text}</p>}
      <TurbaMisbaha
        count={total}
        label={`أضف واحد. المجموع ${total}`}
        sub={<>من {fmtNum(target)}<br />اضغط مطوّل تضيف عدد</>}
        onTap={() => !long.current && add(1)}
        press={{
          onPointerDown: () => {
            long.current = false;
            press.current = window.setTimeout(() => {
              long.current = true;
              setSheet(true);
            }, 650);
          },
          onPointerUp: () => {
            if (press.current) window.clearTimeout(press.current);
          },
          onPointerLeave: () => {
            if (press.current) window.clearTimeout(press.current);
          },
        }}
      />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="m-btn m-btn-ghost" onClick={undo} disabled={!last.length}>
          <Icon name="undo" size={16} /> تراجع
        </button>
        <Link href={readHref(id)} className="m-btn m-btn-ghost">
          <Icon name="book" size={16} /> النص في مفاتيح الجنان
        </Link>
      </div>
      <Sheet open={sheet} onClose={() => setSheet(false)} title="أضف عدد سويته">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const n = Math.floor(Number(amount.replace(/[٠-٩]/g, (x) => String("٠١٢٣٤٥٦٧٨٩".indexOf(x)))));
            if (Number.isFinite(n) && n > 0) add(Math.min(n, 10_000));
            setAmount("");
            setSheet(false);
          }}
        >
          <input className="m-field w-full text-center text-2xl" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="مثلًا ١٠٠" aria-label="العدد" autoFocus />
          <button className="m-btn m-btn-primary w-full">أضفه</button>
        </form>
      </Sheet>
    </div>
  );
}
