"use client";

// «🎬 استوديو الإعلان» on a made ad (config/film-ad.ts): «🔮 توقّع أداء الإعلان» (Claude's honest score of the screenplay
// before anything is generated, with what to fix) and «🔁 نسخة من إعلانك» (a copy that changes ONE thing — the hook, the
// call, the person, the place, the language, the market, the offer, the kind — and keeps everything else).

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { postJson } from "@/lib/fetch";
import { useClaudeModel } from "@/components/robots/claude-model";
import { useFilmBase } from "../FilmBase";
import { AD_VARIANTS, adVariant, type AdVariant } from "@config/film-ad";
import type { AdPrediction } from "@/lib/film/ad-variants";
import AdImages from "./AdImages";

const chip = (on: boolean) => `rounded-full border px-3 py-1 text-xs font-bold ${on ? "border-[var(--film-blue)] bg-[var(--film-blue)] text-white" : "border-black/15 bg-white"}`;

export default function AdStudioTools({ projectId, hasScreenplay, approved, last }: { projectId: string; hasScreenplay: boolean; approved: boolean; last: AdPrediction | null }) {
  const router = useRouter();
  const base = useFilmBase();
  const [claude] = useClaudeModel();
  const [prediction, setPrediction] = useState<AdPrediction | null>(last);
  const [change, setChange] = useState<AdVariant | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"" | "predict" | "variant">("");
  const [error, setError] = useState("");
  const picked = adVariant(change);

  async function predict() {
    setBusy("predict");
    setError("");
    try {
      const r = await postJson<{ prediction: AdPrediction }>(`/api/film/projects/${projectId}/ad/predict`, { model: claude.id });
      setPrediction(r.prediction);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function variant() {
    setBusy("variant");
    setError("");
    try {
      const r = await postJson<{ id: string }>(`/api/film/projects/${projectId}/ad/variant`, { change, note, model: claude.id });
      router.push(`${base}/${r.id}/script`);
    } catch (e) {
      setError((e as Error).message);
      setBusy("");
    }
  }

  return (
    <section className="card space-y-4 p-4">
      <div>
        <h2 className="text-lg font-extrabold">🎬 استوديو الإعلان</h2>
        <p className="text-xs leading-6 text-muted">قيّم إعلانك قبل التوليد، وسوّ منه نسخ تجرّبها (هوك ثاني، دعوة ثانية، لغة ثانية…).</p>
      </div>

      <div className="space-y-2 rounded-2xl border border-line p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <b className="text-sm">🔮 توقّع أداء الإعلان</b>
          <button type="button" className="btn btn-ghost min-h-9 px-3 text-xs" disabled={!hasScreenplay || Boolean(busy)} onClick={() => void predict()}>
            {busy === "predict" ? "يقيّم…" : prediction ? "قيّم من جديد" : "قيّم السيناريو"}
          </button>
        </div>
        {!hasScreenplay && <p className="text-xs text-muted">يشتغل بعد ما يكتب السيناريست سيناريو الإعلان.</p>}
        {prediction && (
          <div className="space-y-2 text-xs font-bold leading-6">
            <p className="flex items-baseline gap-2">
              <span className="display text-3xl">{prediction.score}</span>
              <span className="text-muted">/ 100</span>
              <span>{prediction.verdict}</span>
            </p>
            <ul className="space-y-1">
              {prediction.parts.map((p) => (
                <li key={p.id}>
                  <div className="flex items-center gap-2">
                    <span className="w-36 shrink-0">{p.ar}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-black/10"><span className="block h-full rounded-full bg-[var(--film-blue)]" style={{ width: `${p.score * 10}%` }} /></span>
                    <span className="w-8 text-end">{p.score}/10</span>
                  </div>
                  {p.why && <p className="text-[11px] text-muted">{p.why}</p>}
                </li>
              ))}
            </ul>
            {prediction.risks.length > 0 && <div><p>⚠️ مخاطر:</p><ul className="list-inside list-disc text-[11px]">{prediction.risks.map((r) => <li key={r}>{r}</li>)}</ul></div>}
            {prediction.fixes.length > 0 && <div><p>🛠️ عدّل كذا (اكتبه للسيناريست):</p><ol className="list-inside list-decimal text-[11px]">{prediction.fixes.map((f) => <li key={f}>{f}</li>)}</ol></div>}
            <p className="text-[11px] text-muted">توقّع مو ضمان: ما يعد بمشاهدات أو مبيعات.</p>
          </div>
        )}
      </div>

      <div className="space-y-2 rounded-2xl border border-line p-3">
        <b className="block text-sm">🔁 نسخة من إعلانك</b>
        <p className="text-xs leading-6 text-muted">مشروع جديد من سيناريو إعلانك المعتمد يتغير فيه شي واحد بس، وكل شي ثاني نفسه. إعلانك الأصلي ما يتغير.</p>
        <div className="flex flex-wrap gap-1.5">
          {AD_VARIANTS.map((v) => (
            <button key={v.id} type="button" className={chip(change === v.id)} aria-pressed={change === v.id} disabled={!approved || Boolean(busy)} onClick={() => setChange(v.id)}>
              {v.icon} {v.ar}
            </button>
          ))}
        </div>
        {picked && <input className="field text-sm" placeholder={picked.note ? "اكتب اللي تبيه بالضبط (مطلوب)" : "وضّح أكثر (اختياري)"} value={note} maxLength={400} disabled={Boolean(busy)} onChange={(e) => setNote(e.target.value)} />}
        <button type="button" className="btn btn-primary w-full min-h-10 text-sm" disabled={!approved || !picked || (picked.note && !note.trim()) || Boolean(busy)} onClick={() => void variant()}>
          {busy === "variant" ? "نفتح النسخة…" : "سوّ النسخة"}
        </button>
        {!approved && <p className="text-xs text-muted">اعتمد سيناريو الإعلان أول.</p>}
      </div>

      <AdImages projectId={projectId} />

      <div className="space-y-1 rounded-2xl border border-line p-3 text-xs leading-6">
        <b className="block text-sm">🌐 إعلانك بلغة ثانية</b>
        <p className="text-muted">طريقين: «🔁 نسخة من إعلانك ← 🌐 لغة أو لهجة ثانية» يكتب إعلانك من جديد بنفس اللقطات ويتولد بالكلام باللغة الجديدة، أو دبلج فيديو إعلانك الجاهز من «صناعة الصوت» ← «دبلجة» (نفس الكلام بلغة ثانية، ويرجع على نفس الفيديو).</p>
        <Link href="/jawad-ai/audio" className="inline-block font-black underline">افتح صناعة الصوت ←</Link>
      </div>
      {error && <p className="error-box">{error}</p>}
    </section>
  );
}
