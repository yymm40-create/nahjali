"use client";

import Link from "next/link";
import { useState } from "react";
import { postJson } from "@/lib/fetch";
import type { GiftView } from "@config/anime-gift";
import type { CoursePriceView } from "@config/course-price";
import { COURSE_TRIAL, trialVideoFree, type CourseTrialView } from "@config/course-trial";
import { VIDEO_MODELS, type VideoModel } from "@config/film";

// «تجربة الدورة» (the owner, 31 December 2026), at the studio's door and on top of every work: where the student writes the
// course's code, and while his 24 hours run, what is left of them. The same box takes the code of «سعر الدورة»
// (config/course-price.ts): once it is written, every video's price is on its button.

const ar = (n: number) => n.toLocaleString("ar-SA");
const pictures = (n: number) => (n === 0 ? "خلصت الصور المجانية" : n === 1 ? "باقي لك صورة وحدة" : n === 2 ? "باقي لك صورتين" : `باقي لك ${ar(n)} صور`);

/** `login`: a visitor signs in first. `onPay`: «أبي أزيد من رصيدي», where a work's steps are. */
export default function CourseTrial({ gift, trial, price = null, login, onDone, onPay, disabled = false }: { gift: GiftView | null; trial: CourseTrialView | null; price?: CoursePriceView | null; login?: string | null; onDone: () => void; onPay?: (on: boolean) => void; disabled?: boolean }) {
  const running = gift?.kind === "trial";
  const tries = !running && trial?.state === "enter";
  const priced = price?.state === "enter";
  return (
    <>
      {gift?.kind === "trial" ? (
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
      ) : (
        trial && trial.state !== "enter" && (
          <p className="an-note" data-course-trial={trial.state}>
            {trial.state === "over" ? "انتهت تجربتك المجانية. أي توليد الحين ينخصم من رصيدك." : <>تجربتك المجانية موقوفة لأن الدورة مو مفعّلة على حسابك الحين. <Link className="underline" href={trial.link}>صفحة الدورة</Link></>}
          </p>
        )
      )}
      {price && price.state !== "enter" && (
        <p className="an-note" data-course-price-state={price.state}>
          {price.state === "on" ? "🏷️ سعر الدورة شغال على حسابك: سعر كل فيديو مكتوب على زر التوليد قبل ما تدفع. الصور والردود والأصوات بسعرها العادي." : price.state === "stopped" ? "🏷️ كود سعر الدورة وقف، ورجع سعر الفيديو العادي." : <>🏷️ سعر الدورة موقوف لأن الدورة مو مفعّلة على حسابك الحين. <Link className="underline" href={price.link}>صفحة الدورة</Link></>}
        </p>
      )}
      {(tries || priced) && <CodeBox tries={tries} priced={priced} login={login} onDone={onDone} disabled={disabled} />}
    </>
  );
}

/** Where a code of the course is written. `tries`: the free trial's is still open to him; `priced`: «سعر الدورة»'s is. */
function CodeBox({ tries, priced, login, onDone, disabled }: { tries: boolean; priced: boolean; login?: string | null; onDone: () => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ text: string; link?: string } | null>(null);
  const [opened, setOpened] = useState<{ title: string; link: string } | null>(null);
  const button = "mx-auto block w-full max-w-[680px] rounded-2xl border-2 border-dashed border-pink-500 bg-white/80 p-3 text-center text-sm font-extrabold text-black";
  const ask = tries ? "🎁 عندك كود الدورة؟" : "🏷️ عندك كود سعر الدورة؟";
  if (login) return <a className={button} href={login}>{ask} سجّل دخولك أول</a>;
  if (!open) return <button type="button" className={button} onClick={() => setOpen(true)}>{ask}</button>;
  const send = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await postJson<{ opened?: { title: string; link: string } }>("/api/film/anime/course-trial", { code });
      setOpened(r.opened ?? null);
      // (the course has just opened: the box stays for its other codes)
      setOpen(!!r.opened);
      setCode("");
      onDone();
    } catch (e) {
      setErr({ text: (e as Error).message, link: (e as { link?: string }).link });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="mx-auto w-full max-w-[680px] space-y-2 rounded-2xl border-2 border-pink-500 bg-white p-3 text-black" onSubmit={(e) => { e.preventDefault(); if (!busy && code.trim()) void send(); }}>
      <label className="block text-sm font-extrabold" htmlFor="course-code">{tries ? <>🎁 اكتب كود الدورة، وتجرّب الاستوديو {ar(COURSE_TRIAL.hours)} ساعة مجانًا</> : "🏷️ اكتب كود الدورة، ويصير كل فيديو بسعر الدورة"}</label>
      {tries && <p className="text-xs font-bold text-muted">{ar(COURSE_TRIAL.pictures)} صور، والردود، وفيديو لين {ar(COURSE_TRIAL.seconds)} ثانية. الوقت يبدأ من تضغط «فعّل الكود».</p>}
      {priced && <p className="text-xs font-bold text-muted">{tries ? "🏷️ وكود سعر الدورة تكتبه هنا بعد: مرة وحدة، ويظهر لك السعر الجديد على زر التوليد." : "تكتبه مرة وحدة، ويظهر لك السعر الجديد على زر التوليد قبل ما تدفع."}</p>}
      <div className="flex flex-wrap gap-2">
        <input id="course-code" dir="ltr" autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} placeholder="كود الدورة" className="min-w-0 flex-1 rounded-xl border border-black/10 bg-white p-2 text-sm font-bold" />
        <button type="submit" className="btn btn-primary" disabled={disabled || busy || !code.trim()}>{busy ? "⏳ لحظة…" : "فعّل الكود"}</button>
      </div>
      {opened && <p className="text-sm font-bold" role="status">✅ انفتحت لك دورة «{opened.title}». <Link className="underline" href={opened.link}>شوف الحلقات</Link>، وتقدر تكتب أكواد الدورة الثانية هنا.</p>}
      {err && <p className="text-sm font-bold text-red-700" role="alert">{err.text} {err.link && <Link className="underline" href={err.link}>صفحة الدورة</Link>}</p>}
    </form>
  );
}

/** Beside «ولّد»: the trial makes this video free. */
export function TrialPrice({ gift, gens, resolution, takes = 1 }: { gift?: GiftView | null; gens: { model: VideoModel; seconds: number; plan: number }[]; resolution: string; takes?: number }) {
  return trialVideoFree(gift, gens, resolution, takes) ? <> · الفيديو مجاني</> : null;
}
