"use client";

// The reader of one deed of Rajab: Mafatih's instruction and its recited texts exactly as in the content file, in big
// vocalised type on the reading surface (the tab bar steps aside), with a counter for the texts that have a number, the
// notes folded under «حواشي», and «تمّ» that ticks it in the right place.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import Icon from "@/components/mahdi/Icon";
import Sheet from "@/components/mahdi/Sheet";
import { useReaderPrefs, useReadingMode } from "@/components/mahdi/khatma/useReaderPrefs";
import { fmtNum } from "@/lib/mahdi/i18n";
import { QURAN_SIZE, stepSize, type ReadSurface } from "@/lib/mahdi/khatma/reader";
import { KIND_LABEL, type Item } from "@/lib/mahdi/months/catalog";
import { COUNTERS, doneKey, generalKey, HABIT_KEYS, HABITS, SPECIAL } from "@/lib/mahdi/months/plan";
import { countHref, guideHref, parseDay, readHref } from "@/lib/mahdi/months/route";
import { arNum, type DayTime } from "@/lib/mahdi/months/season";
import { useMahdi } from "@/components/mahdi/Provider";
import { InHabits, vibrate } from "./bits";
import { useDeeds } from "./useDeeds";

interface Link_ {
  id: string;
  title: string;
}

const PROGRESS_KEY = (id: string) => `mahdi-months-read:${id}`;

export default function Reader({ item, refs, prev, next, group, hasGuide, days }: { item: Item; refs: Link_[]; prev: Link_ | null; next: Link_ | null; group: string; hasGuide: boolean; days: number[] }) {
  const d = useDeeds();
  const { toast } = useMahdi();
  const prefs = useReaderPrefs();
  useReadingMode(prefs.surface);
  const [settings, setSettings] = useState(false);
  const params = useSearchParams();

  // the habit made from this deed (the Friday form of سورة التوحيد on a Friday-only habit)
  const habitKey = HABIT_KEYS.find((k) => HABITS[k].itemId === item.id && d.habitOf(k)) ?? null;
  const hs = habitKey ? d.habitState(habitKey) : null;

  // the counted texts: Mafatih's own numbers, else (one text, a counted habit) the habit's number
  const targets = useMemo(
    () => item.recite.map((r, i) => r.count ?? (i === 0 && item.recite.length === 1 && hs && hs.measure !== "check" && hs.target > 5 ? hs.target : null)),
    [item.recite, hs],
  );
  const counted = targets.map((t, i) => (t ? i : -1)).filter((i) => i >= 0);
  const [pos, setPos] = useState<{ part: number; n: number }>({ part: counted[0] ?? -1, n: 0 });
  useEffect(() => {
    try {
      const kept = JSON.parse(localStorage.getItem(PROGRESS_KEY(item.id)) ?? "null") as { part: number; n: number; date: string } | null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the device after the first paint
      if (kept && kept.date === d.today && targets[kept.part]) setPos({ part: kept.part, n: kept.n });
    } catch {
      /* nothing kept */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);
  const keep = (p: { part: number; n: number }) => {
    setPos(p);
    try {
      localStorage.setItem(PROGRESS_KEY(item.id), JSON.stringify({ ...p, date: d.today }));
    } catch {
      /* private window */
    }
  };
  const tap = () => {
    const t = targets[pos.part];
    if (!t) return;
    const n = pos.n + 1;
    if (n >= t) {
      vibrate(60);
      const after = counted.find((i) => i > pos.part);
      keep(after !== undefined ? { part: after, n: 0 } : { part: pos.part, n: t });
    } else {
      vibrate(12);
      keep({ part: pos.part, n });
    }
  };

  // where «تمّ» goes for a dated deed: the night/day in the link, else now when it is on now, else its first day
  const linkDay = parseDay(params.get("d"), 30);
  const linkTime = params.get("t") === "night" || params.get("t") === "day" ? (params.get("t") as DayTime) : null;
  const dated = item.scope === "dated";
  const now = d.moment.phase === "in" && days.includes(d.moment.day) ? { day: d.moment.day, time: d.moment.time } : null;
  const when = linkDay && linkTime ? { day: linkDay, time: linkTime } : now ?? (days[0] ? { day: days[0], time: (item.time === "day" ? "day" : "night") as DayTime } : null);
  const isOnce = d.isOnce(item.id);
  const doneNow = hs ? hs.done : dated && when ? d.isDone(doneKey(when.time, when.day), item.id) : isOnce ? d.isDone("once", item.id) : d.isDone(generalKey(d.today), item.id);

  const finish = () => {
    if (habitKey && hs) {
      if (hs.measure === "check") d.logHabit(habitKey, 1);
      else if (hs.target <= 5) d.logHabit(habitKey, hs.value + 1);
      else {
        const n = targets[0] ? (pos.part === 0 ? pos.n : targets[0]) : 0;
        d.logHabit(habitKey, hs.value + (n > 0 ? n : hs.target));
        keep({ part: counted[0] ?? -1, n: 0 });
      }
      return;
    }
    if (dated && when) d.toggle(doneKey(when.time, when.day), item.id, true);
    else if (isOnce) d.toggle("once", item.id, true);
    else d.toggle(generalKey(d.today), item.id, true);
    toast("تمّ، تقبّل الله");
  };

  const size = Math.max(QURAN_SIZE.min, prefs.size);
  const notes = item.footnotes.length + item.variants.length;
  const line = [KIND_LABEL[item.kind], item.number, item.occasion].filter(Boolean).join(" · ");

  return (
    <div className="space-y-4 pb-4">
      <div className="m-reader-bar">
        <div className="min-w-0 flex-1">
          <p className="m-eyebrow truncate">{group}</p>
          <p className="truncate font-semibold">{item.title}</p>
        </div>
        <Link href="/mahdi/months/rajab" className="m-icon-btn" aria-label="شهر رجب">
          <Icon name="moon" size={20} />
        </Link>
        <button type="button" className="m-icon-btn m-aa-btn" onClick={() => setSettings(true)} aria-label="إعدادات القراءة: حجم الخط والسطح" aria-haspopup="dialog">
          Aa
        </button>
      </div>

      <header className="space-y-1">
        <h1 className="m-display text-2xl">{item.title}</h1>
        {line && <p className="text-sm m-muted">{line}</p>}
        <InHabits habitId={hs?.habit.id ?? (COUNTERS[item.id] ? d.habitOf(item.id)?.id : dated || isOnce ? d.habitOf(SPECIAL)?.id : null)} />
      </header>

      <p className="mo-instruction">{item.instruction}</p>

      {item.recite.map((r, i) => (
        <div key={i} className="mo-recite-block" data-on={pos.part === i && targets[i] ? 1 : 0}>
          {targets[i] && (
            <p className="mb-1 text-xs font-semibold m-muted">
              {r.count ? `${arNum(r.count)} مرة` : `عددك: ${arNum(targets[i]!)}`}
            </p>
          )}
          <p className="mo-recite" style={{ fontSize: `${size}rem` }}>{r.text}</p>
        </div>
      ))}

      {item.note && (
        <div className="mo-info">
          <p className="mo-instruction">{item.note}</p>
        </div>
      )}

      {refs.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-bold">النصوص المشار لها</h2>
          {refs.map((r) => (
            <Link key={r.id} href={readHref(r.id)} className="mo-row">
              <span className="mo-row-ic" aria-hidden="true"><Icon name="dome" size={20} /></span>
              <span className="mo-row-main font-semibold">{r.title}</span>
              <Icon name="chevronLeft" size={18} />
            </Link>
          ))}
        </section>
      )}

      {notes > 0 && (
        <details className="m-card p-4">
          <summary className="cursor-pointer font-bold">حواشي ({arNum(notes)})</summary>
          <ul className="mt-2 space-y-2">
            {item.footnotes.map((f, i) => (
              <li key={`f${i}`} className="mo-foot">{f.after ? <b>«{f.after}»: </b> : null}{f.note}</li>
            ))}
            {item.variants.map((v, i) => (
              <li key={`v${i}`} className="mo-foot">«{v.here}» — في نسخة أخرى: «{v.other}»{v.source ? ` (${v.source})` : ""}</li>
            ))}
          </ul>
        </details>
      )}

      <p className="text-xs m-muted">
        المصدر: مفاتيح الجنان، الشيخ عباس القمي
        {item.page && <> · <a href={item.page} target="_blank" rel="noopener noreferrer" className="underline">الصفحة</a></>}
      </p>

      <div className="grid gap-2">
        {hasGuide && (
          <Link href={guideHref(item.id)} className="m-btn m-btn-ghost">
            <Icon name="mat" size={18} /> افتح مرشد الصلاة
          </Link>
        )}
        {COUNTERS[item.id] && (
          <Link href={countHref(item.id)} className="m-btn m-btn-ghost">
            <Icon name="beads" size={18} /> عدّاد الشهر
          </Link>
        )}
        {item.kind !== "info" && (
          <button type="button" className={`m-btn ${doneNow ? "m-btn-ghost" : "m-btn-primary"}`} onClick={finish}>
            <Icon name="check" size={18} /> {doneNow && (!hs || hs.measure === "check") ? "تمّت" : hs && hs.measure !== "check" ? `تمّ · ${fmtNum(hs.value)} / ${fmtNum(hs.target)}` : "تمّ"}
          </button>
        )}
      </div>

      {(prev || next) && (
        <nav className="grid grid-cols-2 gap-2" aria-label="التنقل">
          {prev ? (
            <Link href={readHref(prev.id)} className="m-btn m-btn-ghost m-btn-sm truncate">
              <Icon name="chevronRight" size={16} /> {prev.title}
            </Link>
          ) : <span />}
          {next ? (
            <Link href={readHref(next.id)} className="m-btn m-btn-ghost m-btn-sm truncate">
              {next.title} <Icon name="chevronLeft" size={16} />
            </Link>
          ) : <span />}
        </nav>
      )}

      {counted.length > 0 && pos.part >= 0 && (
        <div className="mo-counter-bar">
          <button type="button" className="mo-tap" onClick={tap} aria-label={`عدّ: ${pos.n} من ${targets[pos.part]}`}>
            <span className="big m-num">{fmtNum(pos.n)} / {fmtNum(targets[pos.part]!)}</span>
            <span className="text-xs m-muted">{counted.length > 1 ? `النص ${arNum(counted.indexOf(pos.part) + 1)} من ${arNum(counted.length)} · ` : ""}اضغط مع كل مرة</span>
          </button>
          <button type="button" className="m-btn m-btn-quiet m-btn-sm mx-auto mt-1 flex" onClick={() => keep({ part: counted[0], n: 0 })}>
            <Icon name="undo" size={14} /> من البداية
          </button>
        </div>
      )}

      <Sheet open={settings} onClose={() => setSettings(false)} title="إعدادات القراءة">
        <div className="space-y-6">
          <fieldset className="space-y-2">
            <legend className="m-label">حجم الخط</legend>
            <div className="flex items-center gap-3">
              <button type="button" className="m-icon-btn m-btn-ghost" aria-label="أصغر" disabled={prefs.size <= QURAN_SIZE.min} onClick={() => prefs.setSize(stepSize(prefs.size, -1))}>
                <Icon name="minus" size={18} />
              </button>
              <p className="flex-1 truncate text-center" style={{ fontFamily: "var(--font-amiri), serif", fontSize: `${Math.min(prefs.size, 2.2)}rem`, lineHeight: 1.8 }} aria-hidden="true">
                يا مَنْ أَرْجُوهُ
              </p>
              <button type="button" className="m-icon-btn m-btn-ghost" aria-label="أكبر" disabled={prefs.size >= QURAN_SIZE.max} onClick={() => prefs.setSize(stepSize(prefs.size, 1))}>
                <Icon name="plus" size={18} />
              </button>
            </div>
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="m-label">سطح القراءة</legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="سطح القراءة">
              {([["day", "النهار", "sun"], ["night", "قراءة الليل", "moon"]] as [ReadSurface, string, "sun" | "moon"][]).map(([k, l, ic]) => (
                <button key={k} type="button" role="radio" aria-checked={prefs.surface === k} className="m-option flex min-h-14 flex-col items-center justify-center gap-1 text-sm font-semibold" onClick={() => prefs.setSurface(k)}>
                  <Icon name={ic} size={20} /> {l}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </Sheet>
    </div>
  );
}
