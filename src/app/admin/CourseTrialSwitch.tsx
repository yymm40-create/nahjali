"use client";

import { useState } from "react";
import { postJson } from "@/lib/fetch";
import type { CourseOfferAdmin } from "@/lib/film/course-trial";
import { COURSE_TRIAL, COURSE_TRIAL_USD } from "@config/course-trial";

/** «🎬 تجربة الدورة المجانية»: the owner writes the code, picks its course and opens it; closed until both are there. */
export default function CourseTrialSwitch({ initial }: { initial: CourseOfferAdmin }) {
  const [now, setNow] = useState(initial);
  const [word, setWord] = useState(initial.offer.word);
  // (the anime course comes first in the list when none is chosen yet)
  const [course, setCourse] = useState(initial.offer.course || initial.courses.find((c) => /أنمي|انمي|anime/i.test(c.title))?.id || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const { offer } = now;
  const changed = word.trim() !== offer.word || course !== offer.course;
  async function save(on: boolean) {
    setBusy(true);
    setErr("");
    try {
      const r = await postJson<CourseOfferAdmin>("/api/admin/course-trial", { on, word, course });
      setNow(r);
      setWord(r.offer.word);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const box = "block w-full rounded-xl border border-black/10 p-2 text-sm font-bold";
  return (
    <section className={`card space-y-3 p-4 ${offer.on ? "border-emerald-500/60" : ""}`}>
      <div className="space-y-1">
        <h2 className="text-xl font-extrabold">🎬 تجربة الدورة المجانية</h2>
        <p className="text-sm font-bold text-muted">اللي دورته مفعّلة يكتب الكود في «ستوديو الأنمي»، ويجرّب {COURSE_TRIAL.hours} ساعة مجانًا: {COURSE_TRIAL.pictures} صور، والردود، وفيديو HappyWan واحد لين {COURSE_TRIAL.seconds} ثانية بجودة {COURSE_TRIAL.resolution}. مرة وحدة لكل حساب.</p>
        <p className="text-sm font-bold">{offer.on ? "✅ شغال." : "🔒 مقفل."} استخدمه {now.people} شخص، منهم {now.running} تجربته شغالة الحين.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs font-bold">الكود<input dir="ltr" autoComplete="off" maxLength={40} value={word} onChange={(e) => setWord(e.target.value)} className={box} /></label>
        <label className="text-xs font-bold">الدورة
          <select value={course} onChange={(e) => setCourse(e.target.value)} className={box}>
            <option value="">اختر الدورة</option>
            {now.courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        {offer.on && changed && <button type="button" className="btn btn-primary min-h-11 px-5" disabled={busy || !word.trim() || !course} onClick={() => void save(true)}>احفظ التغيير</button>}
        {offer.on ? (
          <button type="button" className="btn btn-ghost min-h-11 px-5" disabled={busy} onClick={() => void save(false)}>وقّف الكود</button>
        ) : (
          <button type="button" className="btn btn-primary min-h-11 px-5" disabled={busy || !word.trim() || !course} onClick={() => void save(true)}>شغّل الكود</button>
        )}
      </div>
      <p className="text-xs font-bold text-muted">أعلى تكلفة عليك لكل طالب: {COURSE_TRIAL_USD.toFixed(2)} دولار. إذا وقّفته، اللي فعّله من قبل يكمّل ساعاته.</p>
      {err && <p className="text-sm font-bold text-red-500">{err}</p>}
    </section>
  );
}
