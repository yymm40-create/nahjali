"use client";

// «مرشد الصلاة»: a counter that walks with the person through a prayer whose form Mafatih states in full — the rak'a, what
// is read in it with a tap counter each, the «تسليم» marks, then what follows. The screen stays awake while it is open.
// The form itself is the quote on top (verbatim); the guide only counts.

import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "@/components/mahdi/Icon";
import { useReaderPrefs, useReadingMode } from "@/components/mahdi/khatma/useReaderPrefs";
import type { Guide, Recite } from "@/lib/mahdi/months/catalog";
import { readHref } from "@/lib/mahdi/months/route";
import { arNum } from "@/lib/mahdi/months/season";
import { vibrate } from "./bits";

interface State {
  rak: number; // 1..rakaat, then rakaat+1 = the after-steps
  counts: number[];
  after: number[];
}

const POSTURE: Record<string, string> = { sitting: "جالس", sujud: "في السجود", "raised-hands": "رافع يديك" };

export default function GuideView({ guide, title, recite }: { guide: Guide; title: string; recite: Recite[] }) {
  const prefs = useReaderPrefs();
  useReadingMode(prefs.surface);
  const key = `mahdi-months-guide:${guide.itemId}`;
  const fresh = (): State => ({ rak: 1, counts: guide.perRakaa.map(() => 0), after: guide.after.map(() => 0) });
  const [s, setS] = useState<State>(fresh);
  useEffect(() => {
    try {
      const kept = JSON.parse(localStorage.getItem(key) ?? "null") as State | null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the device after the first paint
      if (kept && kept.counts?.length === guide.perRakaa.length && kept.after?.length === guide.after.length) setS(kept);
    } catch {
      /* nothing kept */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const put = (n: State) => {
    setS(n);
    try {
      localStorage.setItem(key, JSON.stringify(n));
    } catch {
      /* private window */
    }
  };

  // keep the screen awake
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    const get = () => nav.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => {});
    get();
    const vis = () => document.visibilityState === "visible" && get();
    document.addEventListener("visibilitychange", vis);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      lock?.release().catch(() => {});
    };
  }, []);

  const inPrayer = s.rak <= guide.rakaat;
  const salamAfter = (r: number) => (guide.salamEvery ? r % guide.salamEvery === 0 : r === guide.rakaat);
  const bump = (list: "counts" | "after", i: number, max: number | null) => {
    const cur = s[list][i];
    if (max !== null && cur >= max) return;
    const next = [...s[list]];
    next[i] = cur + 1;
    vibrate(max !== null && cur + 1 === max ? 60 : 12);
    put({ ...s, [list]: next });
  };

  return (
    <div className="space-y-4 pb-6">
      <header className="space-y-1">
        <p className="m-eyebrow">مرشد الصلاة</p>
        <h1 className="m-display text-2xl">{title}</h1>
      </header>
      <details className="mo-info" open>
        <summary className="cursor-pointer font-bold">النص في مفاتيح الجنان</summary>
        <p className="mo-instruction mt-2">{guide.quote}</p>
      </details>
      <p className="text-xs m-muted" role="note">المرشد عدّاد يساعدك؛ صفة الصلاة هي المذكورة في النص.</p>

      {inPrayer ? (
        <section className="space-y-3" aria-live="polite">
          <p className="mo-step">الركعة {arNum(s.rak)} من {arNum(guide.rakaat)}</p>
          {guide.perRakaa.map((p, i) => (
            <button key={i} type="button" className="mo-tap" onClick={() => bump("counts", i, p.times)} aria-label={`${p.what}: ${s.counts[i]} من ${p.times}`}>
              <span className="text-lg font-bold">{p.what}</span>
              <span className="big m-num" data-done={s.counts[i] >= p.times ? 1 : 0}>{arNum(s.counts[i])} / {arNum(p.times)}</span>
            </button>
          ))}
          {salamAfter(s.rak) && <p className="mo-salam">تسليم</p>}
          <button
            type="button"
            className="m-btn m-btn-primary w-full min-h-14 text-lg"
            onClick={() => {
              vibrate(30);
              put({ ...s, rak: s.rak + 1, counts: guide.perRakaa.map(() => 0) });
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            {s.rak < guide.rakaat ? "الركعة التالية" : guide.after.length ? "خلصت الصلاة: اللي بعدها" : "خلصت الصلاة"}
          </button>
        </section>
      ) : (
        <section className="space-y-3">
          <p className="mo-step">{guide.after.length ? "بعد الصلاة" : "تقبّل الله"}</p>
          {guide.after.map((a, i) => {
            const text = a.recite !== null ? recite[a.recite]?.text : null;
            return (
              <div key={i} className="mo-recite-block space-y-2">
                {a.posture && <p className="text-xs font-semibold m-muted">{POSTURE[a.posture]}</p>}
                {a.what && <p className="font-semibold">{a.what}</p>}
                {text && <p className="mo-recite" style={{ fontSize: `${Math.max(1.3, prefs.size * 0.9)}rem` }}>{text}</p>}
                {a.times ? (
                  <button type="button" className="mo-tap" onClick={() => bump("after", i, a.times)} aria-label={`${s.after[i]} من ${a.times}`}>
                    <span className="big m-num">{arNum(s.after[i])} / {arNum(a.times)}</span>
                  </button>
                ) : null}
              </div>
            );
          })}
        </section>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="m-btn m-btn-ghost" onClick={() => put(fresh())}>
          <Icon name="undo" size={16} /> من البداية
        </button>
        <Link href={readHref(guide.itemId)} className="m-btn m-btn-ghost">النص كامل</Link>
      </div>
    </div>
  );
}
