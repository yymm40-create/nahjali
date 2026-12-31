"use client";

import Link from "next/link";
import { useState } from "react";
import { postJson } from "@/lib/fetch";
import type { GiftView } from "@config/anime-gift";
import { COURSE_TRIAL, trialVideoFree, type CourseTrialView } from "@config/course-trial";
import { VIDEO_MODELS, type VideoModel } from "@config/film";

// «تجربة الدورة» (the owner, 31 December 2026), at the studio's door and on top of every work: where the student writes the
// course's code, and while his 24 hours run, what is left of them.

const ar = (n: number) => n.toLocaleString("ar-SA");
const pictures = (n: number) => (n === 0 ? "خلصت الصور المجانية" : n === 1 ? "باقي لك صورة وحدة" : n === 2 ? "باقي لك صورتين" : `باقي لك ${ar(n)} صور`);

/** `login`: a visitor signs in first. `onPay`: «أبي أزيد من رصيدي», where a work's steps are. */
export default function CourseTrial({ gift, trial, login, onDone, onPay, disabled = false }: { gift: GiftView | null; trial: CourseTrialView | null; login?: string | null; onDone: () => void; onPay?: (on: boolean) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ text: string; link?: string } | null>(null);
  if (gift?.kind === "trial")
    return (
      <div className="an-gift" role="status" data-course-trial="on">
        <b>🎁 تجربتك المجانية شغالة</b>
        <p>تخلص {gift.until} بتوقيت السعودية.</p>
        <p>🎨 {pictures(gift.picturesLeft)} · ✍️ الردود مجانية · 📐 حركات الكاميرا الجاهزة مجانية</p>
        <p>🎬 {gift.videoUsed ? "استخدمت الفيديو المجاني" : `فيديو واحد على ${VIDEO_MODELS[COURSE_TRIAL.model].label}، لين ${ar(COURSE_TRIAL.seconds)} ثانية بجودة ${COURSE_TRIAL.resolution}`}</p>
        {onPay && <p>{gift.pay ? "أي شيء زيادة عن المجاني ينخصم من رصيدك." : "أي شيء زيادة ما ينخصم من رصيدك إلا إذا وافقت."}</p>}
        {onPay && (
          <div className="an-row">
            <button type="button" className="an-chip" disabled={disabled} onClick={() => onPay(!gift.pay)}>{gift.pay ? "رجّعني للمجاني بس" : "أبي أزيد من رصيدي"}</button>
          </div>
        )}
      </div>
    );
  if (!trial) return null;
  if (trial.state !== "enter")
    return (
      <p className="an-note" data-course-trial={trial.state}>
        {trial.state === "over" ? "انتهت تجربتك المجانية. أي توليد الحين ينخصم من رصيدك." : <>تجربتك المجانية موقوفة لأن الدورة مو مفعّلة على حسابك الحين. <Link className="underline" href={trial.link}>صفحة الدورة</Link></>}
      </p>
    );
  const button = "mx-auto block w-full max-w-[680px] rounded-2xl border-2 border-dashed border-pink-500 bg-white/80 p-3 text-center text-sm font-extrabold text-black";
  if (login) return <a className={button} href={login}>🎁 عندك كود الدورة؟ سجّل دخولك أول</a>;
  if (!open) return <button type="button" className={button} onClick={() => setOpen(true)}>🎁 عندك كود الدورة؟</button>;
  const send = async () => {
    setBusy(true);
    setErr(null);
    try {
      await postJson("/api/film/anime/course-trial", { code });
      setOpen(false);
      onDone();
    } catch (e) {
      setErr({ text: (e as Error).message, link: (e as { link?: string }).link });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="mx-auto w-full max-w-[680px] space-y-2 rounded-2xl border-2 border-pink-500 bg-white p-3 text-black" onSubmit={(e) => { e.preventDefault(); if (!busy && code.trim()) void send(); }}>
      <label className="block text-sm font-extrabold" htmlFor="course-code">🎁 اكتب كود الدورة، وتجرّب الاستوديو {ar(COURSE_TRIAL.hours)} ساعة مجانًا</label>
      <p className="text-xs font-bold text-muted">{ar(COURSE_TRIAL.pictures)} صور، والردود، وفيديو لين {ar(COURSE_TRIAL.seconds)} ثانية. الوقت يبدأ من تضغط «فعّل الكود».</p>
      <div className="flex flex-wrap gap-2">
        <input id="course-code" dir="ltr" autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} placeholder="كود الدورة" className="min-w-0 flex-1 rounded-xl border border-black/10 bg-white p-2 text-sm font-bold" />
        <button type="submit" className="btn btn-primary" disabled={disabled || busy || !code.trim()}>{busy ? "⏳ لحظة…" : "فعّل الكود"}</button>
      </div>
      {err && <p className="text-sm font-bold text-red-700" role="alert">{err.text} {err.link && <Link className="underline" href={err.link}>صفحة الدورة</Link>}</p>}
    </form>
  );
}

/** Beside «ولّد»: the trial makes this video free. */
export function TrialPrice({ gift, gens, resolution, takes = 1 }: { gift?: GiftView | null; gens: { model: VideoModel; seconds: number; plan: number }[]; resolution: string; takes?: number }) {
  return trialVideoFree(gift, gens, resolution, takes) ? <> · الفيديو مجاني</> : null;
}
