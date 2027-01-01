"use client";

import { useState } from "react";
import { postJson } from "@/lib/fetch";
import type { OpenCodeAdmin } from "@/lib/course/open-code";

const when = (iso: string) => new Date(iso).toLocaleString("ar-SA", { timeZone: "Asia/Riyadh", dateStyle: "medium", timeStyle: "short" });

/** «🎓 كود فتح الدورة»: whoever writes the code has the course as a buyer has; closed until the owner sets the code and its course. */
export default function CourseOpenSwitch({ initial }: { initial: OpenCodeAdmin }) {
  const [now, setNow] = useState(initial);
  const [word, setWord] = useState(initial.offer.word);
  // («أنت المخرج» comes first when none is chosen yet)
  const [course, setCourse] = useState(initial.offer.course || initial.courses.find((c) => /المخرج|أنمي/.test(c.title))?.id || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const { offer } = now;
  const changed = word.trim() !== offer.word || course !== offer.course;
  async function save(on: boolean) {
    setBusy(true);
    setErr("");
    try {
      const r = await postJson<OpenCodeAdmin>("/api/admin/course-open", { on, word, course });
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
        <h2 className="text-xl font-extrabold">🎓 كود فتح الدورة</h2>
        <p className="text-sm font-bold text-muted">أي واحد مسجّل دخوله يكتبه، تنفتح له الدورة كأنه شاريها، وتشتغل له أكواد الدورة الثانية. يكتبه في صفحة الدورة (خانة كود الخصم)، أو في «عندي كود»، أو في «ستوديو الأنمي».</p>
        <p className="text-sm font-bold">{offer.on ? "✅ شغال." : "🔒 مقفل."} فتح الدورة لـ{now.people.length} شخص.</p>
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
      <p className="text-xs font-bold text-muted">ما له حد: كل من يوصله الكود تنفتح له الدورة ببلاش. إذا وقّفته، اللي انفتحت لهم تبقى معهم.</p>
      {now.people.length > 0 && (
        <details open className="space-y-2">
          <summary className="cursor-pointer text-sm font-extrabold">👀 اللي دخلوا الكود ({now.people.length})</summary>
          <ul className="max-h-96 space-y-2 overflow-y-auto">
            {now.people.map((p) => (
              <li key={`${p.email} ${p.course}`} className="rounded-xl border border-black/10 p-2 text-sm font-bold">
                <p>{p.name || "بدون اسم"} · <span dir="ltr">{p.email}</span>{p.phone && <> · <span dir="ltr">{p.phone}</span></>}</p>
                <p className="text-xs text-muted">{when(p.at)} · {p.course}{p.trial && " · 🎁 فعّل التجربة المجانية"}{p.price && " · 🏷️ فعّل سعر الدورة"}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
      {err && <p className="text-sm font-bold text-red-500">{err}</p>}
    </section>
  );
}
