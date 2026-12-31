"use client";

import { useState } from "react";
import Coined from "@/components/Coined";
import { postJson } from "@/lib/fetch";
import type { PriceOfferAdmin } from "@/lib/film/course-price";
import { COURSE_MARGIN_PCT, coinStr } from "@config/coins";
import { FILMED_SECONDS, filmedNow } from "@config/course-price";
import { VIDEO_MODELS } from "@config/film";

/** «🏷️ سعر الدورة»: the owner writes the code, picks its course and opens it; under it, the filmed prices beside today's. */
export default function CoursePriceSwitch({ initial }: { initial: PriceOfferAdmin }) {
  const [now, setNow] = useState(initial);
  const [word, setWord] = useState(initial.offer.word);
  // (the anime course comes first in the list when none is chosen yet)
  const [course, setCourse] = useState(initial.offer.course || initial.courses.find((c) => /أنمي|انمي|anime/i.test(c.title))?.id || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const { offer } = now;
  const changed = word.trim() !== offer.word || course !== offer.course;
  const prices = filmedNow(now.pricing);
  const moved = prices.filter((x) => x.aloneNow !== x.alone || x.planNow !== x.plan);
  async function save(on: boolean) {
    setBusy(true);
    setErr("");
    try {
      const r = await postJson<PriceOfferAdmin>("/api/admin/course-price", { on, word, course });
      setNow(r);
      setWord(r.offer.word);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const box = "block w-full rounded-xl border border-black/10 p-2 text-sm font-bold";
  /** a price as it is now; the filmed one beside it when they differ */
  const cell = (live: number | null, filmed: number | null) => (live === null ? "ما ياخذ تخطيط" : <><Coined text={coinStr(live)} />{live !== filmed && filmed !== null && <span className="text-red-600"> (بالدرس <Coined text={coinStr(filmed)} />)</span>}</>);
  return (
    <section className={`card space-y-3 p-4 ${offer.on ? "border-emerald-500/60" : ""}`}>
      <div className="space-y-1">
        <h2 className="text-xl font-extrabold">🏷️ سعر الدورة</h2>
        <p className="text-sm font-bold text-muted">اللي دورته مفعّلة يكتب الكود مرة وحدة في «ستوديو الأنمي»، ويصير كل فيديو يولّده هناك بسعر التكلفة + {COURSE_MARGIN_PCT}٪، والسعر مكتوب له على زر التوليد. الصور والردود والأصوات بسعرها العادي.</p>
        <p className="text-sm font-bold">{offer.on ? "✅ شغال." : "🔒 مقفل."} كتبه {now.people} شخص.</p>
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
      <p className="text-xs font-bold text-muted">إذا وقّفته يرجع السعر العادي للكل على طول، وإذا شغّلته يرجع لهم سعر الدورة بدون ما يكتبونه مرة ثانية.</p>
      {err && <p className="text-sm font-bold text-red-500">{err}</p>}
      <details className="text-sm font-bold" open={moved.length > 0}>
        <summary className="cursor-pointer">{moved.length ? `⚠️ ${moved.length === 1 ? "سعر مولّد واحد تغيّر" : `أسعار ${moved.length} مولّدات تغيّرت`} عن جدول الدرس` : "✅ الأسعار مثل جدول الدرس"}</summary>
        <p className="mt-2 text-xs text-muted">فيديو {FILMED_SECONDS} ثانية بجودة 480p، و{VIDEO_MODELS["kling-4"].label} بجودة 720p.</p>
        <table className="mt-1 w-full text-start text-xs">
          <thead><tr className="text-muted"><th className="p-1 text-start">المولّد</th><th className="p-1 text-start">لحاله</th><th className="p-1 text-start">مع الفيديو التخطيطي</th></tr></thead>
          <tbody>
            {prices.map((x) => (
              <tr key={x.model} className="border-t border-black/5">
                <td className="p-1">{VIDEO_MODELS[x.model].label}</td>
                <td className="p-1">{cell(x.aloneNow, x.alone)}</td>
                <td className="p-1">{cell(x.planNow, x.plan)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
