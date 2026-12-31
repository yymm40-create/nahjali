"use client";

// «ثواني الدورة» beside «ولّد» (the owner, 31 December 2026): where the student writes the course's code, how many free
// seconds are left, and what this generation takes from them. The server decides again on every press.

import Link from "next/link";
import { useState } from "react";
import Coined from "@/components/Coined";
import { postJson } from "@/lib/fetch";
import { credits } from "@/lib/film/credits";
import { COURSE_SECONDS, courseQuote, courseTakes, type CourseGen, type CourseSecondsView } from "@config/course-seconds";
import { VIDEO_MODELS, type VideoResolution } from "@config/film";

const n = (x: number) => x.toLocaleString("ar-SA");
const secs = (x: number) => (x === 1 ? "ثانية وحدة" : x === 2 ? "ثانيتين" : `${n(x)} ${x <= 10 ? "ثواني" : "ثانية"}`);
const ONLY = `${VIDEO_MODELS[COURSE_SECONDS.model].label} بجودة ${COURSE_SECONDS.resolution}`;

/** What «ولّد» would take now: nothing when there are no free seconds, or a pass makes these videos free anyway. */
export function courseOf(view: CourseSecondsView | null | undefined, gens: CourseGen[], resolution: VideoResolution, takes = 1) {
  const left = view?.state === "have" ? view.left : 0;
  const onPass = !!view?.pass && gens.length > 0 && gens.every((g) => courseTakes(g.model, resolution) && !g.plan && !g.person);
  return { ...courseQuote(gens, resolution, takes, onPass ? 0 : left), onPass };
}
type Quote = ReturnType<typeof courseOf>;

/** After the button's own words: « · الفيديو مجاني», or what is left to pay for it. */
export function CoursePrice({ q }: { q: Quote }) {
  if (!q.free) return null;
  return <> · {q.paid ? <Coined text={`الفيديو بـ ${credits(q.usd, "video")}`} /> : "الفيديو مجاني"}</>;
}

export default function CourseSeconds({ view, q, any, reload, disabled }: { view: CourseSecondsView | null | undefined; q: Quote; /** something is there to generate */ any: boolean; reload: () => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ text: string; link?: string } | null>(null);
  if (!view) return null;
  if (view.state === "used") return <p className="text-xs font-bold text-muted">🎁 خلصت ثواني الدورة المجانية.</p>;
  if (view.state === "closed") return <p className="text-xs font-bold text-muted">🎁 ثوانيك المجانية موقوفة لأن الدورة مو مفعّلة على حسابك الحين. <Link className="underline" href={view.link}>صفحة الدورة</Link></p>;
  if (view.state === "have")
    return (
      <div className="rounded-xl border-2 border-pink-500 bg-white/70 p-3 text-sm font-bold leading-7" role="status" data-course-seconds>
        <p>🎁 باقي لك {secs(view.left)} مجانية من الدورة، على {ONLY}.</p>
        {any && (
          <p className="text-xs text-muted">
            {q.onPass
              ? "هذا التوليد على باقتك، وثوانيك المجانية تبقى لك."
              : !q.free
                ? `هذا التوليد من رصيدك. تبيه مجاني؟ اختر ${ONLY}.`
                : `هذا التوليد ياخذ منها ${secs(q.free)}${q.paid ? `، والباقي ${secs(q.paid)} من رصيدك` : ""}. ثواني التخطيط المعتمد وفيديو الشخص تنحسب معها. كتابة المخرج ورسم العناصر من رصيدك.`}
          </p>
        )}
      </div>
    );
  const send = async () => {
    setBusy(true);
    setErr(null);
    try {
      await postJson("/api/film/anime/course-seconds", { code });
      reload();
    } catch (e) {
      setErr({ text: (e as Error).message, link: (e as { link?: string }).link });
    } finally {
      setBusy(false);
    }
  };
  if (!open) return <button type="button" className="w-full rounded-xl border-2 border-dashed border-pink-500 bg-white/70 p-3 text-sm font-bold" onClick={() => setOpen(true)}>🎁 عندك كود الدورة؟</button>;
  return (
    <form className="space-y-2 rounded-xl border-2 border-pink-500 bg-white/70 p-3" onSubmit={(e) => { e.preventDefault(); if (!busy && code.trim()) void send(); }}>
      <label className="block text-sm font-bold" htmlFor="course-code">🎁 اكتب كود الدورة، وتاخذ {secs(COURSE_SECONDS.total)} مجانية على {ONLY}</label>
      <div className="flex flex-wrap gap-2">
        <input id="course-code" dir="ltr" autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} placeholder="كود الدورة" className="min-w-0 flex-1 rounded-xl border border-black/10 bg-white p-2 text-sm font-bold" />
        <button type="submit" className="btn btn-primary" disabled={disabled || busy || !code.trim()}>{busy ? "⏳ لحظة…" : "فعّل الكود"}</button>
      </div>
      {err && <p className="text-sm font-bold text-red-700" role="alert">{err.text} {err.link && <Link className="underline" href={err.link}>صفحة الدورة</Link>}</p>}
    </form>
  );
}
